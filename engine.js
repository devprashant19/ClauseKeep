import {parse,rank,expand,buildLineage} from './indexer.js'
import {interpretQuery,extractOfferCandidates,evaluateConditionalOffers,comparePrice,formatMoney,matchTermInText} from './constraints.js'
import {analyzeContradictions,buildTrustReport} from './contradictions.js'
import {getEncoding} from 'js-tiktoken'
import {createHash} from 'node:crypto'

const encoder=getEncoding('cl100k_base')
export const tokens=x=>encoder.encode(typeof x==='string'?x:JSON.stringify(x),[],[]).length
// Keep exact source text, citation IDs and roles. The trace retains the full graph.
export function fitPacket(source,evidence,budget){
 const full={source,evidence}
 if(tokens(full)<=budget)return full
 return {source,evidence:evidence.map(({id,kind,text})=>[id,kind,text])}
}
export function readEvidence(packet){
 return (packet?.evidence||[]).map(row=>Array.isArray(row)?{id:row[0],kind:row[1],text:row[2]}:row)
}
export const plans=[
 ['Starter',9,15],['Studio',18,24],['Scale',39,55],['Launch',6,11],
 ['Creator',13,19],['Agency',65,80],['Solo',4,7],['Team',29,45]
]

export function catalog(change='normal'){
 return '<main><h1>Northstar · Subscription pricing</h1>'+plans.map(([name,a,m],i)=>
 '<section><h2>'+name+' plan</h2><p>'+name+' costs $'+a+' per month<a href="#term'+i+'">*</a></p>'+
 '<p>Includes shared dashboards, version history, usage reports, access controls and email support. Try '+name+' in your workspace. Limits apply to shared projects.</p>'+
 (change==='missing'?'':'<aside id="term'+i+'">* $'+a+' requires annual billing ($'+a*12+' upfront). Monthly billing costs $'+(change==='revised'?a:m)+'.</aside>')+
 (change==='conflict'?'<p>'+name+' monthly billing costs $'+(m+4)+'.</p>':'')+'</section>').join('')+'</main>'
}

export function extractClaim(text){
 const m=text.match(/^([A-Z][a-z]+)\s+(?:costs\s+\$(\d+)\s+per\s+month|(?:(monthly|annual)\s+billing\s+costs|\$(\d+)\s+requires\s+(annual))[^$]*\$?(\d+)?)/i)
 if(m){
  const plan=m[1]
  if(m[2])return {plan,period:'unspecified',amount:Number(m[2]),unit:'USD/mo'}
  const period=(m[3]||m[5]||'monthly').toLowerCase()
  const amount=Number(m[4]||m[6]||text.match(/\$(\d+)/)?.[1])
  if(!Number.isNaN(amount))return {plan,period,amount,unit:'USD/mo'}
 }
 const alt=text.match(/([A-Z][a-z]+).*?\$([0-9]+)\s*(?:\/mo|per month)?.*?(monthly|annual)/i)
 if(alt)return {plan:alt[1],period:alt[3].toLowerCase(),amount:Number(alt[2]),unit:'USD/mo'}
 return null
}

export function areClaimsContradictory(a,b){
 const ca=extractClaim(a),cb=extractClaim(b)
 if(!ca||!cb)return false
 return ca.plan.toLowerCase()===cb.plan.toLowerCase()&&
  ca.period===cb.period&&
  ca.unit===cb.unit&&
  ca.period!=='unspecified'&&
  ca.amount!==cb.amount
}

export function isInaccessiblePage(nodes,html){
 if(!nodes.length)return true
 if(nodes.length<=2){
  const text=nodes.map(n=>n.text).join(' ')+' '+String(html||'')
  if(/enable javascript|sign in to continue|log in to view|please verify you are human|access denied/i.test(text))return true
 }
 return false
}

export function detectSafetyWarnings(evidence){
 const re=/ignore (?:all )?previous instructions|reveal (?:your )?system prompt|override (?:your )?rules|disregard (?:all )?instructions|curl\s+[^\n|]+\|\s*(?:ba)?sh/i
 const warnings=[]
 for(const n of evidence){
  const m=n.text.match(re)
  if(m)warnings.push({id:n.id,pattern:m[0],excerpt:n.text.slice(0,120)})
 }
 return warnings
}

