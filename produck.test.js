import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import {z} from 'zod'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import {runProduckWorkflow,runProduckReplay,getProduckTelemetry,ProduckError} from './produck.js'

process.env.NODE_ENV='test'
const {app}=await import('./server.js')

test('Produck workflow requires key, retries transient errors, and runs search + execute across APIs',async t=>{
 let searchCalls=0,execCalls=0,connectAttempts=0
 const mockApp=express()
 mockApp.use(express.json())
 mockApp.post('/mcp',async(req,res)=>{
  if(req.headers.authorization!=='Bearer valid-produck-key'){
   return res.status(401).json({error:'unauthorized'})
  }
  connectAttempts++
  if(connectAttempts===1){
   return res.status(503).json({error:'temporary overload'})
  }
  const mcp=new McpServer({name:'mock-produck',version:'1.0.0'})
  mcp.registerTool('search',{
   description:'Discover APIs',
   inputSchema:{code:z.string()}
  },async()=>{
   searchCalls++
   return {content:[{type:'text',text:JSON.stringify({
    result:{
     providers:[{id:'github',name:'GitHub REST'},{id:'tavily',name:'Tavily'},{id:'exa',name:'Exa'}],
     readyRoutes:['tavily:post:/search','exa:post:/search','firecrawl:post:/scrape']
    },
    error:null
   })}]}
  })
  mcp.registerTool('execute',{
   description:'Execute APIs',
   inputSchema:{code:z.string()}
  },async()=>{
   execCalls++
   return {content:[{type:'text',text:JSON.stringify({
    result:{
     tavily:{status:200,body:{results:[{title:'GitHub Docs',url:'https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api',content:'GITHUB_TOKEN is 1,000 requests per hour.'}]}},
     exa:{status:200,body:{results:[{title:'GitHub Docs',url:'https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api'}]}},
     extra:[{route_id:'frankfurter:get:/rate/{base}/{quote}',status:200,body:{base:'USD',quote:'INR',rate:93.5}}],
     targetUrl:'https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api',
     scraped:{status:200,body:{data:{html:'<main><h1>Rate limits</h1><p>The rate limit for GITHUB_TOKEN is 1,000 requests per hour per repository. For requests to resources that belong to a GitHub Enterprise Cloud account, the limit is 15,000 requests per hour per repository.</p></main>'}}}
    },
    error:null
   })}]}
  })
  const st=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true})
  res.on('close',()=>{st.close();mcp.close()})
  await mcp.connect(st)
  await st.handleRequest(req,res,req.body)
 })

 const mockServer=mockApp.listen(0,'127.0.0.1')
 await new Promise(resolve=>mockServer.once('listening',resolve))
 t.after(()=>mockServer.close())
 const endpoint='http://127.0.0.1:'+mockServer.address().port+'/mcp'

 await assert.rejects(
  ()=>runProduckWorkflow({query:'GITHUB_TOKEN rate limit',token:'',endpoint}),
  err=>err instanceof ProduckError&&err.code==='AUTH_REQUIRED'&&err.status===401
 )

 await assert.rejects(
  ()=>runProduckWorkflow({query:'GITHUB_TOKEN rate limit',token:'wrong-key',endpoint}),
  err=>err instanceof ProduckError&&err.code==='AUTH_REQUIRED'&&err.status===401
 )

 const events=[]
 const res=await runProduckWorkflow({query:'GITHUB_TOKEN rate limit',token:'valid-produck-key',ownership:'enterprise',budget:512,endpoint},e=>events.push(e))
 assert.equal(res.status,'SUPPORTED')
 assert.equal(res.rate,15000)
 assert.equal(searchCalls,1)
 assert.equal(execCalls,1)
 assert.equal(events.length,7)

 const tight=await runProduckWorkflow({query:'GITHUB_TOKEN rate limit',token:'valid-produck-key',budget:32,endpoint})
 assert.equal(tight.status,'BUDGET_TOO_SMALL')
 assert.equal(tight.packet,null)

 const replayed=await runProduckReplay({query:'GITHUB_TOKEN rate limit',token:'valid-produck-key',ownership:'enterprise',budget:512,endpoint})
 assert.equal(replayed.status,'SUPPORTED')
 assert.equal(replayed.trace.produck.replayed,true)
 assert.equal(replayed.trace.produck.rpcCount,1)
 assert.equal(searchCalls,2)
 assert.equal(execCalls,3)
 const general=await runProduckWorkflow({query:'GitHub GITHUB_TOKEN rate limit per repository',token:'valid-produck-key',budget:512,endpoint})
 assert.equal(general.status,'SUPPORTED')
 assert.equal(general.rateLimits.standard,1000)
 assert.equal(general.rateLimits.enterprise,15000)
 assert.equal(general.rate,null)
 assert.ok(general.packet.evidence.some(n=>n.id===general.rateLimits.evidenceId))
 const telemetry=getProduckTelemetry()
 assert.ok(telemetry.runtime.replayRuns>=1)
 assert.ok(telemetry.runtime.rpcSaved>=1)
 assert.ok(telemetry.runtime.recentReplays[0].verifiedChecks.every(c=>c.passed))
})

