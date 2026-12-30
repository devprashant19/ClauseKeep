import {evaluate,tokens,plans,areClaimsContradictory} from './engine.js'
import {parse,expand} from './indexer.js'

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
    const r=evaluate({query:'Starter monthly price',billing:'monthly',limit:10,budget}, {html:sepHtml})
    const texts=r.packet?.evidence.map(n=>n.text)||[]
    const hasRequired=texts.some(t=>t.includes('Monthly billing costs $15'))
    const hasForbidden=texts.some(t=>/Studio|Scale|Launch|Creator|Agency|Solo|Team/.test(t))
    return {passed:r.status==='REVIEW'&&hasRequired&&!hasForbidden||false,actual:hasRequired&&!hasForbidden?'COMPLETE_ISOLATED':'LEAK_OR_INCOMPLETE'}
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
   returned:r.packet?tokens(r.packet):null,
   full:r.trace.fullTokens,
   ms:+(performance.now()-t).toFixed(2)
  }
 })

 const completeCorrect=rows.slice(0,26).filter(r=>r.correct).length
 const refusalCorrect=rows.slice(26).filter(r=>r.correct).length
 const completed=rows.filter(r=>r.correct&&r.returned!==null)
 const packetTotal=completed.reduce((total,r)=>total+r.returned,0)
 const fullTotal=completed.reduce((total,r)=>total+r.full,0)
 const avgPacketTokens=completed.length?Math.round(packetTotal/completed.length):null
 const avgFullTokens=completed.length?Math.round(fullTotal/completed.length):null
 const tokenSavingsPct=fullTotal?Math.round((1-packetTotal/fullTotal)*100):null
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
   compressedCases:completed.length,
   avgPacketTokens,
   avgFullTokens,
   tokenSavingsPct,
   p50Ms,
   p95Ms
  },
  holdout:runHoldout(budget),
  baselineComparison:runBaselineComparison(budget)
 }
}
