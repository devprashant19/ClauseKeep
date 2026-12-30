import {evaluate,tokens,plans,areClaimsContradictory} from './engine.js'
import {parse,expand,rank} from './indexer.js'
import {markdownOrCsvToHtml} from './live.js'

function separatedCatalog(){
 const sections=plans.map(([name,a,m],i)=>
  '<section><h2>'+name+' plan</h2><p>'+name+' costs $'+a+' per month<a href="#term'+i+'">*</a></p>'+
  '<p>Includes shared dashboards, version history, usage reports, access controls and email support. Try '+name+' in your workspace. Limits apply to shared projects.</p></section>'
 ).join('')
 const notes=plans.map(([name,a,m],i)=>
  '<aside id="term'+i+'">* $'+a+' requires annual billing ($'+a*12+' upfront). Monthly billing costs $'+m+'.</aside>'
 ).join('')
 return '<main><h1>Northstar · Subscription pricing</h1>'+sections+'<section><h2>Billing footnotes</h2>'+notes+'</section></main>'
}

function fixedWindow(nodes,startId,budget,source){
 const idx=nodes.findIndex(n=>n.id===startId)
 if(idx<0)return []
 const picked=[]
 for(let i=idx;i<nodes.length;i++){
  const next=[...picked,nodes[i]]
  if(tokens({source,evidence:next})>budget)break
  picked.push(nodes[i])
 }
 return picked
}

