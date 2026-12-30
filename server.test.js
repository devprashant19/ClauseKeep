import test from 'node:test'
import assert from 'node:assert/strict'
process.env.NODE_ENV='test'
const {app}=await import('./server.js')
test('search response, trace and validation',async t=>{
 const s=app.listen(0,'127.0.0.1')
 await new Promise(resolve=>s.once('listening',resolve))
 t.after(()=>s.close())
 const post=(path,body)=>fetch('http://127.0.0.1:'+s.address().port+'/api/v1/search'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
 const input={query:'Starter'}
 assert.equal((await post('',{query:'',site:'unknown'})).status,400)
 const result=await (await post('',input)).json()
 assert.equal(result.price,15)
 assert.equal(result.trace,undefined)
 const lines=(await (await post('/stream',input)).text()).trim().split('\n').map(JSON.parse)
 assert.equal(lines.at(-1).result.price,15)
 assert.equal(lines.filter(r=>r.event).length,8)
})
