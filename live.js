import {evaluate} from './engine.js'
import {lookup} from 'node:dns/promises'
import {isIP} from 'node:net'
import {inflateSync} from 'node:zlib'
import {extractText as extractPdfViaPdfjs} from 'unpdf'

export const sites={
 GitHub:'https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api',
 Vite:'https://vite.dev/blog/announcing-vite7',
 Cloudflare:'https://developers.cloudflare.com/workers/platform/limits/',
 GitLab:'https://docs.gitlab.com/user/gitlab_com/'
}

export const versionSites={
 Vite6:'https://v6.vite.dev/blog/announcing-vite6'
}

export const sourcesList=Object.entries(sites).map(([site,url])=>({site,url}))

const cache=new Map()
const CACHE_TTL_MS=120000
const FETCH_TIMEOUT_MS=8500
const MAX_HTML_BYTES=2000000

function isDisallowedIP(ip){
 if(!ip)return true
 if(ip==='::1'||ip.startsWith('fe80:')||ip.startsWith('fc')||ip.startsWith('fd'))return true
 if(ip.startsWith('::ffff:'))return isDisallowedIP(ip.slice(7))
 const m=ip.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/)
 if(!m)return false
 const [a,b]=[Number(m[1]),Number(m[2])]
 if(a===0||a===10||a===127)return true
 if(a===169&&b===254)return true
 if(a===172&&b>=16&&b<=31)return true
 if(a===192&&b===168)return true
 if(a===100&&b>=64&&b<=127)return true
 return false
}

export async function assertSafePublicUrl(rawUrl){
 let parsed
 try{parsed=new URL(rawUrl)}catch{throw Error('Invalid URL.')}
 if(parsed.protocol!=='https:')throw Error('Only HTTPS URLs are permitted.')
 if(parsed.username||parsed.password)throw Error('URLs with credentials are not permitted.')
 const host=parsed.hostname.toLowerCase()
 if(host==='localhost'||host.endsWith('.local')||host.endsWith('.internal'))throw Error('Private hostnames are not permitted.')
 if(isIP(host)){
  if(isDisallowedIP(host))throw Error('Private IP addresses are not permitted.')
  return parsed.toString()
 }
 const resolved=await lookup(host,{all:true})
 if(!resolved.length||resolved.some(r=>isDisallowedIP(r.address)))throw Error('Host resolved to a private or reserved address.')
 return parsed.toString()
}

function decodePdfLiteral(s){
 return s
  .replace(/\\(\r?\n)/g,'')
  .replace(/\\([\\()nrtbf])/g,(_,c)=>({n:'\n',r:'\r',t:'\t',b:'\b',f:'\f','\\':'\\','(':'(',')':')'}[c]||c))
  .replace(/\\([0-7]{1,3})/g,(_,oct)=>String.fromCharCode(parseInt(oct,8)))
}

function decodePdfHex(hex){
 const clean=hex.replace(/[^0-9a-f]/gi,'')
 let out=''
 const step=clean.length%4===0&&clean.startsWith('00')?4:2
 for(let i=0;i+step<=clean.length;i+=step){
  const code=parseInt(clean.slice(i,i+step),16)
  if(code>=32&&code<=126||code>=160&&code<=65533)out+=String.fromCharCode(code)
 }
 return out
}

