import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {evaluate,tokens,detectSafetyWarnings} from './engine.js'

export const DEFAULT_PRODUCK_URL='https://agentic.tryproduck.com/mcp'
const REQUEST_TIMEOUT_MS=20000

let verifiedReplayProof=null
try{
 verifiedReplayProof=JSON.parse(readFileSync(new URL('./produck-verified-replay.json',import.meta.url),'utf8'))
}catch{}

// Installation health and hosted API replays cannot prove a development run.
const developmentDiagnostics=verifiedReplayProof?.developmentDiagnostics??null
const registry=verifiedReplayProof?.developmentRegistry??null
const developmentCheck=verifiedReplayProof?.developmentCheck??null
const currentHarness=verifiedReplayProof?.currentHarness??null
const developmentReuse=verifiedReplayProof?.developmentReuse??null
if(verifiedReplayProof){
 delete verifiedReplayProof.developmentDiagnostics
 delete verifiedReplayProof.developmentRegistry
 delete verifiedReplayProof.developmentCheck
 delete verifiedReplayProof.currentHarness
 delete verifiedReplayProof.developmentReuse
}

const runtimeStats={
 totalRuns:0,
 succeeded:0,
 failed:0,
 retriesRecovered:0,
 replayRuns:0,
 rpcSaved:0,
 apiUsage:{},
 recentExecutions:[],
 recentReplays:[]
}
const verifiedRecipes=new Map()

export function getProduckTelemetry(){
 const avgColdMs=runtimeStats.recentReplays.length
  ?Math.round(runtimeStats.recentReplays.reduce((s,r)=>s+r.coldMs,0)/runtimeStats.recentReplays.length)
  :null
 const avgReplayMs=runtimeStats.recentReplays.length
  ?Math.round(runtimeStats.recentReplays.reduce((s,r)=>s+r.replayMs,0)/runtimeStats.recentReplays.length)
  :null
 const reuseLiftPct=avgColdMs&&avgReplayMs&&avgColdMs>0?Math.round((1-avgReplayMs/avgColdMs)*100):null
 return {
  endpoint:process.env.PRODUCK_MCP_URL||DEFAULT_PRODUCK_URL,
  configured:Boolean((process.env.K_SERVICE||process.env.NODE_ENV==='production'?process.env.CLAUSEKEEP_DEMO_SECRET:process.env.PRODUCK_API_KEY)||process.env.CLAUSEKEEP_DEMO_SECRET),
  runtime:{
   ...runtimeStats,
   apiUsage:{...runtimeStats.apiUsage},
   recentExecutions:[...runtimeStats.recentExecutions],
   recentReplays:[...runtimeStats.recentReplays],
   savedRecipes:verifiedRecipes.size,
   avgColdMs,
   avgReplayMs,
   reuseLiftPct
  },
  verifiedReplayProof,
  developmentVerification:{
   status:developmentCheck?.mode??'UNAVAILABLE',
   diagnostics:developmentDiagnostics,
   officialCheck:developmentCheck,
   currentHarness,
   registry,
   reuseLift:developmentReuse
  }
 }
}

function recordRun(entry){
 runtimeStats.totalRuns++
 if(entry.ok)runtimeStats.succeeded++
 else runtimeStats.failed++
 for(const api of entry.usedApis||[]){
  runtimeStats.apiUsage[api]=(runtimeStats.apiUsage[api]||0)+1
 }
 runtimeStats.recentExecutions.unshift(entry)
 runtimeStats.recentExecutions=runtimeStats.recentExecutions.slice(0,12)
}

export class ProduckError extends Error{
 constructor(message,code='PRODUCK_UNAVAILABLE',status=503){
  super(message)
  this.code=code
  this.status=status
 }
}

function isRetryable(err){
 const msg=String(err?.message||'')
 const code=err?.code||err?.status
 if(code===401||code===403||code===400||/401|403|unauthorized/i.test(msg))return false
 return code===429||code>=500||/timeout|abort|ECONNRESET|ETIMEDOUT|502|503|504|429/i.test(msg)
}