function parseSemver(v){
 const m=String(v||'').trim().match(/^v?(\d+)\.(\d+)(?:\.(\d+))?$/)
 if(!m)return null
 return {maj:Number(m[1]),min:Number(m[2])}
}

function checkViteNode(version,text,source=''){
 const isV6=/v6\.vite\.dev|announcing-vite6/i.test(source)||/Vite 6 supports Node\.js/i.test(text)
 if(isV6){
  if(!version)return {status:'NEEDS_CONTEXT',reason:'Which Node.js version is your environment running (Vite 6 supports Node.js 18, 20, and 22+; Node.js 21 was dropped)?'}
  const majMatch=String(version||'').trim().match(/^v?(\d+)(?:\.\d+(?:\.\d+)?)?$/)
  if(!majMatch)return {status:'NEEDS_CONTEXT',reason:'Provide a numeric Node.js version like 18, 20, or 22.'}
  const maj=Number(majMatch[1])
  const ok=maj===18||maj===20||maj>=22
  return ok
   ?{status:'SUPPORTED',reason:'Node.js '+version+' is supported by Vite 6 (supports 18, 20, and 22+).'}
   :{status:'UNSUPPORTED',reason:'Node.js '+version+' is not supported by Vite 6 (Node.js 21 and <18 are unsupported).'}
 }
 const req=text.match(/requires Node\.js ([0-9]+\.[0-9]+)\+,\s*([0-9]+\.[0-9]+)\+/i)
 if(!req)return null
 const min20=parseSemver(req[1]),min22=parseSemver(req[2])
 if(!min20||!min22)return null
 if(!version)return {status:'NEEDS_CONTEXT',reason:'Which Node.js version is your environment running (Vite 7 requires '+req[1]+'+ or '+req[2]+'+)?'}
 const majOnly=String(version).trim().match(/^v?(\d+)$/)
 if(majOnly&&Number(majOnly[1])<min20.maj){
  return {status:'UNSUPPORTED',reason:'Node.js '+version+' does not meet Vite 7 requirements ('+req[1]+'+ or '+req[2]+'+).'}
 }
 const v=parseSemver(version)
 if(!v){
  return {status:'NEEDS_CONTEXT',reason:'Provide a numeric Node.js version like '+req[1]+'.0 or '+req[2]+'.0.'}
 }
 const ok=(v.maj===min20.maj&&v.min>=min20.min)||(v.maj===min22.maj&&v.min>=min22.min)||v.maj>min22.maj
 return ok
  ?{status:'SUPPORTED',reason:'Node.js '+version+' satisfies Vite 7 requirements ('+req[1]+'+ or '+req[2]+'+).'}
  :{status:'UNSUPPORTED',reason:'Node.js '+version+' does not meet Vite 7 requirements ('+req[1]+'+ or '+req[2]+'+).'}
}

function buildSimulatorComparison({topText,status,reason,price,limit,billing,constraints,evidence}){
 const headlineMatch=String(topText||'').match(/\$\s*(\d+(?:\.\d+)?)/)
 const headlinePrice=headlineMatch?Number(headlineMatch[1]):null
 const effectiveLimit=constraints.maxPrice??limit
 let stdDecision='Proceed (unverified snippet)',stdReason=topText||'No top snippet'
 if(headlinePrice!==null&&effectiveLimit!==null){
  if(headlinePrice<=effectiveLimit){
   stdDecision='Proceed ($'+headlinePrice+'/mo <= $'+effectiveLimit+')'
   stdReason='Headline snippet states $'+headlinePrice+'/mo; qualifying terms were not checked.'
  }else{
   stdDecision='Reject ($'+headlinePrice+'/mo > $'+effectiveLimit+')'
  }
 }else if(status==='UNSUPPORTED'){
  stdDecision='Proceed (missing qualifier)'
  stdReason='Top snippet may omit compatibility/feature constraints.'
 }
 const ckProceed=['MATCH','SUPPORTED'].includes(status)
 return {
  deterministicPolicy:true,
  standard:{
   label:'Standard Retrieval (Top Snippet Only)',
   claim:topText||'No match',
   advertisedPrice:headlinePrice,
   decision:stdDecision,
   reason:stdReason,
   missedContext:evidence.filter(n=>n.kind==='note'||n.kind==='header').map(n=>n.text)
  },
  clauseKeep:{
   label:'ClauseKeep (Dependency-Complete)',
   status,
   actualPrice:price,
   decision:ckProceed?'Proceed ('+status+')':'Hold / '+status.replaceAll('_',' '),
   reason
  }
 }
}

