import test from 'node:test'
import assert from 'node:assert/strict'
import {indexDocuments,investigateDocuments,clearWorkspace,verifyWorkspaceEvidence} from './investigator.js'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
process.env.NODE_ENV='test'
const {app}=await import('./server.js')

const DOC_PRICING=`<main>
 <section><h2>CloudBox Pro</h2><p>Costs $19/month with monthly billing, SSO, and 99.95% uptime.</p></section>
 <section><h2>BetaHost</h2><p>Starts at $12/month (<a href="#b1">*</a>) with SSO.</p><aside id="b1">* Requires 12-month annual commitment only.</aside></section>
 <section><h2>NovaStack</h2><p>Costs $24/month with monthly billing and 30-day refund.</p></section>
 <section><h2>OrbitCloud</h2><p>Costs $35/month with monthly billing, SSO, and 60-day refund.</p></section>
</main>`
const DOC_REFUNDS=`# Refund & Terms Addendum

## CloudBox Professional
CloudBox Professional offers a 30-day money-back guarantee without annual commitment.

## BetaHost
BetaHost refunds: No refunds on annual promo.
`
const PDF_MINI='%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /MediaBox [0 0 612 792] /Contents 5 0 R >> endobj\n4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n5 0 obj << /Length 96 >> stream\nBT /F1 12 Tf 72 720 Td (CloudBox Pro supports custom domain and MFA.) Tj ET\nendstream endobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000229 00000 n \n0000000297 00000 n \ntrailer << /Size 6 /Root 1 0 R >>\nstartxref\n443\n%%EOF'

test('Phase 3-5: multi-doc indexing, PDF unpdf extraction, entity resolution, explain-why, and dependency ablation',async()=>{
 clearWorkspace('t1')
 clearWorkspace('t2')
 const indexed=await indexDocuments([
  {name:'pricing.html',format:'html',content:DOC_PRICING},
  {name:'refunds.md',format:'markdown',content:DOC_REFUNDS},
  {name:'terms.pdf',format:'pdf',content:Buffer.from(PDF_MINI,'latin1').toString('base64')}
 ],{sessionId:'t1'})
 assert.equal(indexed.length,3)
 assert.equal(indexed[2].totalPages,1)

 // Workspace session t2 cannot see t1's documents
 await assert.rejects(()=>investigateDocuments({query:'Find hosting under $30',sessionId:'t2'}),/No indexed documents/)

 const res=await investigateDocuments({
  query:'Find hosting under $30 monthly with SSO, MFA, 30-day refund, and without annual commitment',
  sessionId:'t1',
  sortBy:'cheapest_eligible',
  budget:2048
 })
 assert.equal(res.status,'MATCH')
 assert.ok(!res.matrix.some(m=>/^page \d+/i.test(m.provider)))
 const reversed=await investigateDocuments({query:res.query,documents:[
  {name:'terms.pdf',format:'pdf',content:Buffer.from(PDF_MINI,'latin1').toString('base64')},
  {name:'refunds.md',format:'markdown',content:DOC_REFUNDS},
  {name:'pricing.html',format:'html',content:DOC_PRICING}
 ]})
 assert.equal(reversed.status,'MATCH')
 assert.equal(reversed.explanations.selectedCandidate,'CloudBox Pro')
 const cb=res.matrix.find(m=>m.provider==='CloudBox Pro')
 assert.equal(cb.decision,'ELIGIBLE')
 assert.ok(cb.sources.includes('pricing.html')&&cb.sources.includes('refunds.md')&&cb.sources.includes('terms.pdf'))
 assert.equal(res.explanations.selectedCandidate,'CloudBox Pro')
 assert.ok(res.explanations.alternatives.some(a=>a.candidate==='BetaHost'&&a.remediation.includes('cheaper')))
 assert.ok(res.lineage.spans.some(s=>s.pageNumber===1))
 assert.ok(res.dependencyGraph.nodes.some(n=>n.id==='root'))

 // Remove governing MFA evidence from terms.pdf and verify recalculation
 const pdfNote=res.lineage.spans.find(s=>s.docName==='terms.pdf')
 assert.ok(pdfNote)
 const ablated=await investigateDocuments({
  query:'Find hosting under $30 monthly with SSO, MFA, 30-day refund, and without annual commitment',
  sessionId:'t1',
  excludedNodeIds:[pdfNote.id]
 })
 assert.notEqual(ablated.matrix.find(m=>m.provider==='CloudBox Pro').decision,'ELIGIBLE')
})