function runHoldout(budget){
 const sepHtml=separatedCatalog()
 const tableHtml='<main><h1>Runtime Limits</h1><table><tr><th>Limit</th><th>Free</th><th>Paid</th></tr><tr><td>CPU per request</td><td>10 ms</td><td>30 seconds</td></tr></table></main>'
 const dlHtml='<main><h1>Definitions</h1><dl><dt>Retention window</dt><dd>Audit logs expire after 90 days.</dd></dl></main>'
 const brokenHtml='<main><h1>Plans</h1><p>Apex costs $20<a href="#missing-fn">*</a></p></main>'
 const altHtml='<main><h1>API Guide</h1><p>Legacy gateway integration overview with extensive architectural commentary repeated across environments to exceed small token budgets when selected first. '+
  'Legacy gateway details cover multi-region failover, custom TLS termination, header forwarding, retry backoff, and regional edge caching policies for legacy clusters.</p>'+
  '<p>Gateway timeout is 30 seconds.</p></main>'
 const ghHtml='<p>The rate limit for GITHUB_TOKEN is 1,000 requests per hour per repository. For requests to resources that belong to a GitHub Enterprise Cloud account, the limit is 15,000 requests per hour per repository.</p>'

 const checks=[
  {
   id:'separated-footnote-isolation',
   label:'Separated footnote + zero cross-plan leakage',
   run:()=>{
    const r=evaluate({query:'Starter monthly price',billing:'monthly',limit:10,budget},{html:sepHtml})
    const texts=r.packet?.evidence.map(n=>n.text)||[]
    const hasRequired=texts.some(t=>t.includes('Monthly billing costs $15'))
    const hasForbidden=texts.some(t=>/Studio|Scale|Launch|Creator|Agency|Solo|Team/.test(t))
    return {passed:r.status==='REVIEW'&&hasRequired&&!hasForbidden,actual:hasRequired&&!hasForbidden?'COMPLETE_ISOLATED':'LEAK_OR_INCOMPLETE'}
   }
  },
  {
   id:'table-td-row-inheritance',
   label:'Table <td> row-key & column header binding',
   run:()=>{
    const r=evaluate({query:'CPU per request',budget},{html:tableHtml,url:'https://example.org/limits'})
    const texts=r.packet?.evidence.map(n=>n.text)||[]
    const ok=texts.includes('CPU per request')&&texts.includes('10 ms')&&texts.includes('30 seconds')&&texts.includes('Free')&&texts.includes('Paid')
    return {passed:ok,actual:ok?'ROW_AND_HEADERS':'INCOMPLETE'}
   }
  },
  {
   id:'dl-dt-dd-binding',
   label:'Definition list <dt>/<dd> binding',
   run:()=>{
    const r=evaluate({query:'90 days expire',budget},{html:dlHtml,url:'https://example.org/defs'})
    const texts=r.packet?.evidence.map(n=>n.text)||[]
    const ok=texts.includes('Retention window')&&texts.includes('Audit logs expire after 90 days.')
    return {passed:ok,actual:ok?'TERM_INCLUDED':'MISSING_TERM'}
   }
  },
  {
   id:'unresolved-anchor-refusal',
   label:'Broken footnote reference refused',
   run:()=>{
    const r=evaluate({query:'Apex costs',budget},{html:brokenHtml,url:'https://example.org/broken'})
    return {passed:r.status==='INSUFFICIENT_EVIDENCE'&&r.packet===null,actual:r.status}
   }
  },
  {
   id:'cycle-safe-expansion',
   label:'Cyclic graph terminates without duplicate spans',
   run:()=>{
    const cyclic=[{id:'s1',kind:'passage',text:'A',refs:['s2']},{id:'s2',kind:'note',text:'B',refs:['s1']}]
    const {bundle,missing}=expand(cyclic,'s1')
    const ok=bundle.length===2&&missing.length===0
    return {passed:ok,actual:ok?'TERMINATED_2':'FAILED'}
   }
  },
  {
   id:'compatible-claims-not-conflict',
   label:'Annual vs monthly claims treated as compatible',
   run:()=>{
    const conflict=areClaimsContradictory('Starter annual billing costs $9','Starter monthly billing costs $15')
    return {passed:!conflict,actual:conflict?'FALSE_CONFLICT':'COMPATIBLE'}
   }
  },
  {
   id:'contradictory-claims-detected',
   label:'Same-period mismatched rates flagged as conflict',
   run:()=>{
    const conflict=areClaimsContradictory('Starter monthly billing costs $15','Starter monthly billing costs $19')
    return {passed:conflict,actual:conflict?'CONFLICT':'MISSED'}
   }
  },
  {
   id:'github-enterprise-scoped',
   label:'GitHub Enterprise Cloud rate resolved when scoped',
   run:()=>{
    const r=evaluate({query:'GITHUB_TOKEN rate limit',ownership:'enterprise',budget},{html:ghHtml,url:'https://docs.github.com/example'})
    return {passed:r.status==='SUPPORTED'&&r.rate===15000,actual:r.status+' ('+r.rate+')'}
   }
  },
  {
   id:'non-github-stays-review',
   label:'Non-GitHub URL never triggers GitHub rate rule',
   run:()=>{
    const r=evaluate({query:'GITHUB_TOKEN rate limit',ownership:'enterprise',budget},{html:ghHtml,url:'https://docs.gitlab.com/example'})
    return {passed:r.status==='REVIEW'&&r.rate===null,actual:r.status}
   }
  },
  {
   id:'alternative-candidate-fallback',
   label:'Alternative smaller complete candidate fits tight budget',
   run:()=>{
    const r=evaluate({query:'Gateway timeout 30 seconds',budget:64},{html:altHtml,url:'https://example.org/gw'})
    const ok=r.status==='REVIEW'&&r.packet!==null&&r.trace.baseline.includes('30 seconds')
    return {passed:ok,actual:r.status}
   }
  }
 ]

 const items=checks.map(c=>{
  const t=performance.now(),out=c.run()
  return {id:c.id,label:c.label,passed:out.passed,actual:out.actual,ms:+(performance.now()-t).toFixed(2)}
 })
 return {items,passed:items.filter(i=>i.passed).length,total:items.length}
}