export async function withRetry(fn,{retries=2,baseDelayMs=250}={}){
 let lastErr
 for(let attempt=0;attempt<=retries;attempt++){
  try{
   const res=await fn(attempt)
   if(attempt>0)runtimeStats.retriesRecovered++
   return res
  }catch(err){
   lastErr=err
   if(attempt===retries||!isRetryable(err))throw err
   await new Promise(r=>setTimeout(r,baseDelayMs*(attempt+1)))
  }
 }
 throw lastErr
}

export function executionFailure(value){
 const detail=typeof value==='string'?value:JSON.stringify(value)||''
 if(/out_of_credits|\b402\b|payment required/i.test(detail))
  return new ProduckError('Produck reported a credit restriction during execution. Check routing and account entitlements with Produck support.','PRODUCK_CREDIT_RESTRICTION',402)
 if(/\b401\b|unauthorized/i.test(detail))
  return new ProduckError('Execution returned 401 after connection. Verify service access with Produck support.','PRODUCK_EXECUTION_AUTH',401)
 return new ProduckError('Produck execute() failed.','PRODUCK_EXECUTE_FAILED',502)
}

function parseToolPayload(res,execution=false){
 const raw=(res?.content||[]).filter(c=>c.type==='text').map(c=>c.text).join('\n')
 try{
  const parsed=JSON.parse(raw)
  if(parsed&&typeof parsed==='object'&&'result' in parsed){
   if(parsed.error&&execution)throw executionFailure(parsed.error)
   if(parsed.error)throw new ProduckError('Produck returned an upstream error.','PRODUCK_TOOL_ERROR',502)
   return parsed.result
  }
  return parsed
 }catch(err){
  if(err instanceof ProduckError)throw err
  throw new ProduckError('No structured response from Produck.','PRODUCK_SCHEMA_ERROR',502)
 }
}

function buildSearchCode(query){
 const q=JSON.stringify(query)
 return `async () => {
  const discovery = await produck.search(${q}, { limit: 5 });
  const providers = (discovery.providers || []).map(p => ({ id: p.id, name: p.name, category: p.category, auth_mode: p.auth_mode }));
  const [tav, exa, fc] = await Promise.all([
    produck.search("web search", { provider: "tavily", limit: 3 }),
    produck.search("search", { provider: "exa", limit: 3 }),
    produck.search("scrape", { provider: "firecrawl", limit: 3 })
  ]);
  const ready = [tav, exa, fc].flatMap(r => r.candidates || []).filter(c => ["public", "instant", "ready"].includes(c.auth_status)).map(c => c.routeId);
  return { providers, readyRoutes: ready };
}`
}

function buildExecuteCode(query){
 const q=JSON.stringify(query)
 const wantsFx=/\b(usd|inr|eur|gbp|currency|exchange|rate|price|cost|paid|free|\$)\b/i.test(query)
 const pkgMatch=query.match(/\b(express|vite|zod|parse5|js-tiktoken|react|next)\b/i)
 const pkg=pkgMatch?pkgMatch[1].toLowerCase():null
 return `async () => {
  const calls = [
    produck.call({ route_id: "tavily:post:/search", body: { query: ${q}, max_results: 3 } }),
    produck.call({ route_id: "exa:post:/search", body: { query: ${q}, numResults: 3 } })
  ];
  ${wantsFx?'calls.push(produck.call({ route_id: "frankfurter:get:/rate/{base}/{quote}", path_params: { base: "USD", quote: "INR" } }));':''}
  ${pkg?`calls.push(produck.call({ route_id: "osv:post:/v1/query", body: { package: { name: ${JSON.stringify(pkg)}, ecosystem: "npm" } } }));`:''}
  const settled = await Promise.allSettled(calls);
  const pick = idx => settled[idx]?.status === "fulfilled" ? settled[idx].value : { error: String(settled[idx]?.reason || "failed") };
  const tavily = pick(0);
  const exa = pick(1);
  const extra = settled.slice(2).map(s => s.status === "fulfilled" ? s.value : { error: String(s.reason || "failed") });
  const urls = [
    ...(exa.body?.results || []).map(r => r.url),
    ...(tavily.body?.results || []).map(r => r.url)
  ].filter(u => typeof u === "string" && u.startsWith("https://") && !/github\\.net\\.cn/i.test(u));
  const targetUrl = urls[0] || null;
  let scraped = null;
  if (targetUrl) {
    try {
      scraped = await produck.call({ route_id: "firecrawl:post:/scrape", body: { url: targetUrl, formats: ["html"] } });
    } catch (e) {
      scraped = { error: String(e) };
    }
  }
  return { tavily, exa, extra, targetUrl, scraped };
}`
}

