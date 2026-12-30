import {evaluate} from './engine.js'
export const sites={
 GitHub:'https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api',
 Vite:'https://vite.dev/blog/announcing-vite7',
 Cloudflare:'https://developers.cloudflare.com/workers/platform/limits/',
 GitLab:'https://docs.gitlab.com/user/gitlab_com/'
}
const cache=new Map()
async function fetchDoc(url){
 const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(6500)})
 if(!r.ok||!r.headers.get('content-type')?.includes('text/html'))throw Error('Unavailable')
 const chunks=[]
 let size=0
 for await(const b of r.body){
  if((size+=b.length)>2000000)throw Error('Too large')
  chunks.push(b)
 }
 return {html:Buffer.concat(chunks).toString(),url,fetched:new Date().toISOString()}
}
function read(url){
 const hit=cache.get(url)
 if(hit&&Date.now()<hit.expires)return hit.value
 const value=fetchDoc(url).catch(e=>{cache.delete(url);throw e})
 cache.set(url,{expires:Date.now()+120000,value})
 return value
}
export async function search(input,emit=()=>{}){
 const start=performance.now()
 const step=(label,detail)=>emit({label,detail,ms:Math.round(performance.now()-start)})
 step('Interpret query',input.query)
 const live=input.mode==='live'
 const urls=live?Object.entries(sites).filter(([k])=>!input.site||input.site===k):[]
 step('Select sources',live?urls.map(x=>x[0]).join(', '):'Northstar • controlled HTML fixture')
 const docs=await Promise.allSettled(urls.map(x=>read(x[1])))
 const ready=docs.filter(d=>d.status==='fulfilled').map(d=>d.value)
 step('Retrieve HTML',live?ready.length+' of '+urls.length+' sources accessible':'Local snapshot • '+input.change)
 if(live&&!ready.length)throw Error('No accessible documents. Try another source.')
 const results=live?ready.map(d=>evaluate(input,d)):[evaluate(input)]
 const score=r=>r.trace.candidates[0]?.score||0
 const winner=results.sort((a,b)=>score(b)-score(a))[0]
 const t=winner.trace
 t.sources=urls.map(([site,url],i)=>({site,url,ok:docs[i].status==='fulfilled'}))
 step('Parse structure',t.passages+' spans in winning document')
 step('Rank passages',t.candidates.length+' candidates retained')
 step('Resolve dependencies',t.evidence.length+' spans • '+t.missing.length+' unresolved')
 step('Pack evidence',winner.minimum+' tokens required • '+input.budget+' allowed')
 step('Evaluate',winner.status)
 return winner
}