export function extractPdfText(bufOrBase64){
 const buf=Buffer.isBuffer(bufOrBase64)?bufOrBase64:Buffer.from(String(bufOrBase64||'').replace(/^data:application\/pdf;base64,/i,''),'base64')
 if(!buf.length||buf.length>2000000)throw Error('PDF payload must be between 1 byte and 2 MB.')
 if(!buf.subarray(0,5).toString('latin1').startsWith('%PDF-'))throw Error('Invalid PDF header.')
 const raw=buf.toString('latin1')
 const texts=[]
 let streams=0,totalBytes=0
 const streamRe=/stream\r?\n([\s\S]*?)\r?\nendstream/g
 for(const m of raw.matchAll(streamRe)){
  if(++streams>240||totalBytes>2000000)break
  const start=m.index
  const dictSlice=raw.slice(Math.max(0,start-320),start)
  let bodyBuf=Buffer.from(m[1],'latin1')
  if(/FlateDecode/i.test(dictSlice)){
   try{bodyBuf=inflateSync(bodyBuf,{maxOutputLength:512000})}catch{continue}
  }
  totalBytes+=bodyBuf.length
  const content=bodyBuf.toString('latin1')
  if(!/\bBT\b/.test(content)&&!/Tj|TJ/.test(content))continue
  for(const tm of content.matchAll(/\bBT\b([\s\S]*?)\bET\b/g)){
   const blk=tm[1]
   const parts=[]
   for(const op of blk.matchAll(/(\((?:\\.|[^\\()])*\)|<[0-9a-fA-F\s]+>)\s*Tj|\[((?:[^\[\]]|\((?:\\.|[^\\()])*\))*)\]\s*TJ|\bT\*|\b(?:Td|TD)\b/g)){
    if(op[1]){
     parts.push(op[1].startsWith('<')?decodePdfHex(op[1]):decodePdfLiteral(op[1].slice(1,-1)))
    }else if(op[2]){
     const inner=[]
     for(const item of op[2].matchAll(/\((?:\\.|[^\\()])*\)|<[0-9a-fA-F\s]+>|-?\d+(?:\.\d+)?/g)){
      const tok=item[0]
      if(tok.startsWith('('))inner.push(decodePdfLiteral(tok.slice(1,-1)))
      else if(tok.startsWith('<'))inner.push(decodePdfHex(tok))
      else if(Number(tok)<-120)inner.push(' ')
     }
     parts.push(inner.join(''))
    }else{
     parts.push('\n')
    }
   }
   const line=parts.join('').replace(/[ \t]+/g,' ').trim()
   if(line)texts.push(line)
  }
 }
 const joined=texts.join('\n').replace(/\n{3,}/g,'\n\n').trim()
 if(joined.length<12)throw Error('PDF has no embedded text layer (looks scanned or image-only). Paste Markdown/HTML or upload a text-based PDF.')
 return joined
}

export function markdownOrCsvToHtml(text,kind='markdown'){
 if(kind==='pdf'){
  const pdfText=extractPdfText(text)
  return markdownOrCsvToHtml(pdfText,'markdown')
 }
 const raw=String(text||'').slice(0,250000)
 const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
 if(kind==='csv'){
  const lines=raw.trim().split(/\r?\n/).filter(Boolean)
  if(!lines.length)return '<main></main>'
  const splitRow=line=>line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(c=>c.replace(/^"|"$/g,'').trim())
  const hdr=splitRow(lines[0]).map(c=>`<th>${esc(c)}</th>`).join('')
  const rows=lines.slice(1).map(l=>`<tr>${splitRow(l).map(c=>`<td>${esc(c)}</td>`).join('')}</tr>`).join('')
  return `<main><table><tr>${hdr}</tr>${rows}</table></main>`
 }
 const lines=raw.split(/\r?\n/)
 const out=[]
 for(let i=0;i<lines.length;i++){
  const t=lines[i].trim()
  if(!t)continue
  // Markdown pipe table support
  if(t.startsWith('|')&&i+1<lines.length&&/^\|?[\s:|\-]+\|?$/.test(lines[i+1].trim())){
   const parseCells=r=>r.replace(/^\|/,'').replace(/\|$/,'').split('|').map(c=>c.trim())
   const hdrCells=parseCells(t).map(c=>`<th>${esc(c)}</th>`).join('')
   const bodyRows=[]
   i+=2
   while(i<lines.length&&lines[i].trim().startsWith('|')){
    const cells=parseCells(lines[i].trim()).map(c=>`<td>${esc(c).replace(/\[\^([^\]]+)\]/g,(_,id)=>`<a href="#${id}">[${id}]</a>`)}</td>`).join('')
    bodyRows.push(`<tr>${cells}</tr>`)
    i++
   }
   i--
   out.push(`<table><tr>${hdrCells}</tr>${bodyRows.join('')}</table>`)
   continue
  }
  const hm=t.match(/^(#{1,6})\s+(.*)$/)
  if(hm){out.push(`<h${hm[1].length}>${esc(hm[2])}</h${hm[1].length}>`);continue}
  const fn=t.match(/^\[\^([^\]]+)\]:\s*(.*)$/)
  if(fn){
   const paras=[`<p>${esc(fn[2])}</p>`]
   while(i+1<lines.length&&/^\s{2,}\S/.test(lines[i+1])){
    i++
    paras.push(`<p>${esc(lines[i].trim())}</p>`)
   }
   out.push(`<aside id="${esc(fn[1])}">${paras.join('')}</aside>`)
   continue
  }
  const li=t.match(/^[-*]\s+(.*)$/)
  if(li){out.push(`<p>${esc(li[1]).replace(/\[\^([^\]]+)\]/g,(_,id)=>`<a href="#${id}">[${id}]</a>`)}</p>`);continue}
  const withRefs=esc(t).replace(/\[\^([^\]]+)\]/g,(_,id)=>`<a href="#${id}">[${id}]</a>`)
  out.push(`<p>${withRefs}</p>`)
 }
 return `<main>${out.join('')}</main>`
}

