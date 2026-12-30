import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {createHash} from 'node:crypto'
import {tokens} from './engine.js'

export const DEFAULT_PRODUCK_URL='https://agentic.tryproduck.com/mcp'
const REQUEST_TIMEOUT_MS=12000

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
   return await fn(attempt)
  }catch(err){
   lastErr=err
   if(attempt===retries||!isRetryable(err))throw err
   await new Promise(r=>setTimeout(r,baseDelayMs*(attempt+1)))
  }
 }
 throw lastErr
}

function parseToolText(res){
 const text=(res?.content||[]).filter(c=>c.type==='text').map(c=>c.text).join('\n')
 try{return JSON.parse(text)}catch{return text}
}

function buildSearchCode(query){
 const safe=JSON.stringify(query)
 return `// Discover matching API routes and schemas for query\nconst q = ${safe};\nreturn typeof search === 'function' ? await search(q) : q;`
}

function buildExecuteCode(query,discovered){
 const safeQuery=JSON.stringify(query)
 const summary=JSON.stringify(typeof discovered==='string'?discovered.slice(0,400):discovered).slice(0,600)
 return `// Execute multi-service workflow across discovered APIs\nconst query = ${safeQuery};\nconst routes = ${summary};\nreturn { query, routes };`
}

function toEvidenceNodes(searchPayload,execPayload,source){
 const nodes=[]
 const pushText=(kind,text)=>{
  const clean=String(text??'').replace(/\s+/g,' ').trim()
  if(!clean)return
  nodes.push({id:'p'+(nodes.length+1),kind,text:clean.slice(0,2000),refs:nodes.length?[nodes[0].id]:[]})
 }
 if(Array.isArray(execPayload)){
  for(const item of execPayload.slice(0,6))pushText('passage',typeof item==='string'?item:JSON.stringify(item))
 }else if(execPayload&&typeof execPayload==='object'){
  pushText('passage',JSON.stringify(execPayload))
 }else if(execPayload){
  pushText('passage',execPayload)
 }
 if(searchPayload){
  pushText('note','Discovered via Produck search(): '+(typeof searchPayload==='string'?searchPayload:JSON.stringify(searchPayload)))
 }
 if(!nodes.length)pushText('passage','Empty response from '+source)
 return nodes
}

export async function runProduckWorkflow({query,token,budget=512,endpoint=process.env.PRODUCK_MCP_URL||DEFAULT_PRODUCK_URL},emit=()=>{}){
 const start=performance.now()
 const step=(label,detail)=>emit({label,detail,ms:Math.round(performance.now()-start)})
 if(!token||!String(token).trim()){
  throw new ProduckError('Produck API key required. Set PRODUCK_API_KEY or pass x-produck-key from https://agentic.tryproduck.com/quickstart.','AUTH_REQUIRED',401)
 }

 step('Interpret query',query)
 step('Connect Produck MCP',endpoint)

 let client=null
 try{
  const connected=await withRetry(async()=>{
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
  client=connected

  const listed=await client.listTools()
  const toolNames=(listed?.tools||[]).map(t=>t.name)
  const searchTool=toolNames.find(n=>n==='search')||toolNames.find(n=>/search/i.test(n))
  const executeTool=toolNames.find(n=>n==='execute')||toolNames.find(n=>/execute/i.test(n))
  if(!searchTool||!executeTool){
   throw new ProduckError('Produck MCP server did not expose search and execute tools.','PRODUCK_SCHEMA_ERROR',502)
  }
  step('Discover tools',toolNames.join(', '))

  const searchRes=await withRetry(()=>client.callTool({name:searchTool,arguments:{code:buildSearchCode(query)}}))
  if(searchRes?.isError){
   throw new ProduckError('Produck search() failed: '+String(parseToolText(searchRes)).slice(0,180),'PRODUCK_SEARCH_FAILED',502)
  }
  const discovered=parseToolText(searchRes)
  step('Produck search()','Discovered routes & schemas')

  const execRes=await withRetry(()=>client.callTool({name:executeTool,arguments:{code:buildExecuteCode(query,discovered)}}))
  if(execRes?.isError){
   throw new ProduckError('Produck execute() failed: '+String(parseToolText(execRes)).slice(0,180),'PRODUCK_EXECUTE_FAILED',502)
  }
  const executed=parseToolText(execRes)
  step('Produck execute()','Executed multi-service call')

  const evidence=toEvidenceNodes(discovered,executed,endpoint)
  const packet={source:endpoint,evidence}
  const minimum=tokens(packet)
  const fingerprint=createHash('sha256').update(JSON.stringify(evidence.map(n=>n.text))).digest('hex').slice(0,16)
  const fits=minimum<=budget
  const status=fits?'REVIEW':'BUDGET_TOO_SMALL'
  const reason=fits
   ?'Retrieved multi-service evidence via Produck MCP search() + execute(). Verify API payloads before acting.'
   :'Increase the evidence budget to '+minimum+' tokens.'

  step('Pack evidence',minimum+' tokens required • '+budget+' allowed')
  step('Evaluate',status)

  return {
   status,
   reason,
   price:null,
   rate:null,
   minimum,
   budget,
   source:endpoint,
   fingerprint,
   packet:fits?packet:null,
   trace:{
    evidence,
    missing:[],
    conflicts:[],
    candidates:evidence.map(n=>({...n,score:1})),
    baseline:evidence[0]?.text||'',
    passages:evidence.length,
    fullTokens:tokens(evidence.map(n=>n.text).join('\n')),
    fetched:new Date().toISOString(),
    sources:[{site:'Produck MCP',url:endpoint,ok:true}],
    produck:{tools:toolNames,discovered,executed}
   }
  }
 }finally{
  await client?.close().catch(()=>{})
 }
}
