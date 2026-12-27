// Run after npm run build. Report only shipped static assets, not live user data.
import {readFileSync,readdirSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {resolve} from 'node:path'

const dist=resolve(process.argv[2]||'dist')
const html=readFileSync(resolve(dist,'index.html'),'utf8')
const initial=new Set()
for(const match of html.matchAll(/<(?:script|link)\b[^>]*>/gi)){
 const tag=match[0]
 if(!/type=["']module["']|rel=["']modulepreload["']/i.test(tag))continue
 const path=tag.match(/(?:src|href)=["']([^"']+)["']/i)?.[1]
 if(!path)continue
 const local=new URL(path,'https://chater.example/chater/').pathname.replace(/^\/chater\//,'')
 if(!/^assets\/[\w.-]+\.js$/.test(local))throw Error('Unexpected initial asset '+local)
 initial.add(local)
}
if(!initial.size)throw Error('No initial JS found in built HTML')
const rows=names=>[...names].map(path=>{
 const bytes=readFileSync(resolve(dist,path))
 return {path,bytes:bytes.length,gzip:gzipSync(bytes).length}
})
const startup=rows(initial)
const assets=readdirSync(resolve(dist,'assets')).filter(f=>f.endsWith('.js')).map(f=>'assets/'+f)
const deferred=rows(assets.filter(x=>!initial.has(x)))
const sum=(items,field)=>items.reduce((n,x)=>n+x[field],0)
const worker=readFileSync(resolve(dist,'sw.js'),'utf8')
for(const name of ['GroupsScreen','ConversationScreen','SavedMessagesScreen']){
 const path=assets.find(x=>x.startsWith('assets/'+name+'-'))
 if(!path||initial.has(path)||!worker.includes(path))throw Error(name+' is missing, eagerly downloaded, or not precached')
}
console.log(JSON.stringify({startup,initialBytes:sum(startup,'bytes'),initialGzipBytes:sum(startup,'gzip'),deferred,deferredBytes:sum(deferred,'bytes'),deferredGzipBytes:sum(deferred,'gzip')},null,2))