function summarizeProduckMeta(discovered,executed,targetUrl,usedApis){
 const tav0=executed?.tavily?.body?.results?.[0]
 const tavilySnippet=tav0?{
  title:tav0.title||'',
  url:tav0.url||'',
  content:String(tav0.content||'').slice(0,500),
  tokens:tokens(tav0.content||'')
 }:null
 const exaSources=(executed?.exa?.body?.results||[]).slice(0,3).map(r=>({title:r.title||r.url,url:r.url}))
 const fxRaw=(executed?.extra||[]).find(x=>x?.status===200&&x?.route_id?.startsWith('frankfurter')&&x?.body?.rate)
 const fx=fxRaw?{base:fxRaw.body.base,quote:fxRaw.body.quote,rate:fxRaw.body.rate,date:fxRaw.body.date}:null
 const osvRaw=(executed?.extra||[]).find(x=>x?.status===200&&x?.route_id?.startsWith('osv'))
 const osv=osvRaw?{vulns:(osvRaw.body?.vulns||[]).length}:null
 return {providers:discovered?.providers||[],usedApis,targetUrl,tavilySnippet,exaSources,fx,osv}
}

function toFallbackNodes(discovered,executed,source){
 const nodes=[]
 const add=(kind,text)=>{
  const clean=String(text??'').replace(/\s+/g,' ').trim()
  if(!clean)return
  nodes.push({id:'p'+(nodes.length+1),kind,text:clean.slice(0,600),refs:nodes.length?[nodes[0].id]:[]})
 }
 const tavResults=executed?.tavily?.body?.results||[]
 for(const r of tavResults.slice(0,2)){
  add('passage',`${r.title||'Tavily result'} (${r.url||''}): ${r.content||''}`)
 }
 const exaResults=executed?.exa?.body?.results||[]
 if(exaResults.length){
  add('note','Exa discovered sources: '+exaResults.slice(0,3).map(r=>`${r.title||r.url} (${r.url})`).join(' | '))
 }
 for(const ex of executed?.extra||[]){
  if(ex?.status===200&&ex?.body&&typeof ex.body==='object')add('note',`${ex.route_id||'extra'}: ${JSON.stringify(ex.body)}`)
 }
 if(!nodes.length)return []
 if(discovered?.providers?.length){
  add('note','Produck search() providers: '+discovered.providers.map(p=>p.id).join(', '))
 }
 if(!nodes.length)add('passage','No structured results returned from '+source)
 return nodes
}