async function fetchDoc(url){
 let lastErr
 for(let attempt=0;attempt<=2;attempt++){
  try{
   const r=await fetch(url,{
    redirect:'error',
    headers:{'User-Agent':'ClauseKeep/1.0 (+https://github.com/devprashant19/ClauseKeep)','Accept':'text/html,application/xhtml+xml,text/plain;q=0.8'},
    signal:AbortSignal.timeout(FETCH_TIMEOUT_MS)
   })
   if(r.status===429||r.status>=500){
    const err=Error('Upstream '+r.status)
    err.retryable=true
    throw err
   }
   const ct=r.headers.get('content-type')||''
   if(!r.ok||!r.body||(!ct.includes('text/html')&&!ct.includes('text/plain')&&!ct.includes('text/markdown')))throw Error('Unavailable')
   const chunks=[]
   let size=0
   for await(const b of r.body){
    if((size+=b.length)>MAX_HTML_BYTES)throw Error('Too large')
    chunks.push(b)
   }
   let body=Buffer.concat(chunks).toString('utf8')
   if(!ct.includes('text/html'))body=markdownOrCsvToHtml(body,'markdown')
   return {html:body,url,fetched:new Date().toISOString()}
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

function selectLiveEntries(input){
 const asksV6=/\bvite\s*6\b/i.test(input.query)
 if(input.site==='Vite'){
  return [[asksV6?'Vite6':'Vite',asksV6?versionSites.Vite6:sites.Vite]]
 }
 if(input.site){
  return Object.entries(sites).filter(([k])=>k===input.site)
 }
 if(asksV6){
  return Object.entries(sites).map(([k,v])=>k==='Vite'?['Vite6',versionSites.Vite6]:[k,v])
 }
 return Object.entries(sites)
}

export async function extractPdfPagesAsync(bufOrBase64){
 const buf=Buffer.isBuffer(bufOrBase64)?bufOrBase64:Buffer.from(String(bufOrBase64||'').replace(/^data:application\/pdf;base64,/i,''),'base64')
 if(!buf.length||buf.length>2000000)throw Error('PDF payload must be between 1 byte and 2 MB.')
 if(!buf.subarray(0,5).toString('latin1').startsWith('%PDF-'))throw Error('Invalid PDF header.')
 const warnings=[]
 try{
  const parsed=await Promise.race([
   extractPdfViaPdfjs(new Uint8Array(buf),{mergePages:false}),
   new Promise((_,rej)=>setTimeout(()=>rej(Error('PDF extraction timeout')),7500))
  ])
  const pages=(parsed?.text||[]).slice(0,60).map((t,i)=>({pageNumber:i+1,text:String(t||'').replace(/\r/g,'').trim()}))
  if(parsed?.totalPages>60)warnings.push(`PDF truncated at 60 of ${parsed.totalPages} pages for safety.`)
  const nonEmptyChars=pages.reduce((s,p)=>s+p.text.length,0)
  if(nonEmptyChars>=12){
   return {totalPages:parsed.totalPages||pages.length,pages,warnings}
  }
 }catch{}
 // Fallback for minimal headerless synthetic PDFs without xref tables
 try{
  const fallback=extractPdfText(buf)
  return {totalPages:1,pages:[{pageNumber:1,text:fallback}],warnings:['Parsed via fallback stream extractor.']}
 }catch{
  throw Error('PDF has no embedded text layer (scanned or image-only PDF requires OCR).')
 }
}

export async function pdfToHtmlAsync(bufOrBase64){
 const res=await extractPdfPagesAsync(bufOrBase64)
 const sections=res.pages.filter(p=>p.text).map(p=>{
  const pageHtml=markdownOrCsvToHtml(p.text,'markdown').replace(/^<main>|<\/main>$/g,'')
  return `<section data-page="${p.pageNumber}"><h2>Page ${p.pageNumber}</h2>${pageHtml}</section>`
 }).join('')
 return {html:`<main>${sections}</main>`,totalPages:res.totalPages,warnings:res.warnings}
}

export async function resolveByoeDoc(byoe){
 if(!byoe)return undefined
 if(byoe.url){
  const safeUrl=await assertSafePublicUrl(byoe.url)
  return await read(safeUrl)
 }
 if(byoe.format==='pdf'){
  const pdf=await pdfToHtmlAsync(byoe.content)
  return {html:pdf.html,url:'byoe:pdf',fetched:new Date().toISOString(),totalPages:pdf.totalPages,warnings:pdf.warnings}
 }
 if(byoe.format==='markdown'||byoe.format==='csv'||byoe.format==='text'){
  const kind=byoe.format==='text'?'markdown':byoe.format
  return {html:markdownOrCsvToHtml(byoe.content,kind),url:'byoe:'+byoe.format,fetched:new Date().toISOString()}
 }
 return {html:String(byoe.content||''),url:'byoe:html',fetched:new Date().toISOString()}
}

export async function search(input,emit=()=>{}){
 const start=performance.now()
 const step=(label,detail)=>emit({label,detail,ms:Math.round(performance.now()-start)})
 step('Interpret query',input.query)

 if(input.byoe){
  step('Select sources','BYOE · '+(input.byoe.url||input.byoe.format.toUpperCase()))
  const doc=await resolveByoeDoc(input.byoe)
  step('Retrieve HTML','Loaded '+doc.url)
  const winner=evaluate(input,doc)
  winner.trace.sources=[{site:'Bring Your Own Evidence',url:doc.url,ok:true}]
  step('Parse structure',winner.trace.passages+' spans in document')
  step('Rank passages',winner.trace.candidates.length+' candidates retained')
  step('Resolve dependencies',winner.trace.evidence.length+' spans • '+winner.trace.missing.length+' unresolved')
  step('Pack evidence',winner.minimum+' tokens required • '+input.budget+' allowed')
  step('Evaluate',winner.status)
  return winner
 }

 const live=input.mode==='live'
 const urls=live?selectLiveEntries(input):[]
 step('Select sources',live?urls.map(x=>x[0]).join(', '):'Northstar • controlled HTML fixture')
 const docs=await Promise.allSettled(urls.map(x=>read(x[1])))
 const ready=docs.filter(d=>d.status==='fulfilled').map(d=>d.value)
 step('Retrieve HTML',live?ready.length+' of '+urls.length+' sources accessible':'Local snapshot • '+input.change)
 if(live&&!ready.length)throw Error('No accessible documents. Try another source.')
 const results=live?ready.map(d=>evaluate(input,d)):[evaluate(input)]
 const score=r=>(r.trace.candidates[0]?.score||0)+(['SUPPORTED','UNSUPPORTED','NEEDS_CONTEXT'].includes(r.status)?3:0)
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
