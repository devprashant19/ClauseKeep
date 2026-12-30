import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import {z} from 'zod'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import {runProduckWorkflow,ProduckError} from './produck.js'

process.env.NODE_ENV='test'
const {app}=await import('./server.js')

test('Produck workflow requires key and recovers from transient failures across search + execute',async t=>{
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
   return {content:[{type:'text',text:JSON.stringify([{api:'github',route:'GET /rate_limit'},{api:'weather',route:'GET /forecast'}])}]}
  })
  mcp.registerTool('execute',{
   description:'Execute APIs',
   inputSchema:{code:z.string()}
  },async()=>{
   execCalls++
   return {content:[{type:'text',text:JSON.stringify({github:{core:{remaining:4999}},weather:{tempC:24}})}]}
  })
  const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true})
  res.on('close',()=>{transport.close();mcp.close()})
  await mcp.connect(transport)
  await transport.handleRequest(req,res,req.body)
 })

 const mockServer=mockApp.listen(0,'127.0.0.1')
 await new Promise(resolve=>mockServer.once('listening',resolve))
 t.after(()=>mockServer.close())
 const endpoint='http://127.0.0.1:'+mockServer.address().port+'/mcp'

 await assert.rejects(
  ()=>runProduckWorkflow({query:'GitHub and weather',token:'',endpoint}),
  err=>err instanceof ProduckError&&err.code==='AUTH_REQUIRED'&&err.status===401
 )

 await assert.rejects(
  ()=>runProduckWorkflow({query:'GitHub and weather',token:'wrong-key',endpoint}),
  err=>err instanceof ProduckError&&err.code==='AUTH_REQUIRED'&&err.status===401
 )

 const events=[]
 const res=await runProduckWorkflow({query:'GitHub and weather',token:'valid-produck-key',budget:512,endpoint},e=>events.push(e))
 assert.equal(res.status,'REVIEW')
 assert.ok(res.packet.evidence.some(n=>n.text.includes('4999')))
 assert.ok(res.packet.evidence.some(n=>n.text.includes('Discovered via Produck search()')))
 assert.equal(searchCalls,1)
 assert.equal(execCalls,1)
 assert.equal(events.length,7)

 const tight=await runProduckWorkflow({query:'GitHub and weather',token:'valid-produck-key',budget:32,endpoint})
 assert.equal(tight.status,'BUDGET_TOO_SMALL')
 assert.equal(tight.packet,null)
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