test('Phase 3-5 REST endpoints and extended MCP tools',async t=>{
 const s=app.listen(0,'127.0.0.1')
 await new Promise(resolve=>s.once('listening',resolve))
 t.after(()=>s.close())
 const base='http://127.0.0.1:'+s.address().port

 const idx=await (await fetch(base+'/api/v1/documents/index',{
  method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({documents:[{name:'p.html',format:'html',content:DOC_PRICING},{name:'r.md',format:'markdown',content:DOC_REFUNDS}]})
 })).json()
 assert.equal(idx.documents.length,2)
 assert.ok(idx.sessionId)
 assert.equal(verifyWorkspaceEvidence({sessionId:idx.sessionId}).verified,false)
 assert.equal(verifyWorkspaceEvidence({sessionId:idx.sessionId,fingerprint:idx.documents[1].fingerprint,spanIds:['d1_n1']}).verified,false)
 for(const sessionId of [undefined,'default',crypto.randomUUID()]){
  assert.equal((await fetch(base+'/api/v1/investigate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:'Find hosting',sessionId})})).status,400)
 }

 const inv=await (await fetch(base+'/api/v1/investigate',{
  method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({query:'Find hosting under $30 monthly with SSO and 30-day refund without annual commitment',sessionId:idx.sessionId})
 })).json()
 assert.equal(inv.status,'MATCH')

 const exp=await (await fetch(base+'/api/v1/explain',{
  method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({query:'Find hosting under $30 monthly with SSO and 30-day refund without annual commitment',sessionId:idx.sessionId})
 })).json()
 assert.equal(exp.explanations.selectedCandidate,'CloudBox Pro')

 const client=new Client({name:'inv-mcp-test',version:'1.0'})
 await client.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp')))
 const mcpInv=JSON.parse((await client.callTool({name:'investigate_documents',arguments:{query:'Find hosting under $30 monthly with SSO and 30-day refund without annual commitment',sessionId:idx.sessionId}})).content[0].text)
 assert.equal(mcpInv.status,'MATCH')
 const mcpVerify=JSON.parse((await client.callTool({name:'verify_evidence',arguments:{sessionId:idx.sessionId,fingerprint:idx.documents[0].fingerprint,spanIds:[inv.evidence[0].id]}})).content[0].text)
 assert.equal(mcpVerify.verified,true)
 await client.close()
})

test('unstructured input cannot prove that all offers fail',async()=>{
 const r=await investigateDocuments({sessionId:'empty-offers',query:'Find plans under $30',documents:[{name:'notes.html',format:'html',content:'<p>Pricing pending.</p>'}]})
 assert.equal(r.status,'INSUFFICIENT_EVIDENCE')
 assert.doesNotMatch(r.reason,/0 of 0/)
})

const fixtureDoc=(text,id='one',provider='PineHost')=>({name:id+'.html',format:'html',content:'<main><section><h2>'+provider+'</h2><p>'+text+'</p></section></main>'})
const runFixture=(documents,budget=1024,query='Find hosting under $20 monthly with SSO')=>investigateDocuments({query,documents,budget,sessionId:crypto.randomUUID()})
test('never approve with only a heading in the evidence packet',async()=>{
 const docs=[fixtureDoc('Costs $12/month. '+ 'Hosting details. '.repeat(100)+'Includes SSO.')]
 const rejected=await runFixture(docs,256)
 assert.equal(rejected.status,'BUDGET_TOO_SMALL')
 assert.equal(rejected.packet,null)
 assert.equal(rejected.explanations.selectedCandidate,null)
 assert.equal(rejected.metrics.tokenSavingsPct,null)
 const accepted=await runFixture(docs,rejected.metrics.requiredTokens)
 assert.equal(accepted.status,'MATCH')
 assert.ok(accepted.packet.evidence.some(n=>(Array.isArray(n)?n[2]:n.text).includes('SSO')))
})

test('cross-document pricing disagreements block the recommendation in either order',async()=>{
 const docs=[fixtureDoc('Costs $12/month. Includes SSO.'),fixtureDoc('Costs $29/month. Includes SSO.','other')]
 for(const order of [docs,[...docs].reverse()]){
  const r=await runFixture(order)
  assert.equal(r.status,'CONFLICT')
  assert.ok(r.trustIndicators.conflictingClaims)
  assert.equal(r.explanations.selectedCandidate,null)
 }
 const ambiguous=await runFixture([fixtureDoc('Costs $12/month.','a','Pro'),fixtureDoc('Includes SSO.','b','Pro')])
 assert.notEqual(ambiguous.status,'MATCH')
})

test('unrequested features cannot inflate trust counts',async()=>{
 const r=await runFixture([fixtureDoc('Costs $12/month. Includes SSO and email support.')])
 assert.equal(r.trustIndicators.requiredConditionsVerified,'2/2')
})

test('rejected candidates have audit citations outside the decision packet',async()=>{
 const r=await runFixture([fixtureDoc('Costs $12/month. Includes SSO.'),fixtureDoc('Costs $42/month. Includes SSO.','two','OakHost')])
 assert.equal(r.matrix.length,2)
 for(const id of r.matrix[1].evidenceIds){
  assert.ok(r.auditEvidence.some(n=>n.id===id&&n.docName))
  assert.ok(!r.packet.evidence.some(n=>n.id===id))
 }
})

test('additional seat prices are charged only above the included quantity',async()=>{
 for(const [cost,status] of [[3,'MATCH'],[6,'UNSUPPORTED']]){
  const r=await runFixture([fixtureDoc('Costs $9/month. Includes 1 seat. Additional seats cost $'+cost+' each.')],1024,'Find hosting under $20 monthly for 3 seats')
  assert.equal(r.matrix[0].price,9+cost*2)
  assert.equal(r.status,status)
 }
})