test('REST Produck endpoints enforce auth cleanly without leaking secrets',async t=>{
 const s=app.listen(0,'127.0.0.1')
 await new Promise(resolve=>s.once('listening',resolve))
 t.after(()=>s.close())
 const base='http://127.0.0.1:'+s.address().port

 const status=await fetch(base+'/api/v1/produck/status')
 assert.equal(status.status,200)
 const statusJson=await status.json()
 assert.equal(statusJson.acceptsHeaderKey,true)
 assert.equal(typeof statusJson.configured,'boolean')

 const noAuth=await fetch(base+'/api/v1/produck/workflow',{
  method:'POST',
  headers:{'Content-Type':'application/json'},
  body:JSON.stringify({query:'Check GitHub rate limits'})
 })
 assert.equal(noAuth.status,401)
 assert.equal((await noAuth.json()).code,'AUTH_REQUIRED')
})

test('public services never use a local development key for anonymous workflows',async t=>{
 const old={key:process.env.PRODUCK_API_KEY,service:process.env.K_SERVICE}
 t.after(()=>{
  for(const [name,value] of [['PRODUCK_API_KEY',old.key],['K_SERVICE',old.service]]){
   if(value===undefined)delete process.env[name]
   else process.env[name]=value
  }
 })
 process.env.PRODUCK_API_KEY='test-only'
 process.env.K_SERVICE='clausekeep'
 const s=app.listen(0,'127.0.0.1')
 await new Promise(resolve=>s.once('listening',resolve))
 t.after(()=>s.close())
 const base='http://127.0.0.1:'+s.address().port
 assert.equal((await (await fetch(base+'/api/v1/produck/status')).json()).configured,false)
})

test('shared demos require exact presets and enforce both rolling limits',async()=>{
 const {demoGate}=await import('./server.js')
 let now=0
 const reserve=demoGate(()=>now)
 const q='GitHub GITHUB_TOKEN rate limit per repository'
 assert.throws(()=>reserve('other','a'),{code:'PRESET_REQUIRED'})
 for(let i=0;i<3;i++)reserve(q,'a')
 assert.throws(()=>reserve(q,'a'),{code:'DEMO_LIMIT'})
 for(let i=0;i<9;i++)reserve('Cloudflare Workers Paid plan USD pricing',String(i))
 assert.throws(()=>reserve(q,'b'),{code:'DEMO_LIMIT'})
 now+=3600000
 assert.doesNotThrow(()=>reserve(q,'b'))
})

import {executionFailure} from './produck.js'
test('execution diagnostics distinguish authorization from credits and redact payloads',()=>{
 for(const [detail,status] of [['401 Unauthorized',401],['out_of_credits',402],['HTTP 402',402],['unexpected',502]]){
  const err=executionFailure({detail,private:'never-echo'})
  assert.equal(err.status,status)
  assert.doesNotMatch(err.message,/never-echo/)
 }
})

test('installation checks and runtime telemetry never count as official development replay',()=>{
 const t=getProduckTelemetry()
 const dev=t.developmentVerification
 assert.ok(dev.diagnostics.checksPassed>0)
 assert.equal(dev.diagnostics.checksPassed+dev.diagnostics.warnings+dev.diagnostics.failures,dev.diagnostics.checksTotal)
 assert.equal(dev.status,'JUDGMENT_ONLY')
 assert.match(dev.diagnostics.releaseQA.commit,/^[a-f0-9]{40}$/)
 assert.equal(dev.diagnostics.releaseQA.testsPassed,dev.diagnostics.releaseQA.testsTotal)
 const c=dev.officialCheck
 const snapshot=dev.registry
 assert.equal(snapshot.workflow,c.workflow)
 assert.ok(['verified','unverified'].includes(snapshot.status))
 assert.ok(Number.isSafeInteger(snapshot.successfulRuns)&&snapshot.successfulRuns>=0)
 if(snapshot.status==='verified')assert.ok(snapshot.successfulRuns>=2)
 assert.ok(Number.isFinite(Date.parse(snapshot.observedAt)))
 assert.deepEqual(Object.keys(snapshot).sort(),['observedAt','status','successfulRuns','version','workflow'])
 assert.equal(t.verifiedReplayProof.developmentRegistry,undefined)
 assert.deepEqual(c.stages.map(s=>s.ask),[[1,2,3],[4],[5],[4,5]])
 assert.ok(c.stages.every(s=>s.exitCode===2&&s.passed===0&&s.failed===0))
 assert.deepEqual([...new Set(c.stages.flatMap(s=>s.ask))],c.judgments.map((_,i)=>i+1))
 assert.equal(c.commit,dev.diagnostics.releaseQA.commit)
 assert.equal(t.verifiedReplayProof.developmentCheck,undefined)
 assert.equal(dev.reuseLift.runs.length,2)
 assert.equal(dev.reuseLift.runs[0].mode,'cold')
 assert.equal(dev.reuseLift.runs[1].workflowGenerated,true)
 assert.equal(dev.currentHarness.automatedPasses,0)
 assert.equal(t.verifiedReplayProof.developmentHarness,undefined)
})