export async function runProduckWorkflow({query,token,budget=512,ownership='unknown',planTier='unknown',runtimeVersion='',profile='general',excludedNodeIds=[],skipDiscovery=false,endpoint=process.env.PRODUCK_MCP_URL||DEFAULT_PRODUCK_URL},emit=()=>{}){
 const start=performance.now()
 const step=(label,detail)=>emit({label,detail,ms:Math.round(performance.now()-start)})
 if(!token||!String(token).trim()){
  throw new ProduckError('Produck API key required. Set PRODUCK_API_KEY or pass x-produck-key from https://agentic.tryproduck.com/quickstart.','AUTH_REQUIRED',401)
 }

 const recipeKey=createHash('sha256').update([query.trim().toLowerCase(),ownership,planTier,runtimeVersion].join('|')).digest('hex').slice(0,12)
 const existingRecipe=verifiedRecipes.get(recipeKey)
 const replaying=Boolean(skipDiscovery&&existingRecipe)

 step('Interpret query',query)
 step('Connect Produck MCP',endpoint)

 let client=null
 try{
  client=await withRetry(async()=>{
   const c=new Client({name:'clausekeep-produck-client',version:'1.0.0'})
   const t=new StreamableHTTPClientTransport(new URL(endpoint),{
    requestInit:{
     headers:{Authorization:'Bearer '+String(token).trim()},
     signal:AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    }
   })
   try{
    await c.connect(t)
    return c
   }catch(err){
    await c.close().catch(()=>{})
    if(/401|unauthorized/i.test(String(err?.message||''))){
     throw new ProduckError('Produck API key rejected (401 Unauthorized). Check your key at https://agentic.tryproduck.com/quickstart.','AUTH_REQUIRED',401)
    }
    throw err
   }
  })

  const listed=await client.listTools()
  const toolNames=(listed?.tools||[]).map(t=>t.name)
  const searchTool=toolNames.find(n=>n==='search')||toolNames.find(n=>/search/i.test(n))
  const executeTool=toolNames.find(n=>n==='execute')||toolNames.find(n=>/execute/i.test(n))
  if(!searchTool||!executeTool){
   throw new ProduckError('Produck MCP server did not expose search and execute tools.','PRODUCK_SCHEMA_ERROR',502)
  }
  step('Discover tools',toolNames.join(', '))

  let discovered=existingRecipe?.discovered||null
  let searchMs=0
  let rpcCount=1
  if(replaying){
   step('Reuse verified recipe',`${existingRecipe.recipeId} (${existingRecipe.readyRoutes.length} routes cached; 1 RPC skipped)`)
  }else{
   const tSearch=performance.now()
   const searchRes=await withRetry(()=>client.callTool({name:searchTool,arguments:{code:buildSearchCode(query)}}))
   searchMs=Math.round(performance.now()-tSearch)
   if(searchRes?.isError){
    throw new ProduckError('Produck search() failed.','PRODUCK_SEARCH_FAILED',502)
   }
   discovered=parseToolPayload(searchRes)
   rpcCount=2
   const routeCount=discovered?.readyRoutes?.length||discovered?.providers?.length||0
   step('Produck search()',`${routeCount} providers/routes discovered (${searchMs} ms)`)
  }

  // Never replay a potentially billable execution after an ambiguous failure.
  const tExec=performance.now()
  const execRes=await client.callTool({name:executeTool,arguments:{code:buildExecuteCode(query)}})
   .catch(err=>{throw executionFailure([err?.status,err?.code,err?.message])})
  const executeMs=Math.round(performance.now()-tExec)
  if(execRes?.isError){
   throw executionFailure(execRes.content)
  }
  const executed=parseToolPayload(execRes,true)
  if(!executed||typeof executed!=='object')throw new ProduckError('Invalid provider response.','PRODUCK_SCHEMA_ERROR',502)
  if(executed.error)throw executionFailure(executed.error)
  const providers=[executed.tavily,executed.exa,executed.scraped,...(executed.extra||[])].filter(Boolean)
  const denied=providers.filter(p=>[401,402].includes(Number(p.status)))
  if(denied.length&&!providers.some(p=>p.status===200))throw executionFailure(denied.map(p=>p.status))
  if(denied.length)step('Partial provider access','Some services returned authorization or credit restrictions.')
  const usedApis=[
   executed?.tavily?.status===200?'Tavily':null,
   executed?.exa?.status===200?'Exa':null,
   executed?.scraped?.status===200?'Firecrawl':null,
   ...(executed?.extra||[]).filter(x=>x?.status===200).map(x=>String(x.route_id||'API').split(':')[0])
  ].filter(Boolean)
  step('Produck execute()',usedApis.length?`${usedApis.join(' + ')} succeeded (${executeMs} ms)`:'Multi-service call completed')

  const scrapedHtml=executed?.scraped?.body?.data?.html
  const targetUrl=typeof executed.targetUrl==="string"&&executed.targetUrl.startsWith("https://")?executed.targetUrl:null
  const produckMeta={...summarizeProduckMeta(discovered,executed,targetUrl,usedApis),replayed:replaying,rpcCount,searchMs,executeMs}

  const finalizeRun=(out)=>{
   const totalMs=Math.round(performance.now()-start)
   if(!replaying&&out.status!=='BUDGET_TOO_SMALL'&&out.status!=='INSUFFICIENT_EVIDENCE'){
    verifiedRecipes.set(recipeKey,{
     recipeId:recipeKey,
     query,
     discovered,
     readyRoutes:discovered?.readyRoutes||[],
     usedApis,
     coldMs:totalMs,
     searchMs,
     executeMs,
     status:out.status,
     fingerprint:out.fingerprint
    })
   }else if(replaying&&existingRecipe){
    runtimeStats.replayRuns++
    runtimeStats.rpcSaved++
    const latencyLiftPct=existingRecipe.coldMs>0?Math.round((1-totalMs/existingRecipe.coldMs)*100):0
    const statusMatch=out.status===existingRecipe.status
    runtimeStats.recentReplays.unshift({
     ts:new Date().toISOString(),
     recipeId:recipeKey,
     query,
     coldMs:existingRecipe.coldMs,
     replayMs:totalMs,
     rpcCold:2,
     rpcReplay:1,
     latencyLiftPct,
     verifiedChecks:[
      {name:'Discovery RPC skipped',passed:rpcCount===1},
      {name:'Output decision parity',passed:statusMatch},
      {name:'Live APIs succeeded',passed:usedApis.length>0}
     ]
    })
    runtimeStats.recentReplays=runtimeStats.recentReplays.slice(0,12)
   }
   recordRun({ts:new Date().toISOString(),ok:true,replayed:replaying,rpcCount,status:out.status,usedApis,tokens:out.minimum,ms:totalMs})
   return out
  }

  if(typeof scrapedHtml==='string'&&scrapedHtml.length>100&&scrapedHtml.length<=2000000&&targetUrl?.startsWith('https://')){
   const evaluated=evaluate({query,budget,ownership,planTier,runtimeVersion,profile,excludedNodeIds},{html:scrapedHtml,url:targetUrl,fetched:new Date().toISOString()})
   if(evaluated.trace.candidates.length&&evaluated.status!=='INSUFFICIENT_EVIDENCE'){
    const extraNotes=(executed?.extra||[]).filter(x=>x?.status===200&&x?.body).map(x=>({
     site:String(x.route_id||'produck').split(':')[0],
     url:targetUrl,
     ok:true,
     summary:JSON.stringify(x.body).slice(0,140)
    }))
    evaluated.trace.sources=[
     {site:'Produck ('+(usedApis.join(' + ')||'MCP')+')',url:targetUrl,ok:true},
     ...extraNotes
    ]
    evaluated.trace.produck=produckMeta
    step('Parse & pack HTML',evaluated.minimum+' tokens required • '+budget+' allowed')
    step('Evaluate',evaluated.status)
    return finalizeRun(evaluated)
   }
  }

  const evidence=toFallbackNodes(discovered,executed,targetUrl||endpoint)
  const packet={source:targetUrl||endpoint,evidence}
  const minimum=tokens(packet)
  const fingerprint=createHash('sha256').update(JSON.stringify(evidence.map(n=>n.text))).digest('hex').slice(0,16)
  const fits=evidence.length>0&&minimum<=budget
  const status=!evidence.length?'INSUFFICIENT_EVIDENCE':fits?'REVIEW':'BUDGET_TOO_SMALL'
  const reason=!evidence.length?'No public evidence was returned by the search providers.':fits
   ?'Retrieved multi-service evidence via Produck MCP ('+(usedApis.join(' + ')||'search + execute')+'). Review source provenance before acting.'
   :'Increase the evidence budget to '+minimum+' tokens.'

  step('Pack evidence',minimum+' tokens required • '+budget+' allowed')
  step('Evaluate',status)

  return finalizeRun({
   status,
   reason,
   price:null,
   rate:null,
   minimum,
   budget,
   source:targetUrl||endpoint,
   fingerprint,
   packet:fits?packet:null,
   trace:{
    evidence,
    missing:[],
    conflicts:[],
    safetyWarnings:detectSafetyWarnings(evidence),
    candidates:evidence.map(n=>({...n,score:1})),
    baseline:evidence[0]?.text||'',
    passages:evidence.length,
    fullTokens:tokens(evidence.map(n=>n.text).join('\n')),
    fetched:new Date().toISOString(),
    sources:[{site:'Produck MCP ('+(usedApis.join(' + ')||'router')+')',url:targetUrl||endpoint,ok:true}],
    produck:produckMeta
   }
  })
 }catch(err){
  recordRun({ts:new Date().toISOString(),ok:false,code:err?.code||'ERROR',ms:Math.round(performance.now()-start)})
  throw err
 }finally{
  await client?.close().catch(()=>{})
 }
}

export async function runProduckReplay(opts){
 const out=await runProduckWorkflow({...opts,skipDiscovery:true})
 return out
}