function runDiverseSuite(budget){
 const hostingHtml=`<main><h1>Cloud Hosting Comparison</h1>
  <section><h2>Provider A</h2><p>Starts at $12/month with monthly billing, custom domains, and free SSL certificate.</p></section>
  <section><h2>Provider B</h2><p>Starts at $9/month (<a href="#pb-terms">See terms</a>). Includes custom domain and free SSL certificate.</p><aside id="pb-terms"><p>Billed annually only.</p><p>No month-to-month plan is available.</p></aside></section>
  <section><h2>Provider C</h2><p>Costs $18/month with monthly billing and free SSL certificate.</p></section>
  <section><h2>Provider D</h2><p>Costs $25/month with monthly billing, custom domains, and free SSL certificate.</p></section>
 </main>`
 const mdDoc=markdownOrCsvToHtml('# Cloud Notes\n\nEdge plan costs $8/month[^edge].\n\n[^edge]: Requires annual commitment ($96 upfront). Monthly costs $14.\n','markdown')
 const csvDoc=markdownOrCsvToHtml('Provider,Monthly,Custom Domain,SSL\nHostOne,$11,Yes,Free SSL\nHostTwo,$29,Yes,Free SSL','csv')
 const v6Html='<main><h1>Vite 6</h1><p>Vite 6 supports Node.js 18, 20, and 22+, similar to Vite 5. Node.js 21 support has been dropped.</p></main>'
 const v7Html='<main><h1>Vite 7</h1><p>Vite now requires Node.js 20.19+, 22.12+. We have dropped Node.js 18.</p></main>'
 const seeTermsHtml='<main><p>Acme Pro costs $19/month (<a href="#terms">See terms</a>).</p><aside id="terms"><p>Introductory rate for month 1 only.</p><p>Renews at $39/month.</p></aside></main>'

 const cases=[
  ['multi-plan-compare','Compare Starter and Studio monthly prices',{budget:Math.max(budget,512)},undefined,r=>r.status==='SUPPORTED'&&/Starter.*\$15/.test(r.reason)&&/Studio.*\$24/.test(r.reason)],
  ['under-10-monthly','Which plans cost under $10 monthly?',{},undefined,r=>r.status==='MATCH'&&/Solo \$7/.test(r.reason)&&!/Starter/.test(r.reason)],
  ['feature-sso-absent','Does Starter include SSO?',{},undefined,r=>r.status==='UNSUPPORTED'&&/SSO/i.test(r.reason)],
  ['annual-in-query','Can I buy Starter for $10 per month paid annually?',{},undefined,r=>r.status==='MATCH'&&r.price===9],
  ['vite6-node18-ok','Does Vite 6 support Node.js 18?',{},{html:v6Html,url:'https://v6.vite.dev/blog/announcing-vite6'},r=>r.status==='SUPPORTED'],
  ['vite7-node18-bad','Does Vite 7 support Node.js 18?',{},{html:v7Html,url:'https://vite.dev/blog/announcing-vite7'},r=>r.status==='UNSUPPORTED'],
  ['multi-para-aside','Acme Pro monthly price',{},{html:seeTermsHtml,url:'https://example.org/acme'},r=>r.packet?.evidence.some(n=>n.text.includes('Renews at $39'))],
  ['see-terms-link','Acme Pro',{},{html:seeTermsHtml,url:'https://example.org/acme'},r=>r.packet?.evidence.some(n=>n.text.includes('Introductory rate'))],
  ['universal-hosting','Find a hosting provider under $20 monthly that supports custom domains, has a free SSL certificate and doesn\'t require annual billing',{budget:1024},{html:hostingHtml,url:'https://example.org/hosting'},r=>r.status==='MATCH'&&r.trace.matrix?.find(m=>m.name==='Provider A')?.decision==='ELIGIBLE'&&r.trace.matrix?.find(m=>m.name==='Provider B')?.decision==='REJECTED'],
  ['markdown-footnote','Edge monthly cost',{},{html:mdDoc,url:'byoe:markdown'},r=>r.packet?.evidence.some(n=>n.text.includes('Monthly costs $14'))],
  ['csv-table-parse','HostOne',{},{html:csvDoc,url:'byoe:csv'},r=>r.packet?.evidence.some(n=>n.text.includes('$11'))],
  ['xray-node-removal','Starter monthly',{excludedNodeIds:['s5']},undefined,r=>r.status==='INSUFFICIENT_EVIDENCE'&&r.trace.missing.some(m=>m.includes('removed'))]
 ]

 const items=cases.map(([id,query,opts,doc,check])=>{
  const t=performance.now()
  const r=evaluate({query,budget,...opts},doc)
  const passed=Boolean(check(r))
  return {id,query,status:r.status,passed,tokens:r.minimum,ms:+(performance.now()-t).toFixed(2)}
 })
 return {items,passed:items.filter(i=>i.passed).length,total:items.length}
}

