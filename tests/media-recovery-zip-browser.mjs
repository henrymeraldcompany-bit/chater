// Disposable local browser: real AES-GCM archive unlock, ZIP serialization,
// and independent Python ZIP parsing. No production files or account data.
import {createServer} from 'node:http'
import {spawn,spawnSync} from 'node:child_process'
import {mkdtemp,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build} from 'esbuild'
import assert from 'node:assert/strict'
const bundle=(await build({stdin:{resolveDir:process.cwd(),loader:'ts',contents:`
import {encryptMediaArchive,decryptMediaArchive,wipeArchivedFiles} from './src/lib/mediaArchive'
import {createMediaRecoveryZip} from './src/lib/mediaRecoveryZip'
try{
 const files=[
  {name:'résumé.txt',bytes:new TextEncoder().encode('Original synthetic note')},
  {name:'RÉSUMÉ.TXT',bytes:new TextEncoder().encode('Second synthetic note')},
  {name:'..:CON?.pdf',bytes:Uint8Array.from({length:1024*1024},(_,i)=>i%251)}
 ]
 const secret='synthetic local archive passphrase'
 const encrypted=await encryptMediaArchive(files,secret)
 let wrong=false
 try{await decryptMediaArchive(encrypted,'different synthetic passphrase')}catch{wrong=true}
 if(!wrong)throw Error('Unexpected decryption')
 const restored=await decryptMediaArchive(encrypted,secret)
 for(let i=0;i<files.length;i++)if(restored[i].name!==files[i].name||!restored[i].bytes.every((v,n)=>v===files[i].bytes[n])||restored[i].bytes.length!==files[i].bytes.length)throw Error('Changed source')
 const zip=createMediaRecoveryZip(restored)
 wipeArchivedFiles(restored)
 if(restored.some(f=>f.bytes.some(Boolean)))throw Error('Decoded bytes not wiped')
 if(zip.type!=='application/zip')throw Error('Unexpected MIME')
 await fetch('/result',{method:'POST',body:zip})
}catch(e){await fetch('/error',{method:'POST',body:String(e)})}
`},bundle:true,format:'esm',write:false,define:{'import.meta.env':'{}'}})).outputFiles[0].text
let settle,rejectResult,child,timer
const finished=new Promise((resolve,reject)=>{settle=resolve;rejectResult=reject})
const profile=await mkdtemp(join(tmpdir(),'chater-zip-fixture-'))
const server=createServer((req,res)=>{
 if(req.url==='/'){res.setHeader('content-type','text/html');res.end('<script type="module" src="/test.js"></script>')}
 else if(req.url==='/test.js'){res.setHeader('content-type','application/javascript');res.end(bundle)}
 else if(req.method==='POST'&&(req.url==='/result'||req.url==='/error')){
  let size=0;const chunks=[]
  req.on('data',v=>{size+=v.length;if(size>2*1024*1024)req.destroy();else chunks.push(v)})
  req.on('end',()=>{const data=Buffer.concat(chunks);res.end('ok');if(req.url==='/error')rejectResult(Error(data.toString()));else settle(data)})
 }else{res.statusCode=404;res.end()}
})
try{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 child=spawn(process.env.CHROMIUM_BIN||'chromium',['--headless','--no-sandbox','--disable-gpu','--disable-background-networking','--disable-sync','--no-first-run','--no-proxy-server','--user-data-dir='+profile,'http://127.0.0.1:'+server.address().port+'/'],{stdio:'ignore'})
 child.once('error',rejectResult);child.once('exit',code=>rejectResult(Error('Chromium exited '+code)))
 timer=setTimeout(()=>rejectResult(Error('Chromium ZIP fixture timed out')),40000)
 const data=await finished,path=join(profile,'test.zip');await writeFile(path,data)
 const py=spawnSync('python3',['-c',`import sys,zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
 assert z.testzip() is None
 assert z.namelist()==['01-résumé.txt','02-RÉSUMÉ.TXT','03-_CON_.pdf'],z.namelist()
 assert all(i.compress_type==zipfile.ZIP_STORED and not i.is_dir() and not i.flag_bits&1 for i in z.infolist())
 assert z.read('01-résumé.txt')==b'Original synthetic note'
 assert z.read('02-RÉSUMÉ.TXT')==b'Second synthetic note'
 assert z.read('03-_CON_.pdf')==bytes(i%251 for i in range(1024*1024))
 print('Independent ZIP parse: 3 exact files, CRCs valid, no directories/encryption, all original bytes preserved.')`,path],{encoding:'utf8'})
 assert.equal(py.status,0,py.stderr);console.log(py.stdout.trim(),data.length+' bytes')
}finally{clearTimeout(timer);child?.kill();server.close();await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
