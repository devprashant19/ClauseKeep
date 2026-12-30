import {evaluate} from './engine.js'

export const sites={
 GitHub:'https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api',
 Vite:'https://vite.dev/blog/announcing-vite7',
 Cloudflare:'https://developers.cloudflare.com/workers/platform/limits/',
 GitLab:'https://docs.gitlab.com/user/gitlab_com/'
}

export const sourcesList=Object.entries(sites).map(([site,url])=>({site,url}))

const cache=new Map()
const CACHE_TTL_MS=120000
const FETCH_TIMEOUT_MS=8500
const MAX_HTML_BYTES=2000000

async function fetchDoc(url){
 let lastErr
 for(let attempt=0;attempt<=2;attempt++){
  try{
   const r=await fetch(url,{
    redirect:'error',
    headers:{'User-Agent':'ClauseKeep/1.0 (+https://github.com/devprashant19/ClauseKeep)','Accept':'text/html,application/xhtml+xml'},
    signal:AbortSignal.timeout(FETCH_TIMEOUT_MS)
   })
   if(r.status===429||r.status>=500){
    const err=Error('Upstream '+r.status)
    err.retryable=true
    throw err
   }
   if(!r.ok||!r.body||!r.headers.get('content-type')?.includes('text/html'))throw Error('Unavailable')
   const chunks=[]
   let size=0
   for await(const b of r.body){
    if((size+=b.length)>MAX_HTML_BYTES)throw Error('Too large')
    chunks.push(b)
   }
   return {html:Buffer.concat(chunks).toString('utf8'),url,fetched:new Date().toISOString()}
  }catch(err){
   lastErr=err
   const retryable=err?.retryable||err?.name==='TimeoutError'||/ECONNRESET|ETIMEDOUT|fetch failed/i.test(String(err?.message||''))
   if(attempt===2||!retryable)throw err
   await new Promise(res=>setTimeout(res,200*(attempt+1)))
  }
 }
 throw lastErr
}

function read(url){
 const hit=cache.get(url)
 if(hit&&Date.now()<hit.expires)return hit.value
 const value=fetchDoc(url).catch(e=>{cache.delete(url);throw e})
 cache.set(url,{expires:Date.now()+CACHE_TTL_MS,value})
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
 const score=r=>(r.trace.candidates[0]?.score||0)+(['SUPPORTED','NEEDS_CONTEXT'].includes(r.status)?3:0)
 const sorted=[...results].sort((a,b)=>score(b)-score(a))
 const winner=sorted[0]
 const t=winner.trace
 t.sources=urls.map(([site,url],i)=>({site,url,ok:docs[i].status==='fulfilled'}))
 t.alternatives=sorted.slice(1).filter(r=>r.trace.candidates.length).map(r=>({
  source:r.source,
  status:r.status,
  score:+(r.trace.candidates[0]?.score||0).toFixed(2),
  top:r.trace.baseline.slice(0,140)
 }))
 step('Parse structure',t.passages+' spans in winning document')
 step('Rank passages',t.candidates.length+' candidates retained')
 step('Resolve dependencies',t.evidence.length+' spans • '+t.missing.length+' unresolved')
 step('Pack evidence',winner.minimum+' tokens required • '+input.budget+' allowed')
 step('Evaluate',winner.status)
 return winner
}