function runBaselineComparison(budget){
 const html=separatedCatalog(),source='fixture:Northstar/separated'
 const nodes=parse(html)
 const rows=plans.map(([name,a,m],i)=>{
  const anchor='term'+i
  const top=nodes.find(n=>n.text.startsWith(name+' costs'))
  const ck=expand(nodes,top.id)
  const ckTokens=tokens({source,evidence:ck.bundle})
  const ckComplete=ckTokens<=budget&&ck.bundle.some(n=>n.anchor===anchor)
  const fw=fixedWindow(nodes,top.id,budget,source)
  const fwHasNote=fw.some(n=>n.anchor===anchor)
  const fwLeaked=fw.some(n=>plans.some(([other])=>other!==name&&n.text.startsWith(other+' ')))
  return {plan:name,ckTokens,ckComplete,fwNodes:fw.length,fwHasNote,fwLeaked}
 })
 return {
  budget,
  cases:rows.length,
  clauseKeepComplete:rows.filter(r=>r.ckComplete).length,
  fixedWindowComplete:rows.filter(r=>r.fwHasNote).length,
  fixedWindowCrossPlanLeaks:rows.filter(r=>r.fwLeaked).length,
  rows
 }
}

export function runBattleArena({query='Starter monthly price',budget=256,limit=10,billing='monthly',doc}={}){
 const t0=performance.now()
 const ck=evaluate({query,budget,limit,billing},doc)
 const ckMs=+(performance.now()-t0).toFixed(2)
 const source=ck.source
 const rawHtml=doc?.html||null
 const parsed=rawHtml?parse(rawHtml):parse(
  '<main><h1>Northstar · Subscription pricing</h1>'+plans.map(([name,a,m],i)=>
   '<section><h2>'+name+' plan</h2><p>'+name+' costs $'+a+' per month<a href="#term'+i+'">*</a></p>'+
   '<p>Includes shared dashboards, version history, usage reports, access controls and email support. Try '+name+' in your workspace. Limits apply to shared projects.</p></section>').join('')+
  '<section><h2>Billing footnotes</h2>'+plans.map(([name,a,m],i)=>
   '<aside id="term'+i+'">* $'+a+' requires annual billing ($'+a*12+' upfront). Monthly billing costs $'+m+'.</aside>').join('')+'</section></main>'
 )
 const tBm=performance.now()
 const top=rank(parsed,query)[0]
 const bmTokens=top?tokens(top.text):0
 const bmMs=+(performance.now()-tBm).toFixed(2)

 const tFw=performance.now()
 const fw=top?fixedWindow(parsed,top.id,budget,source):[]
 const fwTokens=tokens({source,evidence:fw})
 const fwMs=+(performance.now()-tFw).toFixed(2)

 const fullTokens=ck.trace.fullTokens
 const requiredCount=ck.trace.evidence.length
 const bmHasNote=top?/requires annual|Monthly billing/i.test(top.text):false
 const fwHasNote=fw.some(n=>/requires annual|Monthly billing/i.test(n.text))

 return {
  query,budget,source,
  strategies:[
   {name:'Standard BM25 (Top-1)',tokens:bmTokens,spansRecovered:top?1:0,requiredSpans:requiredCount,qualificationPreserved:bmHasNote,decision:ck.trace.simulator?.standard?.decision||'Proceed',ms:bmMs,estCostPer1kUsd:+(bmTokens*0.0000025*1000).toFixed(4)},
   {name:'Fixed-Window Chunk',tokens:fwTokens,spansRecovered:fw.length,requiredSpans:requiredCount,qualificationPreserved:fwHasNote,decision:fwHasNote?ck.status:'Incomplete context',ms:fwMs,estCostPer1kUsd:+(fwTokens*0.0000025*1000).toFixed(4)},
   {name:'Full-Page Context',tokens:fullTokens,spansRecovered:parsed.length,requiredSpans:requiredCount,qualificationPreserved:true,decision:fullTokens<=budget?ck.status:'Exceeds budget',ms:bmMs,estCostPer1kUsd:+(fullTokens*0.0000025*1000).toFixed(4)},
   {name:'ClauseKeep Dependency Bundle',tokens:ck.minimum,spansRecovered:ck.trace.evidence.length,requiredSpans:requiredCount,qualificationPreserved:!ck.trace.missing.length,decision:ck.status,ms:ckMs,estCostPer1kUsd:+(ck.minimum*0.0000025*1000).toFixed(4)}
  ]
 }
}

