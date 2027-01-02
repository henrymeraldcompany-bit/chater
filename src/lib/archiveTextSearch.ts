// Local-only bounded literal search over the decrypted archive text; line
// numbers refer to the exported text, not message IDs or remote history.
export const MAX_ARCHIVE_SEARCH_MATCHES=80
export const MAX_ARCHIVE_SEARCH_QUERY=120
export type ArchiveTextSearchResult={rows:{line:number;excerpt:string}[];more:boolean}
export function searchArchiveText(text:string,input:string):ArchiveTextSearchResult{
 const query=input.trim()
 const rows:ArchiveTextSearchResult['rows']=[]
 if(!query||input.length>MAX_ARCHIVE_SEARCH_QUERY)return {rows,more:false}
 const pattern=new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'iu')
 let line=1,start=0
 while(start<=text.length){
  const end=text.indexOf('\n',start),value=text.slice(start,end<0?text.length:end).replace(/\r$/,'')
  const index=pattern.exec(value)?.index??-1
  if(index>=0){
   if(rows.length>=MAX_ARCHIVE_SEARCH_MATCHES)return {rows,more:true}
   const from=Math.max(0,index-80),to=Math.min(value.length,index+query.length+100)
   // Rendering text nodes only; keep bounded excerpts rather than duplicate
   // entire potentially very long lines or attempt to parse messages.
   rows.push({line,excerpt:(from>0?'…':'')+value.slice(from,to)+(to<value.length?'…':'')})
  }
  if(end<0)break
  line++;start=end+1
 }
 return {rows,more:false}
}
