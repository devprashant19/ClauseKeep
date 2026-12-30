import test from 'node:test'
import assert from 'node:assert/strict'
import {evaluate} from './engine.js'
import {assertSafePublicUrl,markdownOrCsvToHtml} from './live.js'
import {analyzeContradictions,DEFAULT_CONFLICT_SCENARIO} from './contradictions.js'

test('fixes all five query interpretation failure modes',()=>{
 const cmp=evaluate({query:'Compare Starter and Studio monthly prices'})
 assert.equal(cmp.status,'SUPPORTED')
 assert.match(cmp.reason,/Starter: \$15\/mo/)
 assert.match(cmp.reason,/Studio: \$24\/mo/)

 const under10=evaluate({query:'Which plans cost under $10 monthly?'})
 assert.equal(under10.status,'MATCH')
 assert.match(under10.reason,/Solo \$7/)
 assert.ok(!/Starter/.test(under10.reason))

 const sso=evaluate({query:'Does Starter include SSO?'})
 assert.equal(sso.status,'UNSUPPORTED')
 assert.match(sso.reason,/SSO/i)

 const ann=evaluate({query:'Can I buy Starter for $10 per month paid annually?'})
 assert.equal(ann.status,'MATCH')
 assert.equal(ann.price,9)

 const v6=evaluate({query:'Does Vite 6 support Node.js 18?'},{url:'https://v6.vite.dev/blog/announcing-vite6',html:'<main><p>Vite 6 supports Node.js 18, 20, and 22+.</p></main>'})
 assert.equal(v6.status,'SUPPORTED')
 const v7=evaluate({query:'Does Vite 7 support Node.js 18?'},{url:'https://vite.dev/blog/announcing-vite7',html:'<main><p>Vite now requires Node.js 20.19+, 22.12+. We have dropped Node.js 18.</p></main>'})
 assert.equal(v7.status,'UNSUPPORTED')
})

test('universal conditional search works on unseen HTML hosting providers',()=>{
 const hostingHtml=`<main><h1>Cloud Hosting</h1>
  <section><h2>Provider A</h2><p>Starts at $12/month with monthly billing, custom domains, and free SSL certificate.</p></section>
  <section><h2>Provider B</h2><p>Starts at $9/month (<a href="#pb">See terms</a>). Includes custom domain and free SSL certificate.</p><aside id="pb"><p>Billed annually only.</p><p>No month-to-month plan is available.</p></aside></section>
  <section><h2>Provider C</h2><p>Costs $18/month with monthly billing and free SSL certificate.</p></section>
  <section><h2>Provider D</h2><p>Costs $25/month with monthly billing, custom domains, and free SSL certificate.</p></section>
 </main>`
 const res=evaluate({
  query:"Find a hosting provider under $20 monthly that supports custom domains, has a free SSL certificate and doesn't require annual billing",
  budget:1024
 },{html:hostingHtml,url:'byoe:html'})
 assert.equal(res.status,'MATCH')
 const byName=Object.fromEntries(res.trace.matrix.map(m=>[m.name,m.decision]))
 assert.equal(byName['Provider A'],'ELIGIBLE')
 assert.equal(byName['Provider B'],'REJECTED')
 assert.equal(byName['Provider C'],'NEEDS_EVIDENCE')
 assert.equal(byName['Provider D'],'OVER_BUDGET')
})

test('Evidence X-Ray node exclusion updates completeness and status',()=>{
 const full=evaluate({query:'Starter monthly price'})
 assert.equal(full.status,'EXCEEDS_LIMIT')
 const noteId=full.trace.evidence.find(n=>n.kind==='note').id
 const ablated=evaluate({query:'Starter monthly price',excludedNodeIds:[noteId]})
 assert.equal(ablated.status,'INSUFFICIENT_EVIDENCE')
 assert.ok(ablated.trace.missing.some(m=>m.includes('removed')))
})

