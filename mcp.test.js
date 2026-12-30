import test from 'node:test'
import assert from 'node:assert/strict'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
process.env.NODE_ENV='test'
const {app}=await import('./server.js')

test('MCP agent receives a decision and lists sources',async t=>{
 const s=app.listen(0,'127.0.0.1')
 await new Promise(resolve=>s.once('listening',resolve))
 t.after(()=>s.close())
 const client=new Client({name:'test',version:'1.0'})
 await client.connect(new StreamableHTTPClientTransport(new URL('http://127.0.0.1:'+s.address().port+'/mcp')))
 const result=await client.callTool({name:'search_evidence',arguments:{query:'Starter'}})
 assert.equal(JSON.parse(result.content[0].text).price,15)
 const annual=await client.callTool({name:'search_evidence',arguments:{query:'Can I buy Starter for $10 per month paid annually?'}})
 const annualData=JSON.parse(annual.content[0].text)
 assert.equal(annualData.status,'MATCH')
 assert.equal(annualData.price,9)
 const sources=await client.callTool({name:'list_sources',arguments:{}})
 const parsedSources=JSON.parse(sources.content[0].text)
 assert.equal(parsedSources.liveSources.length,4)
 await client.close()
})