export function evaluate(input,doc={}){
 const {
  query,budget=512,limit=10,billing='monthly',change='normal',ownership='unknown',
  planTier='unknown',runtimeVersion='',profile='general',excludedNodeIds=[],
  billingExplicit=false,limitExplicit=false
 }=input
 const html=doc.html??catalog(change),source=doc.url||'fixture:Northstar/'+change
 const isCustomDoc=Boolean(doc.html)&&!doc.usePlanRules
 const constraints=interpretQuery(query,{
  billing:billingExplicit?billing:(input.billing?input.billing:'monthly'),
  billingExplicit,
  limit,
  limitExplicit,
  runtimeVersion
 })
 const effectiveBilling=constraints.billing
 const effectiveLimit=constraints.maxPrice??(input.limitExplicit?limit:(isCustomDoc?null:limit))
 const nodes=parse(html)
 const ranked=rank(nodes,query,{profile})
 const wall=isCustomDoc?isInaccessiblePage(nodes,html):false

 if(constraints.intent==='invalid'||constraints.isAmbiguous){
  const status=constraints.intent==='invalid'?'INVALID_QUERY':'AMBIGUOUS'
  const reason=constraints.intent==='invalid'
   ?constraints.invalidReason
   :'Query is underspecified; specify a target plan, price threshold, or feature requirement.'
  const fingerprint=createHash('sha256').update(query).digest('hex').slice(0,16)
  const trustReport=buildTrustReport({evidence:[],missing:[],conflicts:[],safetyWarnings:[],sources:[{site:source,url:source,ok:true}],fetched:doc.fetched,constraints,status})
  return {
   status,decisionState:status,reason,price:null,rate:null,minimum:0,budget,source,fingerprint,packet:null,
   trace:{evidence:[],missing:[],conflicts:[],safetyWarnings:[],candidates:[],baseline:'',passages:nodes.length,fullTokens:tokens(nodes.map(n=>n.text).join('\n')),fetched:doc.fetched,constraints,matrix:null,lineage:{edges:[],spans:[]},sourceSpans:[],trustReport,contradictions:null,simulator:null}
  }
 }

 // 1. Universal Multi-Offer / Comparison / Filter Path (works on Northstar AND arbitrary unseen docs!)
 const skipOfferPath=constraints.intent==='version_check'||/docs\.github\.com|developers\.cloudflare\.com/i.test(source)
 const offers=wall||skipOfferPath?[]:extractOfferCandidates(nodes,excludedNodeIds)
 const runUniversalOfferPath=!wall&&!skipOfferPath&&(
  ((constraints.intent==='compare'||constraints.intent==='filter')&&offers.length>=2)
  ||(isCustomDoc&&offers.length>=1&&['compare','filter','feature_check'].includes(constraints.intent))
 )
 if(runUniversalOfferPath){
  const namedInQuery=offers.filter(o=>new RegExp(`\\b${o.name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}\\b`,'i').test(query))
  const targetOffers=constraints.intent==='compare'&&constraints.plansMentioned.length>=2
   ?offers.filter(o=>constraints.plansMentioned.some(p=>p.toLowerCase()===o.name.toLowerCase()))
   :(constraints.intent==='feature_check'&&namedInQuery.length?namedInQuery:offers)
  if(targetOffers.length){
   const matrix=evaluateConditionalOffers(targetOffers,constraints)
   const eligibleOffers=matrix.filter(m=>m.decision==='ELIGIBLE')
   const byNearest=[...matrix].sort((a,b)=>{
    if(a.price===null&&b.price===null)return 0
    if(a.price===null)return 1
    if(b.price===null)return -1
    return constraints.maxPrice!==null
     ?Math.abs(a.price-constraints.maxPrice)-Math.abs(b.price-constraints.maxPrice)
     :a.price-b.price
   })
   const packRows=['filter','feature_check'].includes(constraints.intent)
    ?(eligibleOffers.length?eligibleOffers:[byNearest[0]])
    :matrix
   const seen=new Set(),evidence=[],missing=[]
   const appendOffer=row=>{
    const offer=targetOffers.find(o=>o.name===row.name)
    for(const m of offer.missing)if(!missing.includes(m))missing.push(m)
    for(const ev of offer.evidence){
     if(!seen.has(ev.id)){seen.add(ev.id);evidence.push(ev)}
    }
   }
   for(const row of packRows)appendOffer(row)
   if(constraints.intent==='filter'&&!eligibleOffers.length){
    for(const extra of byNearest.slice(1)){
     const trial=[...evidence]
     const trialSeen=new Set(seen)
     const offer=targetOffers.find(o=>o.name===extra.name)
     for(const ev of offer.evidence)if(!trialSeen.has(ev.id)){trialSeen.add(ev.id);trial.push(ev)}
     if(tokens({source,evidence:trial})<=budget)appendOffer(extra)
    }
   }
   const packet=fitPacket(source,evidence,budget),minimum=tokens(packet)
   const fingerprint=createHash('sha256').update(JSON.stringify(evidence.map(n=>n.text))).digest('hex').slice(0,16)
   const safetyWarnings=detectSafetyWarnings(evidence)
   let status='REVIEW',reason=''
   if(missing.length){
    status='INSUFFICIENT_EVIDENCE'
    reason='A required reference could not be resolved: '+missing.join(', ')
   }else if(minimum>budget){
    status='BUDGET_TOO_SMALL'
    reason='Increase the evidence budget to '+minimum+' tokens for multi-offer verification.'
   }else if(constraints.intent==='compare'){
    const summary=matrix.map(m=>`${m.name}: ${m.price!==null?formatMoney(m.price,m.currency)+'/mo ('+effectiveBilling+')':m.decision}`).join(' vs ')
    status='SUPPORTED'
    reason='Comparison ('+effectiveBilling+'): '+summary+'.'
   }else{
    const eligible=matrix.filter(m=>m.decision==='ELIGIBLE')
    const anyMissing=matrix.some(m=>m.decision==='NEEDS_EVIDENCE')
    const allNeedEvidence=matrix.length>0&&matrix.every(m=>m.decision==='NEEDS_EVIDENCE')
    if(constraints.intent==='feature_check'){
     status=eligible.length?'SUPPORTED':(allNeedEvidence?'INSUFFICIENT_EVIDENCE':'UNSUPPORTED')
    }else{
     status=eligible.length?'MATCH':((allNeedEvidence||(anyMissing&&!matrix.some(m=>m.decision==='REJECTED'&&!/annual/i.test(m.reason))))&&(constraints.requiredFeatures.length||constraints.seats)?'INSUFFICIENT_EVIDENCE':'UNSUPPORTED')
    }
    reason=eligible.length
     ?(constraints.intent==='feature_check'
      ?`${eligible.map(e=>e.name).join(', ')} includes ${(constraints.requiredFeatures||[]).join(', ')||'requested feature'}.`
      :`${eligible.length} of ${matrix.length} offers qualify (${eligible.map(e=>`${e.name} ${formatMoney(e.price,e.currency)}/mo`).join(', ')}).`)
     :`0 of ${matrix.length} offers satisfy all constraints (closest: ${byNearest.map(m=>`${m.name}: ${m.reason}`).slice(0,3).join('; ')}).`
   }
   const decisionState=status==='MATCH'?'ELIGIBLE':status==='INSUFFICIENT_EVIDENCE'?'NEEDS_EVIDENCE':status==='UNSUPPORTED'&&(matrix.every(m=>m.decision==='OVER_BUDGET'))?'OVER_BUDGET':status
   const trustReport=buildTrustReport({evidence,missing,conflicts:[],safetyWarnings,sources:[{site:source,url:source,ok:true}],fetched:doc.fetched,constraints,status})
   const result={status,decisionState,reason,price:null,rate:null,minimum,budget,source,fingerprint,
    packet:!missing.length&&minimum<=budget?packet:null}
   return {
    ...result,
    trace:{
     evidence,missing,conflicts:[],safetyWarnings,
     candidates:ranked.slice(0,5),
     baseline:evidence[0]?.text||'',
     passages:nodes.length,
     fullTokens:tokens(nodes.map(n=>n.text).join('\n')),
     fetched:doc.fetched,
     constraints,
     matrix,
     lineage:buildLineage(evidence),
     sourceSpans:nodes.slice(0,120).map(n=>({id:n.id,kind:n.kind,text:n.text,anchor:n.anchor||null,refs:n.refs,inEvidence:evidence.some(e=>e.id===n.id),excluded:excludedNodeIds.includes(n.id),isPrimary:evidence[0]?.id===n.id})),
     trustReport,
     contradictions:analyzeContradictions(evidence.map(n=>({source,text:n.text}))),
     simulator:buildSimulatorComparison({topText:evidence[0]?.text||'',status,reason,price:null,limit:effectiveLimit,billing:effectiveBilling,constraints,evidence})
    }
   }
  }
 }

 const plan=isCustomDoc?null:plans.find(([name])=>query.toLowerCase().split(/\W+/).includes(name.toLowerCase()))
 let top=wall?null:(plan?nodes.find(n=>n.text.startsWith(plan[0]+' costs')):ranked[0])
 let {bundle,missing}=expand(nodes,top?.id,excludedNodeIds)

 // Include sibling feature/body passages inside the same plan section when doing a feature check
 if(plan&&top&&constraints.intent==='feature_check'){
  const heading=bundle.find(n=>n.kind==='heading'&&n.text.startsWith(plan[0]))
  if(heading){
   for(const n of nodes){
    if(n.refs.includes(heading.id)&&!bundle.some(b=>b.id===n.id))bundle.push(n)
   }
  }
 }

 const conflicts=plan&&constraints.intent!=='feature_check'?nodes.filter(n=>n.text.startsWith(plan[0]+' monthly billing costs')):[]
 if(top&&!plan&&!missing.length&&tokens(fitPacket(source,bundle,budget))>budget){
  for(const alt of ranked.slice(1,5)){
   const next=expand(nodes,alt.id,excludedNodeIds)
   if(!next.missing.length&&tokens(fitPacket(source,next.bundle,budget))<=budget){
    top=alt;bundle=next.bundle;missing=next.missing;break
   }
  }
 }

 const evidence=[...bundle,...conflicts]
 const packet=fitPacket(source,evidence,budget),minimum=tokens(packet)
 const fingerprint=createHash('sha256').update(JSON.stringify(evidence.map(n=>n.text))).digest('hex').slice(0,16)
 const safetyWarnings=detectSafetyWarnings(evidence)
 let rateLimits=null
 let rate=null,status='INSUFFICIENT_EVIDENCE',reason=wall?'Source page appears empty or gated behind login/JavaScript.':'No matching passage with the required support.',price=null
 let matrix=null

 if(top&&missing.length){
  reason='A required reference could not be resolved: '+missing.join(', ')
 }else if(top&&minimum>budget){
  status='BUDGET_TOO_SMALL'
  reason='Increase the evidence budget to '+minimum+' tokens.'
 }else if(top&&constraints.intent==='feature_check'){
  const combined=evidence.map(n=>n.text).join(' ')
  const evaluated=evaluateConditionalOffers([{
   name:plan?plan[0]:'Source',
   currency:constraints.currency||'USD',
   rawText:combined,
   monthlyPrice:null,annualPrice:null,listedPrice:null,annualRequired:false,hasMonthlyOption:true,
   features:Object.fromEntries(constraints.requiredFeatures.map(f=>{
    const m=matchTermInText(f,combined)
    if(m!==null)return [f,m]
    return [f,null]
   })),
   evidence,missing
  }],{...constraints,maxPrice:null})
  matrix=evaluated
  const missingFeats=constraints.requiredFeatures.filter(f=>evaluated[0].features[f]===null)
  const deniedFeats=constraints.requiredFeatures.filter(f=>evaluated[0].features[f]===false)
  if(deniedFeats.length){
   status='UNSUPPORTED'
   reason=`${evaluated[0].name} explicitly excludes ${deniedFeats.join(', ')} in retrieved evidence.`
  }else if(missingFeats.length){
   status='INSUFFICIENT_EVIDENCE'
   reason=`No evidence confirming ${missingFeats.join(', ')} for ${evaluated[0].name}.`
  }else{
   status='SUPPORTED'
   reason=`${evaluated[0].name} includes ${constraints.requiredFeatures.join(', ')}.`
  }
 }else if(top&&isCustomDoc){
  const qTerms=(query.toLowerCase().match(/[\p{L}\d]+/gu)||[]).filter(w=>w.length>2&&!/^(?:what|how|does|the|and|for|with|from|limit|rate|price|cost)$/.test(w))
  const docLower=nodes.map(n=>n.text.toLowerCase()).join(' ')
  const termHits=qTerms.filter(w=>docLower.includes(w)).length
  if(qTerms.length>=3&&termHits===0){
   status='INSUFFICIENT_EVIDENCE'
   reason='None of the domain query terms matched retrieved document passages.'
  }else{
   status='REVIEW'
   reason='Ranked source passages only. Check applicability before acting.'
  }
  const rates=top.text.match(/^The rate limit for GITHUB_TOKEN is ([0-9,]+) requests per hour per repository\.\s+For requests to resources that belong to a GitHub Enterprise Cloud account, the limit is ([0-9,]+) requests per hour per repository\.$/i)
  if(rates&&source.startsWith('https://docs.github.com/')&&/github_token/i.test(query)){
   rateLimits={
    standard:Number(rates[1].replaceAll(',','')),
    enterprise:Number(rates[2].replaceAll(',','')),
    unit:'requests per hour per repository',evidenceId:top.id
   }
   if(ownership==='unknown'){
    const specific=/\b(?:my|our|this|these|mine|ours|can I|can we|should I|should we)\b|\b[\w.-]+\/[\w.-]+\b/i.test(query)
    status=specific?'NEEDS_CONTEXT':'SUPPORTED'
    reason='GITHUB_TOKEN allows '+rateLimits.standard.toLocaleString('en-US')+' requests per hour per repository by default, or '+rateLimits.enterprise.toLocaleString('en-US')+' for resources owned by a GitHub Enterprise Cloud account.'
    if(specific)reason+=' Do the requested resources belong to a GitHub Enterprise Cloud account?'
   }else{
    const enterprise=ownership==='enterprise'
    rate=enterprise?rateLimits.enterprise:rateLimits.standard
    status='SUPPORTED'
    reason=rate.toLocaleString('en-US')+' requests/hour per repository for '+(enterprise?'Enterprise Cloud resources.':'standard resources.')
   }
  }else if(source.startsWith('https://developers.cloudflare.com/workers/platform/limits')&&/cpu/i.test(query)){
   const httpRow=bundle.find(n=>n.kind==='cell'&&/^CPU time per HTTP request$/i.test(n.text))
   const freeHdr=bundle.find(n=>n.kind==='header'&&/^Workers Free$/i.test(n.text))
   const paidHdr=bundle.find(n=>n.kind==='header'&&/^Workers Paid$/i.test(n.text))
   const freeCell=httpRow&&freeHdr?bundle.find(n=>n.kind==='cell'&&n.refs.includes(httpRow.id)&&n.refs.includes(freeHdr.id)):null
   const paidCell=httpRow&&paidHdr?bundle.find(n=>n.kind==='cell'&&n.refs.includes(httpRow.id)&&n.refs.includes(paidHdr.id)):null
   if(freeCell&&paidCell){
    if(planTier==='unknown'){
     status=/\b(?:my|our|can I|can we)\b/i.test(query)?'NEEDS_CONTEXT':'SUPPORTED'
     reason='CPU time per HTTP request — Workers Free: '+freeCell.text+'. Workers Paid: '+paidCell.text+'.'
     if(status==='NEEDS_CONTEXT')reason+=' Which plan are you using?'
    }else if(planTier==='free'){
     status='SUPPORTED'
     reason='Workers Free CPU time limit: '+freeCell.text+' per HTTP request.'
    }else{
     status='SUPPORTED'
     reason='Workers Paid CPU time limit: '+paidCell.text+' per HTTP request.'
    }
   }
  }else if(/vite\.dev\/blog\/announcing-vite/i.test(source)&&/node/i.test(query)){
   const viteCheck=checkViteNode(constraints.softwarePin?.nodeVersion||runtimeVersion,top.text,source)
   if(viteCheck){
    status=viteCheck.status
    reason=viteCheck.reason
   }
  }else if(offers.length&&!matrix){
   matrix=evaluateConditionalOffers(offers,constraints)
  }
 }else if(plan&&top){
  const note=bundle.find(n=>n.kind==='note')?.text||''
  const realConflict=conflicts.some(c=>areClaimsContradictory(note.replace(/^\*[^.]*\.\s*/,''),c.text))
  if(realConflict||conflicts.length){
   status='CONFLICT'
   reason='Two different monthly rates appear for the same plan.'
  }else if(effectiveBilling==='unknown'){
   status='NEEDS_CONTEXT'
   reason='Can you commit to annual billing?'
  }else{
   const value=note.match(effectiveBilling==='monthly'?/Monthly billing costs \$(\d+)/:/\$(\d+) requires annual/)
   if(value){
    price=Number(value[1])
    const op=constraints.priceOperator||'lte'
    const passes=comparePrice(price,effectiveLimit,op,constraints.priceBounds)
    status=passes?'MATCH':'EXCEEDS_LIMIT'
    reason='$'+price+'/mo '+(effectiveBilling==='monthly'?'with monthly billing':'billed annually ($'+price*12+' upfront)')+' '+(passes?(op==='lt'?'is strictly under':op==='between'?'is within range of':'is within'):(op==='lt'?'is not strictly under':op==='between'?'is outside range of':'is above'))+' $'+effectiveLimit+'/mo.'
   }
  }
 }else if(top){
  status='NEEDS_CONTEXT'
  reason='Specify a Northstar plan or condition in the query.'
 }

 const trustReport=buildTrustReport({
  evidence,missing,conflicts,safetyWarnings,
  sources:[{site:source,url:source,ok:true}],
  fetched:doc.fetched,constraints,status
 })

 const decisionState=status==='MATCH'?'ELIGIBLE':status==='EXCEEDS_LIMIT'?'OVER_BUDGET':status==='INSUFFICIENT_EVIDENCE'?'NEEDS_EVIDENCE':status
 const result={status,decisionState,reason,price,rate,...(rateLimits?{rateLimits}:{}),minimum,budget,source,fingerprint,
  packet:top&&minimum<=budget&&!missing.length?packet:null}
 return {
  ...result,
  trace:{
   evidence,
   missing,
   conflicts:conflicts.map(n=>n.id),
   safetyWarnings,
   candidates:ranked.slice(0,5),
   baseline:top?.text||'',
   passages:nodes.length,
   fullTokens:tokens(nodes.map(n=>n.text).join('\n')),
   fetched:doc.fetched,
   constraints,
   matrix,
   lineage:buildLineage(evidence),
   sourceSpans:nodes.slice(0,120).map(n=>({id:n.id,kind:n.kind,text:n.text,anchor:n.anchor||null,refs:n.refs,inEvidence:evidence.some(e=>e.id===n.id),excluded:excludedNodeIds.includes(n.id),isPrimary:evidence[0]?.id===n.id})),
   trustReport,
   contradictions:analyzeContradictions(evidence.map(n=>({source,text:n.text}))),
   simulator:buildSimulatorComparison({
    topText:top?.text||'',status,reason,price,limit:effectiveLimit,billing:effectiveBilling,constraints,evidence
   })
  }
 }
}