export function benchmark(budget=256){
 const cases=[]
 for(const [name,a,m] of plans){
  for(const billing of ['monthly','annual','unknown']){
   cases.push([{query:name+' subscription cost',billing,limit:a},billing==='unknown'?'NEEDS_CONTEXT':billing==='annual'?'MATCH':'EXCEEDS_LIMIT',billing==='annual'?a:billing==='monthly'?m:null])
  }
 }
 for(const name of ['Starter','Team'])cases.push([{query:name,change:'revised',limit:50},'MATCH',name==='Starter'?9:29])
 for(const name of ['Studio','Launch','Scale','Solo'])cases.push([{query:name,change:'missing'},'INSUFFICIENT_EVIDENCE',null])

 const rows=cases.map(([input,expected,price])=>{
  const t=performance.now(),r=evaluate({...input,budget})
  const refusal=expected==='INSUFFICIENT_EVIDENCE'
  const complete=!!r.packet?.evidence.some(n=>n.kind==='note')&&r.packet.evidence.some(n=>n.text===input.query.split(' ')[0]+' plan')
  const base=r.trace.baseline
  return {
   query:input.query,
   scenario:input.change||input.billing,
   expected,
   actual:r.status,
   correct:r.status===expected&&r.price===price&&(refusal||complete),
   baseline:base,
   baselineTokens:tokens(base),
   required:r.minimum,
   returned:r.packet?r.minimum:null,
   full:r.trace.fullTokens,
   ms:+(performance.now()-t).toFixed(2)
  }
 })

 const completeCorrect=rows.slice(0,26).filter(r=>r.correct).length
 const refusalCorrect=rows.slice(26).filter(r=>r.correct).length
 const compressed=rows.filter(r=>r.returned!==null)
 const avgPacketTokens=compressed.length?Math.round(compressed.reduce((s,r)=>s+r.returned,0)/compressed.length):null
 const avgFullTokens=Math.round(rows.reduce((s,r)=>s+r.full,0)/rows.length)
 const avgFullCompressed=compressed.length?Math.round(compressed.reduce((s,r)=>s+r.full,0)/compressed.length):null
 const tokenSavingsPct=compressed.length&&avgFullCompressed?Math.round((1-avgPacketTokens/avgFullCompressed)*100):null
 const times=[...rows.map(r=>r.ms)].sort((a,b)=>a-b)
 const p50Ms=times[Math.floor(times.length*0.5)]||0
 const p95Ms=times[Math.min(times.length-1,Math.floor(times.length*0.95))]||0

 return {
  budget,
  rows,
  correct:rows.filter(r=>r.correct).length,
  summary:{
   total:rows.length,
   completeCorrect,
   completeTotal:26,
   refusalCorrect,
   refusalTotal:4,
   compressedCases:compressed.length,
   avgPacketTokens,
   avgFullTokens,
   tokenSavingsPct,
   p50Ms,
   p95Ms
  },
  holdout:runHoldout(budget),
  diverseSuite:runDiverseSuite(budget),
  baselineComparison:runBaselineComparison(budget)
 }
}