test('BYOE Markdown/CSV conversion and SSRF URL guards',async()=>{
 const mdHtml=markdownOrCsvToHtml('# Plan\n\nPro costs $5[^p].\n\n[^p]: Monthly costs $12.','markdown')
 const mdRes=evaluate({query:'Pro monthly'},{html:mdHtml,url:'byoe:markdown'})
 assert.ok(mdRes.packet.evidence.some(n=>n.text.includes('Monthly costs $12')))

 const csvHtml=markdownOrCsvToHtml('Provider,Monthly\nAlpha,$14','csv')
 const csvRes=evaluate({query:'Alpha'},{html:csvHtml,url:'byoe:csv'})
 assert.ok(csvRes.packet.evidence.some(n=>n.text.includes('$14')))

 await assert.rejects(()=>assertSafePublicUrl('http://example.com'))
 await assert.rejects(()=>assertSafePublicUrl('https://localhost/secret'))
 await assert.rejects(()=>assertSafePublicUrl('https://127.0.0.1/secret'))
 await assert.rejects(()=>assertSafePublicUrl('https://169.254.169.254/latest/meta-data/'))
})

test('contradiction analyzer classifies compatible, outdated, unverified, and direct conflicts',()=>{
 const base=analyzeContradictions(DEFAULT_CONFLICT_SCENARIO)
 assert.equal(base.hasConflict,false)
 assert.ok(base.relations.some(r=>r.type==='COMPATIBLE_DIFFERENT_PERIOD'))
 assert.ok(base.relations.some(r=>r.type==='OUTDATED_PROMO'))
 assert.ok(base.relations.some(r=>r.type==='UNVERIFIED_EXTERNAL'))

 const bad=analyzeContradictions([
  {source:'Page A',sourceType:'official',text:'Starter monthly billing costs $15/month.'},
  {source:'Page B',sourceType:'official',text:'Starter monthly billing costs $22/month.'}
 ])
 assert.equal(bad.hasConflict,true)
 assert.equal(bad.conflicts.length,1)
})

test('strict boundary comparators, currencies, arbitrary terms, and contractual exceptions',()=>{
 // Strict under $7 MUST exclude Solo ($7)
 const strictUnder7=evaluate({query:'Which plans cost under $7 monthly?'})
 assert.equal(strictUnder7.status,'UNSUPPORTED')
 assert.ok(!/Solo \$7\/mo\)/.test(strictUnder7.reason))

 // Inclusive at most $7 MUST include Solo ($7)
 const atMost7=evaluate({query:'Which plans cost at most $7 monthly?'})
 assert.equal(atMost7.status,'MATCH')
 assert.match(atMost7.reason,/Solo \$7\/mo/)

 // Unseen EU currency + arbitrary open-vocab features + contractual exception
 const euHtml=`<main><h1>EU Vault Tiers</h1>
  <section><h2>VaultCore</h2><p>Costs €14/month with monthly billing, BYOK encryption, and zero-downtime PITR.</p></section>
  <section><h2>VaultPromo</h2><p>Starts at €9/month<a href="#vp">*</a> with BYOK encryption and zero-downtime PITR.</p><aside id="vp">* Introductory rate; renews at €29/month. Requires annual commitment and setup fee.</aside></section>
  <section><h2>VaultUSD</h2><p>Costs $12/month with BYOK encryption and zero-downtime PITR.</p></section>
 </main>`
 const res=evaluate({
  query:'Find a provider under €18 monthly that supports BYOK encryption and zero-downtime PITR without setup fee',
  budget:1024
 },{html:euHtml,url:'byoe:eu'})
 assert.equal(res.status,'MATCH')
 const byName=Object.fromEntries(res.trace.matrix.map(m=>[m.name,m]))
 assert.equal(byName['VaultCore'].decision,'ELIGIBLE')
 assert.equal(byName['VaultCore'].currency,'EUR')
 assert.equal(byName['VaultPromo'].decision,'REJECTED')
 assert.ok(byName['VaultPromo'].exceptions.some(e=>/Introductory|Renews|annual/i.test(e)))
 assert.equal(byName['VaultUSD'].decision,'NEEDS_EVIDENCE')
 assert.match(byName['VaultUSD'].reason,/USD.*EUR/)
})
