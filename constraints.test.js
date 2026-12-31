import test from 'node:test'
import assert from 'node:assert/strict'
import {evaluate} from './engine.js'
import {interpretQuery,comparePrice,evalBooleanCondition} from './constraints.js'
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
 assert.equal(sso.status,'INSUFFICIENT_EVIDENCE')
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

test('Phase 1: numerical ranges, boolean AST, Kleene 3-valued logic, seats, refunds, and invalid queries (44 cases)',()=>{
 const rangeChecks=[
  ['under $15',14,true],['under $15',15,false],
  ['at most $15',15,true],['at most $15',16,false],
  ['above $10',11,true],['above $10',10,false],
  ['at least $10',10,true],['at least $10',9,false],
  ['between $10 and $30',10,true],['between $10 and $30',30,true],['between $10 and $30',9,false],['between $10 and $30',31,false],
  ['above $7 but below $15',7,false],['above $7 but below $15',8,true],['above $7 but below $15',14,true],['above $7 but below $15',15,false],
  ['exactly $20',20,true],['exactly $20',21,false],
  ['$20 ± 10%',18,true],['$20 ± 10%',22,true],['$20 ± 10%',17.5,false],['$20 ± 10%',22.5,false],
  ['$50 +/- $5',45,true],['$50 +/- $5',55,true],['$50 +/- $5',44,false],['$50 +/- $5',56,false]
 ]
 for(const [expr,price,expected] of rangeChecks){
  const c=interpretQuery('Find hosting '+expr)
  assert.equal(comparePrice(price,c.maxPrice,c.priceOperator,c.priceBounds),expected,`${expr} @ ${price}`)
 }

 // Boolean AST structured output & OR + NOT evaluation
 const boolQ=interpretQuery('Find hosting under $20 with either SSO or MFA, without an annual commitment')
 assert.deepEqual(boolQ.structured.price,{lt:20,currency:'USD'})
 assert.deepEqual(boolQ.structured.required,{anyOf:['sso','2fa']})
 assert.ok(boolQ.structured.excluded.includes('annual_commitment'))

 // Kleene 3-valued logic: missing evidence (null) must NOT coerce to false inside OR if true arm exists, nor false inside AND
 assert.equal(evalBooleanCondition({anyOf:['sso','2fa']},k=>k==='sso'?true:null),true)
 assert.equal(evalBooleanCondition({anyOf:['sso','2fa']},()=>null),null)
 assert.equal(evalBooleanCondition({allOf:['sso',{not:'annual'}]},k=>k==='sso'?null:false),null)
 assert.equal(evalBooleanCondition({allOf:['sso','2fa']},k=>k==='sso'?false:null),false)

 // Hosting document testing Boolean OR, per-seat, refund days, intro/renewal, setup fee, missing evidence
 const richHtml=`<main>
  <section><h2>AlphaHost</h2><p>Costs $15/month with monthly billing, 2FA included, 30-day refund, 99.95% uptime.</p></section>
  <section><h2>BetaPromo</h2><p>Introductory $8/month, then renews at $25/month with monthly billing, SSO, and 30-day refund.</p></section>
  <section><h2>GammaSeat</h2><p>Costs $5/seat/month (minimum 4 seats) with monthly billing, SSO, 30-day refund, and $49 setup fee.</p></section>
  <section><h2>DeltaPartial</h2><p>Costs $16/month with monthly billing and 30-day refund.</p></section>
 </main>`
 const rBool=evaluate({query:'Find hosting under $20 monthly with either SSO or MFA and 30-day refund without setup fee',budget:1024},{html:richHtml,url:'byoe:rich'})
 assert.equal(rBool.status,'MATCH')
 const mBool=Object.fromEntries(rBool.trace.matrix.map(x=>[x.name,x]))
 assert.equal(mBool['AlphaHost'].decision,'ELIGIBLE')
 assert.equal(mBool['BetaPromo'].decision,'OVER_BUDGET') // uses renewal $25 > $20!
 assert.equal(mBool['GammaSeat'].decision,'REJECTED') // setup fee + $20/4 seats
 assert.equal(mBool['DeltaPartial'].decision,'NEEDS_EVIDENCE') // missing SSO/2FA never treated as false rejection!

 // Northstar multi-plan range tests ("above $7 but below $15", "between $10 and $20")
 const nBetween=evaluate({query:'Which plans cost between $10 and $20 monthly?',budget:512})
 assert.equal(nBetween.status,'MATCH')
 assert.match(nBetween.reason,/Starter \$15/)
 assert.match(nBetween.reason,/Creator \$19/)
 assert.ok(!/Studio \$24/.test(nBetween.reason))

 const nStrictRange=evaluate({query:'Which plans cost above $7 but below $15 monthly?',budget:512})
 assert.equal(nStrictRange.status,'MATCH')
 assert.match(nStrictRange.reason,/Launch \$11/)
 assert.ok(!/Solo \$7/.test(nStrictRange.reason))
 assert.ok(!/Starter \$15/.test(nStrictRange.reason))

 // Contradictory queries -> INVALID_QUERY; Ambiguous -> AMBIGUOUS
 const inv1=evaluate({query:'Find hosting above $30 and under $20 monthly'})
 assert.equal(inv1.status,'INVALID_QUERY')
 const inv2=evaluate({query:'Find hosting with SSO and without SSO'})
 assert.equal(inv2.status,'INVALID_QUERY')
 const inv3=evaluate({query:'Find hosting that must be annual without annual commitment'})
 assert.equal(inv3.status,'INVALID_QUERY')
 const amb=evaluate({query:'Which is better?'})
 assert.equal(amb.status,'AMBIGUOUS')
})

