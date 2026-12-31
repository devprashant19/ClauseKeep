import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Script} from 'node:vm'
process.env.NODE_ENV='test'
const {app}=await import('./server.js')

test('client script parses cleanly without syntax errors',()=>{
 const code=readFileSync(new URL('./public/app.js',import.meta.url),'utf8')
 assert.doesNotThrow(()=>new Script(code))
})

test('search response, trace and validation',async t=>{
 const s=app.listen(0,'127.0.0.1')
 await new Promise(resolve=>s.once('listening',resolve))
 t.after(()=>s.close())
 const base='http://127.0.0.1:'+s.address().port
 const post=(path,body,headers={})=>fetch(base+'/api/v1/search'+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:typeof body==='string'?body:JSON.stringify(body)})
 const input={query:'Starter'}
 assert.equal((await post('',{query:'',site:'unknown'})).status,400)
 const result=await (await post('',input)).json()
 assert.equal(result.price,15)
 assert.equal(result.trace,undefined)
 const lines=(await (await post('/stream',input)).text()).trim().split('\n').map(JSON.parse)
 assert.equal(lines.at(-1).result.price,15)
 assert.equal(lines.filter(r=>r.event).length,8)
})

test('health, schema, benchmark, security headers, and error codes',async t=>{
 const s=app.listen(0,'127.0.0.1')
 await new Promise(resolve=>s.once('listening',resolve))
 t.after(()=>s.close())
 const base='http://127.0.0.1:'+s.address().port

 const health=await fetch(base+'/health')
 assert.equal(health.status,200)
 assert.equal(health.headers.get('x-content-type-options'),'nosniff')
 assert.equal(health.headers.get('x-frame-options'),'DENY')
 assert.equal((await health.json()).ok,true)

 const ready=await fetch(base+'/ready')
 assert.equal(ready.status,200)
 assert.equal((await ready.json()).service,'clausekeep')

 const schemaRes=await fetch(base+'/api/v1/schema')
 assert.equal(schemaRes.status,200)
 const schemaData=await schemaRes.json()
 assert.equal(schemaData.sources.length,4)
 assert.ok(schemaData.statuses.includes('SUPPORTED'))

 const badBench=await fetch(base+'/api/v1/benchmark?budget=999')
 assert.equal(badBench.status,400)
 assert.equal((await badBench.json()).code,'VALIDATION_ERROR')

 const notFound=await fetch(base+'/api/v1/does-not-exist')
 assert.equal(notFound.status,404)
 assert.equal((await notFound.json()).code,'NOT_FOUND')

 const badJson=await fetch(base+'/api/v1/search',{method:'POST',headers:{'Content-Type':'application/json'},body:'{bad'})
 assert.equal(badJson.status,400)
 assert.equal((await badJson.json()).code,'INVALID_JSON')

 const crossOrigin=await fetch(base+'/api/v1/search',{method:'POST',headers:{'Content-Type':'application/json','Origin':'https://evil.example'},body:JSON.stringify({query:'Starter'})})
 assert.equal(crossOrigin.status,403)
 assert.equal((await crossOrigin.json()).code,'FORBIDDEN_ORIGIN')

 const mcpGet=await fetch(base+'/mcp')
 assert.equal(mcpGet.status,405)
 assert.equal(mcpGet.headers.get('allow'),'POST')
 assert.equal((await mcpGet.json()).code,'METHOD_NOT_ALLOWED')

 const arena=await (await fetch(base+'/api/v1/arena',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:'Starter monthly price',budget:256})})).json()
 assert.equal(arena.strategies.length,4)

 const contra=await (await fetch(base+'/api/v1/contradictions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({})})).json()
 assert.equal(contra.hasConflict,false)

 const tm=await (await fetch(base+'/api/v1/time-machine',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({plan:'Starter',limit:10,priorFingerprint:'0000'})})).json()
 assert.equal(tm.entries.length,3)
 assert.equal(tm.fingerprintCheck.verdict,'INVALIDATED_NEEDS_RERETRIEVAL')

 const intel=await (await fetch(base+'/api/v1/produck/intelligence')).json()
 assert.ok(intel.verification.testSuites.length>=7)

 const ch=await (await fetch(base+'/api/v1/challenge',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:'Starter monthly price',budget:256,limit:10,billing:'monthly'})})).json()
 assert.equal(ch.conventional.status,'MATCH')
 assert.equal(ch.clausekeep.status,'EXCEEDS_LIMIT')
 assert.equal(ch.comparison.decisionsDiverged,true)
 assert.ok(ch.sourceSpans.length>0)

 const chAbl=await (await fetch(base+'/api/v1/challenge',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:'Starter monthly price',budget:256,limit:10,billing:'monthly',excludedNodeIds:[ch.clausekeep.evidence.find(n=>n.kind==='note').id]})})).json()
 assert.equal(chAbl.clausekeep.status,'INSUFFICIENT_EVIDENCE')
 assert.ok(chAbl.clausekeep.completenessPct<ch.clausekeep.completenessPct)
 assert.equal(ch.clausekeep.totalRequired,chAbl.clausekeep.totalRequired)
 assert.equal(ch.clausekeep.completenessPct,100)
 assert.match(ch.coverageMethod,/Fixture/)

 const repMd=await (await fetch(base+'/api/v1/report',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({challenge:ch,format:'markdown'})})).text()
 assert.match(repMd,/# ClauseKeep Evidence Audit Report/)
 assert.match(repMd,/EXCEEDS_LIMIT/)

 const openapi=await (await fetch(base+'/api/v1/openapi.json')).json()
 assert.equal(openapi.openapi,'3.1.0')
 assert.ok(openapi.paths['/api/v1/investigate'])
 for(const item of Object.values(openapi.paths)){
  assert.ok((item.post||item.get).responses['200'])
  if(item.post)assert.ok(item.post.requestBody.content['application/json'].schema.properties)
 }
 assert.equal(openapi.paths['/api/v1/documents/index'].post.requestBody.content['application/json'].schema.properties.documents.maxItems,12)

 const ev512=await (await fetch(base+'/api/v1/evaluation?budget=512')).json()
 assert.ok(ev512.totalCases>=100)
 assert.equal(ev512.silentBudgetIncrease,false)

 const tmDiff=await (await fetch(base+'/api/v1/time-machine',{
  method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({
   query:'Find hosting under $17 monthly',limit:17,billing:'monthly',
   docV1:{format:'html',content:'<main><section><h2>Alpha</h2><p>Alpha costs $15/month with monthly billing.</p></section></main>'},
   docV2:{format:'html',content:'<main><section><h2>Alpha</h2><p>Alpha costs $19/month with monthly billing.</p></section></main>'}
  })
 })).json()
 assert.equal(tmDiff.mode,'CUSTOM_VERSION_DIFF')
 assert.equal(tmDiff.versionDiff.priceDelta,4)
 assert.equal(tmDiff.versionDiff.decisionFlipped,true)
})

test('dashboard read throttle leaves interactive API capacity available',async t=>{
 const s=app.listen(0,'127.0.0.1')
 await new Promise(resolve=>s.once('listening',resolve))
 t.after(()=>s.close())
 const url='http://127.0.0.1:'+s.address().port+'/api/v1/'
 const headers={'X-Forwarded-For':'192.0.2.15','Content-Type':'application/json'}
 let res
 for(let i=0;i<=60;i++){res=await fetch(url+'produck/status',{headers});await res.text()}
 assert.equal(res.status,429)
 assert.ok(+res.headers.get('retry-after')<=60)
 const action=await fetch(url+'search',{method:'POST',headers,body:JSON.stringify({query:'Starter monthly price'})})
 assert.equal(action.status,200)
 await action.text()
})

test('a fresh instance never reports historical replay lift as live',async()=>{
 const {getProduckTelemetry}=await import('./produck.js')
 const telemetry=getProduckTelemetry()
 const rt=Object.values(telemetry).find(v=>v?.recentReplays)
 if(!rt.recentReplays.length)assert.equal(rt.reuseLiftPct,null)
})