import {matchTermInText} from './constraints.js'
test('distinguish denial, unrelated denials and silence',()=>{
 for(const phrase of ['SSO is unavailable','SSO is not supported','SSO disabled','SSO: No','SSO is excluded'])assert.equal(matchTermInText('sso',phrase),false,phrase)
 assert.equal(matchTermInText('sso','SSO included. MFA not included.'),true)
 assert.equal(matchTermInText('sso','Includes MFA.'),null)
})

import {parseOfferText,evaluateConditionalOffers} from './constraints.js'
test('seat capacity and minimum payable cost',()=>{
 const check=t=>evaluateConditionalOffers([{...parseOfferText('PineHost','Costs $8/month '+t),missing:[],evidence:[]}],interpretQuery('Find hosting under $10 monthly for 3 seats'))[0]
 assert.equal(check('with monthly billing.').decision,'NEEDS_EVIDENCE')
 assert.equal(check('per seat. Minimum purchase is 5 seats.').price,40)
 assert.equal(check('includes 5 users').decision,'ELIGIBLE')
 assert.equal(check('up to 2 seats').decision,'REJECTED')
})

test('explicit denial defeats an unknown sibling requirement',()=>{
 const c=parseOfferText('Host','Costs $8/month. MFA is unavailable.')
 const [row]=evaluateConditionalOffers([{...c,missing:[],evidence:[]}],interpretQuery('Find hosting with SSO and MFA'))
 assert.equal(row.decision,'REJECTED')
})

test('scoped exclusions do not erase base refund terms',()=>{
 assert.equal(parseOfferText('Standard','30-day refund. Hardware add-ons are non-refundable.').refundDays,30)
 assert.equal(parseOfferText('Basic','No refunds.').refundDays,0)
})

test('warranty requests require sufficient documented years',()=>{
 const rows=['1-year limited warranty','3-year coverage','warranty'].map(t=>({...parseOfferText('Plan','Costs $9/month. '+t),missing:[],evidence:[]}))
 assert.deepEqual(evaluateConditionalOffers(rows,interpretQuery('Find warranty under $20 with 3-year coverage')).map(r=>r.decision),['REJECTED','ELIGIBLE','NEEDS_EVIDENCE'])
})

test('feature availability and required add-on totals',()=>{
 const solve=tail=>evaluateConditionalOffers([{...parseOfferText('PineHost','Costs $12/month with monthly billing. '+tail),evidence:[],missing:[]}],interpretQuery('Find hosting under $20 monthly with SSO'))[0]
 assert.equal(solve('SSO coming soon.').decision,'REJECTED')
 assert.equal(solve('SSO only available on Enterprise.').decision,'NEEDS_EVIDENCE')
 assert.equal(solve('SSO costs an additional $15 per month.').price,27)
 assert.equal(solve('SSO costs an additional $15 per month.').decision,'OVER_BUDGET')
 assert.equal(solve('SSO is a paid add-on.').decision,'NEEDS_EVIDENCE')
 assert.equal(solve('Includes SSO.').decision,'ELIGIBLE')
})

test('renewal price and mandatory fixed terms govern eligibility',()=>{
 const solve=text=>evaluateConditionalOffers([{...parseOfferText('Plan',text),missing:[],evidence:[]}],interpretQuery('Find hosting under $20 monthly without annual commitment'))[0]
 assert.equal(solve('Costs $12/month. Requires a 12-month contract.').decision,'REJECTED')
 assert.equal(solve('Costs $12/month. Does not require a 12-month contract.').decision,'ELIGIBLE')
 assert.equal(solve('Costs $12/month. Renewal price is $45/month after 30 days.').price,45)
})
