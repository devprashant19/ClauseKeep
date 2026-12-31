import {createHash} from 'node:crypto'
import {parse,expand,rank,buildLineage,cloneNodeWithMeta} from './indexer.js'
import {resolveByoeDoc} from './live.js'
import {interpretQuery,extractOfferCandidates,evaluateConditionalOffers,parseOfferText,formatMoney} from './constraints.js'
import {analyzeContradictions} from './contradictions.js'
import {tokens,fitPacket,detectSafetyWarnings} from './engine.js'

const workspaces=new Map()
const MAX_WORKSPACES=80
const MAX_DOCS_PER_WORKSPACE=12

function workspace(sessionId){
 const entry=workspaces.get(sessionId)
 if(!entry||entry.expires<=Date.now()){workspaces.delete(sessionId);return []}
 return entry.docs
}
export function clearWorkspace(sessionId){
 workspaces.delete(sessionId)
}

export function canonicalEntityName(raw){
 const clean=String(raw||'').trim()
  .replace(/\b(?:professional)\b/gi,'Pro')
  .replace(/\b(?:subscription|plan|tier|package|pricing|terms|refunds?|policy)\b/gi,' ')
  .replace(/\s+/g,' ')
  .trim()
 return clean
}

export async function indexDocuments(docsInput=[],{sessionId,replace=true,temporary=false}={}){
 if(!Array.isArray(docsInput))throw Error('documents must be an array')
 if(docsInput.length>MAX_DOCS_PER_WORKSPACE)throw Error(`Maximum ${MAX_DOCS_PER_WORKSPACE} documents per workspace.`)
 const prior=workspace(sessionId)
 const ws=replace?[]:[...prior]
 if(ws.length+docsInput.length>MAX_DOCS_PER_WORKSPACE)throw Object.assign(Error('Workspace full'),{status:400})
 const offset=ws.length

 const indexed=[]
 for(let idx=0;idx<docsInput.length;idx++){
  const item=docsInput[idx]||{}
  const fmt=item.format||'html'
  const name=String(item.name||item.url||`document-${idx+1}.${fmt}`).slice(0,120)
  const docId=`d${offset+idx+1}`
  let docMeta={docId,name,format:fmt,fingerprint:null,sourceAttribution:item.url||name,extractionStatus:'OK',passageCount:0,warnings:[],nodes:[],html:'',fetched:new Date().toISOString()}
  try{
   const resolved=await resolveByoeDoc(fmt==='url'?{format:'html',url:item.url}:{format:fmt,content:item.content||'',url:item.url})
   const warnings=[...(resolved.warnings||[])]
   const rawNodes=parse(resolved.html)
   if(!rawNodes.length)warnings.push('No extractable text spans found.')
   const method=fmt==='pdf'?'unpdf-text':fmt==='markdown'?'markdown-ast':fmt==='csv'?'csv-table':fmt==='url'?'https-html':'parse5-dom'
   const fp=createHash('sha256').update(resolved.html||'').digest('hex').slice(0,16)
   const safety=detectSafetyWarnings(rawNodes)
   for(const sw of safety)warnings.push(`Untrusted directive detected (${sw.pattern})`)
   // Namespace node IDs per document so cross-doc graph never collides
   const idMap=new Map(rawNodes.map(n=>[n.id,`${docId}_${n.id}`]))
   const nodes=rawNodes.map(n=>cloneNodeWithMeta(n,{
    id:idMap.get(n.id),
    refs:n.refs.map(r=>r.startsWith('#')?`${docId}:${r}`:(idMap.get(r)||r)),
    anchor:n.anchor?`${docId}:${n.anchor}`:null,
    _meta:{docId,docName:name,docFingerprint:fp,extractionMethod:method}
   }))
   docMeta={
    docId,name,format:fmt,fingerprint:fp,
    sourceAttribution:resolved.url||item.url||name,
    extractionStatus:warnings.length?'WARNING':'OK',
    passageCount:nodes.length,
    totalPages:resolved.totalPages||null,
    warnings,nodes,html:resolved.html,fetched:resolved.fetched
   }
  }catch(err){
   docMeta.extractionStatus='ERROR'
   docMeta.warnings.push(err.message||'Document extraction failed.')
  }
  ws.push(docMeta)
  indexed.push(docMeta)
 }
 if(temporary)return ws
 if(!sessionId)throw Error('Session ID required')
 if(!replace&&workspace(sessionId)!==prior&&workspace(sessionId).length)throw Object.assign(Error('Workspace changed'),{status:400})
 if(!workspaces.has(sessionId)&&workspaces.size>=MAX_WORKSPACES)workspaces.delete(workspaces.keys().next().value)
 const entry={docs:ws,expires:Date.now()+900000}
 workspaces.set(sessionId,entry)
 setTimeout(()=>{if(workspaces.get(sessionId)===entry)workspaces.delete(sessionId)},900000).unref()
 return indexed.map(({nodes,html,...meta})=>meta)
}

function buildComparisonTable(matrix){
 return matrix.map(m=>({
  provider:m.name,
  currency:m.currency,
  monthly:m.monthlyPrice,conditionChecks:m.conditionChecks,addOnMonthly:m.addOnMonthly,
  price:m.price,
  annual:m.annualPrice,
  sso:m.features?.sso??null,
  mfa:m.features?.['2fa']??null,
  refundDays:m.refundDays,
  annualLockIn:!!m.annualRequired,
  decision:m.decision,
  reason:m.reason,
  remediation:m.remediation||[],
  sources:m.sources||[],
  evidenceIds:m.evidenceIds||[],
  exceptions:m.exceptions||[],
  verifiedCount:m.verifiedCount||0,
  totalConditions:m.totalConditions||0,
  optionalMatched:m.optionalMatched||0,
  upfrontCost:m.upfrontCost??0,
  renewalPrice:m.renewalPrice??m.price
 }))
}

function buildDependencyGraph(matrix,evidence,missing,docNameById=new Map()){
 const top=matrix.find(m=>m.decision==='ELIGIBLE')||matrix[0]
 const byId=new Map(evidence.map(n=>[n.id,n]))
 const nodes=[{id:'root',label:top?`${top.name} (${top.decision})`:'Recommendation',kind:'recommendation'}]
 const edges=[]
 if(top){
  const dims=[
   ['price',`Price (${formatMoney(top.price,top.currency)}/mo)`,'billing_check'],
   ['features','Conditions & Features','feature_check'],
   ['terms','Terms & Exceptions','exception_check']
  ]
  for(const [did,label,kind] of dims){
   nodes.push({id:did,label,kind})
   edges.push({from:'root',to:did,relation:'depends_on'})
  }
  for(const evId of (top.evidenceIds||[]).slice(0,12)){
   const ev=byId.get(evId)
   if(!ev)continue
   const dName=docNameById.get(ev.id)||ev.docName||''
   nodes.push({id:ev.id,docName:dName,label:dName?`[${dName}] ${ev.text.slice(0,95)}`:ev.text.slice(0,95),kind:ev.kind})
   const parent=ev.kind==='note'?'terms':/\b(?:sso|ssl|domain|2fa|rbac|refund|uptime|waf)\b/i.test(ev.text)?'features':'price'
   edges.push({from:parent,to:ev.id,relation:ev.kind==='note'?'qualifies':'supports'})
  }
 }
 for(const m of missing){
  const mid='missing_'+m
  nodes.push({id:mid,label:`Missing/Removed: ${m}`,kind:'missing'})
  edges.push({from:'terms',to:mid,relation:'broken_dependency'})
 }
 return {nodes,edges}
}

export function buildExplainWhy(matrix,constraints){
 const selected=matrix.find(m=>m.decision==='ELIGIBLE')||null
 const alternatives=matrix.filter(m=>m!==selected).map(m=>{
  let remediation=m.remediation?.[0]||''
  if(!remediation&&m.decision==='OVER_BUDGET'&&constraints.maxPrice!==null&&m.price!==null){
   const diff=+(m.price-constraints.maxPrice).toFixed(2)
   remediation=`${m.name} exceeds your limit by ${formatMoney(diff,m.currency)}/mo.`
  }else if(!remediation&&m.decision==='NEEDS_EVIDENCE'){
   remediation=`Retrieve document evidence verifying: ${m.reason}.`
  }else if(!remediation&&selected&&m.price!==null&&selected.price!==null&&m.price<selected.price&&m.decision==='REJECTED'){
   const diff=+(selected.price-m.price).toFixed(2)
   remediation=`${m.name} is ${formatMoney(diff,m.currency)} cheaper but rejected (${m.reason}).`
  }
  return {
   candidate:m.name,
   decision:m.decision,
   violatingCondition:m.reason,
   missingEvidence:m.decision==='NEEDS_EVIDENCE'?m.reason:null,
   remediation:remediation||m.reason
  }
 })
 return {
  selectedCandidate:selected?.name||null,
  whySelected:selected
   ?`${selected.name} satisfied every mandatory condition (${formatMoney(selected.price,selected.currency)}/mo, 0 violations).`
   :'No candidate satisfied every mandatory condition without gaps or rejections.',
  alternatives
 }
}

export async function investigateDocuments({
 query,documents=null,sessionId,sortBy='cheapest_eligible',
 budget=1024,limit=10,billing='monthly',excludedNodeIds=[],
 limitExplicit=false,billingExplicit=false
}){
 const t0=performance.now()
 const timeline=[]
 const step=(label,detail)=>timeline.push({label,detail,ms:Math.round(performance.now()-t0)})

 const constraints=interpretQuery(query,{
  billing,billingExplicit,limit,limitExplicit
 })
 step('Parsed constraints',`${constraints.requiredFeatures.length} feature(s), comparator=${constraints.priceOperator}`)

 const ws=Array.isArray(documents)?await indexDocuments(documents,{temporary:true}):workspace(sessionId)
 if(!ws.length)throw Object.assign(Error('No indexed documents in workspace. Upload or paste at least one document.'),{status:400})

 const activeDocs=ws.filter(d=>d.extractionStatus!=='ERROR')
 if(!activeDocs.length){
  return {
   query,status:'INSUFFICIENT_EVIDENCE',decisionState:'NEEDS_EVIDENCE',
   reason:ws.map(d=>`${d.name}: ${d.warnings.join('; ')}`).join(' | '),
   documents:ws.map(({nodes,html,...m})=>m),
   timeline
  }
 }

 const allNodes=activeDocs.flatMap(d=>d.nodes)
 step('Indexed workspace',`${activeDocs.length} doc(s), ${allNodes.length} passages`)

 if(constraints.intent==='invalid'||constraints.isAmbiguous){
  const status=constraints.intent==='invalid'?'INVALID_QUERY':'AMBIGUOUS'
  return {
   query,status,decisionState:status,
   reason:constraints.invalidReason||'Query requires clarification.',
   documents:ws.map(({nodes,html,...m})=>m),
   constraints,timeline,matrix:[],dependencyGraph:{nodes:[],edges:[]},evidence:[],lineage:{edges:[],spans:[]}
  }
 }

 // Extract per-doc offer candidates & conservatively merge entity aliases across docs
 const entityMap=new Map()
 const uncertainMappings=[]
 for(const doc of activeDocs){
  const docOffers=extractOfferCandidates(doc.nodes,excludedNodeIds)
  for(const off of docOffers){
   const canon=canonicalEntityName(off.name)
   if(doc.format==='pdf'&&/^page\s+\d+$/i.test(canon))continue
   const generic=/^(pro|standard|basic|starter|plus|free|enterprise|premium|team)$/i.test(canon)
   const key=canon.toLowerCase()+(generic?':'+doc.docId:'')
   if(generic&&[...entityMap.values()].some(g=>g.canon===canon))uncertainMappings.push({canonical:canon,alias:off.name,source:doc.name})
   if(!entityMap.has(key)){
    entityMap.set(key,{canon,aliases:new Set([off.name]),docs:new Set([doc.name]),offers:[off]})
   }else{
    const grp=entityMap.get(key)
    if(off.name.toLowerCase()!==grp.canon.toLowerCase()){
     grp.aliases.add(off.name)
     if(!off.name.toLowerCase().startsWith(grp.canon.split(' ')[0].toLowerCase())){
      uncertainMappings.push({canonical:grp.canon,alias:off.name,source:doc.name})
     }
    }
    grp.docs.add(doc.name)
    grp.offers.push(off)
   }
  }
 }
 // Resolve supporting passages only after every named offer has been indexed.
 for(const doc of activeDocs){
  for(const grp of entityMap.values()){
   const firstWord=grp.canon.toLowerCase()
   if(firstWord.length>=4&&!/^(standard|basic|starter|plus|free|enterprise|premium|team)$/.test(firstWord)){
    for(const n of doc.nodes){
     if(['passage','note','cell'].includes(n.kind)&&canonicalEntityName(n.text).toLowerCase().startsWith(firstWord+' ')){
      const r=expand(doc.nodes,n.id,excludedNodeIds)
      const exists=grp.offers.some(o=>o.evidence.some(e=>e.id===n.id))
      if(!exists&&r.bundle.length){
       const parsedExtra=parseOfferText(grp.canon,r.bundle.map(b=>b.text).join(' '))
       grp.offers.push({...parsedExtra,evidence:r.bundle,missing:r.missing})
       grp.docs.add(doc.name)
      }
     }
    }
   }
  }
 }

 // Merge per-entity multi-document attributes cleanly
 const mergedOffers=[],priceConflicts=[]
 const byDoc=new Map(activeDocs.map(d=>[d.docId,d.name]))
 for(const grp of entityMap.values()){
  const combinedEv=[],seenEv=new Set(),combinedMissing=[],allSources=[...grp.docs]
  for(const o of grp.offers){
   for(const m of o.missing||[])if(!combinedMissing.includes(m))combinedMissing.push(m)
   for(const e of o.evidence||[])if(!seenEv.has(e.id)){seenEv.add(e.id);combinedEv.push(e)}
  }
  const combinedText=combinedEv.filter(n=>n.kind!=='heading').map(n=>n.text).join(' · ')
  const mergedParsed=parseOfferText(grp.canon,combinedText)
  const prices=new Map()
  for(const offer of grp.offers){
   if(/expired|outdated/i.test(offer.rawText))continue
   const amount=constraints.billing==='annual'?offer.annualPrice:offer.monthlyPrice
   if(amount==null)continue
   const source=byDoc.get(offer.evidence[0]?.id.split('_')[0])
   prices.set(formatMoney(amount,offer.currency),source)
  }
  if(prices.size>1){
   const entries=[...prices]
   priceConflicts.push({from:entries[0][1],to:entries[1][1],type:'DIRECT_CONFLICT',subject:grp.canon,
    explanation:grp.canon+' has competing '+constraints.billing+' prices: '+entries.map(([amount,file])=>amount+' in '+file).join(', ')})
  }
  mergedOffers.push({
   ...mergedParsed,
   sources:allSources,
   aliases:[...grp.aliases],
   upfrontCost:(mergedParsed.annualRequired&&mergedParsed.annualPrice)?mergedParsed.annualPrice*12:(mergedParsed.monthlyPrice??0),

   evidence:combinedEv,
   missing:combinedMissing
  })
 }

 const rawMatrix=evaluateConditionalOffers(mergedOffers,constraints).map((row,i)=>({
  ...row,
  sources:mergedOffers[i].sources,
  aliases:mergedOffers[i].aliases,
  upfrontCost:row.annualRequired?row.price*12:row.price
 }))

 // Sort according to Phase 3.5 ranking modes
 const sortFns={
  cheapest_eligible:(a,b)=>((a.decision==='ELIGIBLE'?0:1)-(b.decision==='ELIGIBLE'?0:1))||((a.price??1e9)-(b.price??1e9)),
  highest_coverage:(a,b)=>((b.verifiedCount/(b.totalConditions||1))-(a.verifiedCount/(a.totalConditions||1)))||((a.price??1e9)-(b.price??1e9)),
  lowest_upfront:(a,b)=>((a.decision==='ELIGIBLE'?0:1)-(b.decision==='ELIGIBLE'?0:1))||((a.upfrontCost??1e9)-(b.upfrontCost??1e9)),
  best_optional:(a,b)=>((b.optionalMatched||0)-(a.optionalMatched||0))||((a.decision==='ELIGIBLE'?0:1)-(b.decision==='ELIGIBLE'?0:1))||((a.price??1e9)-(b.price??1e9)),
  lowest_renewal:(a,b)=>((a.decision==='ELIGIBLE'?0:1)-(b.decision==='ELIGIBLE'?0:1))||(((a.renewalPrice??a.price)??1e9)-((b.renewalPrice??b.price)??1e9))
 }
 const sortedMatrix=[...rawMatrix].sort(sortFns[sortBy]||sortFns.cheapest_eligible)
 step('Evaluated & ranked candidates',`${sortedMatrix.length} unified entity/entities`)

 // Collect packet evidence respecting budget
 const chosenRows=sortedMatrix.filter(m=>m.decision==='ELIGIBLE')
 const packFrom=chosenRows.length?chosenRows:sortedMatrix.slice(0,Math.max(1,sortedMatrix.length))
 const evMap=new Map(allNodes.map(n=>[n.id,n]))
 const evidence=[],seenIds=new Set(),missing=[]
 for(const row of packFrom){
  const srcOffer=mergedOffers.find(o=>o.evidence[0]?.id===row.evidenceIds[0])
  for(const m of srcOffer?.missing||[])if(!missing.includes(m))missing.push(m)
  for(const id of row.evidenceIds||[]){
   const n=evMap.get(id)
   if(n&&!seenIds.has(id)){
    seenIds.add(id)
    evidence.push(n)
   }
  }
 }
 if(!evidence.length){
  for(const n of rank(allNodes,query).slice(0,4))if(!seenIds.has(n.id)){seenIds.add(n.id);evidence.push(n)}
 }
 step('Resolved dependencies & packed packet',`${evidence.length} spans, ${missing.length} unresolved`)

 const docNameById=new Map()
 for(const doc of activeDocs)for(const n of doc.nodes)docNameById.set(n.id,doc.name)
 const contradictionReport={claims:[],relations:[],conflicts:[],hasConflict:false}
 for(const o of mergedOffers){
  const result=analyzeContradictions(o.evidence.map(e=>({source:docNameById.get(e.id),subject:o.name,text:e.text})))
  for(const key of ['claims','relations','conflicts'])contradictionReport[key].push(...result[key])
 }
 contradictionReport.conflicts.push(...priceConflicts)
 contradictionReport.relations.push(...priceConflicts)
 contradictionReport.hasConflict=contradictionReport.conflicts.length>0
 contradictionReport.summary=contradictionReport.conflicts.map(c=>c.explanation).join(' ')
 step('Checked cross-doc contradictions',`${contradictionReport.conflicts.length} conflict(s)`)

 const packed=fitPacket('workspace',evidence,budget)
 const requiredTokens=tokens(packed)
 const fits=requiredTokens<=budget
 const packetTokens=fits?requiredTokens:0
 const fullDocTokens=tokens({source:'workspace',evidence:allNodes})
 const tokenSavingsPct=fullDocTokens>0?Math.max(0,Math.round((1-packetTokens/fullDocTokens)*100)):0

 const anyMissing=sortedMatrix.some(m=>m.decision==='NEEDS_EVIDENCE')
 let status='UNSUPPORTED',reason=''
 if(contradictionReport.hasConflict){
  status='CONFLICT'
  reason=contradictionReport.summary||'Conflicting claims detected across workspace documents.'
 }else if(uncertainMappings.length||activeDocs.length!==ws.length){
  status='INSUFFICIENT_EVIDENCE'
  reason=uncertainMappings.length?'Ambiguous provider identity. Include the provider in each plan heading.':'At least one document failed extraction. Check the document warnings.'
 }else if(missing.length){
  status='INSUFFICIENT_EVIDENCE'
  reason='Removed or unresolved dependency: '+missing.join(', ')
 }else if(!fits){
  status='BUDGET_TOO_SMALL'
  reason=`Increase budget to ${requiredTokens} tokens to include required evidence.`
 }else if(!sortedMatrix.length){
  status='INSUFFICIENT_EVIDENCE'
  reason='No structured offers found. Add a plan heading above its price and terms, or inspect individual passages in Evidence Explorer.'
 }else if(chosenRows.length){
  status='MATCH'
  reason=`Best match: ${chosenRows[0].name} (${formatMoney(chosenRows[0].price,chosenRows[0].currency)}/mo) across ${activeDocs.length} document(s).`
 }else if(anyMissing){
  status='INSUFFICIENT_EVIDENCE'
  reason=`Missing evidence across candidates (${sortedMatrix[0]?.reason||'insufficient details'}).`
 }else{
  status='UNSUPPORTED'
  reason=`0 of ${sortedMatrix.length} candidates qualify (${sortedMatrix.slice(0,2).map(m=>`${m.name}: ${m.reason}`).join('; ')}).`
 }

 if(status!=='MATCH'){
  for(const row of chosenRows){
   row.decision=status==='CONFLICT'?'CONFLICT':'NEEDS_EVIDENCE'
   row.reason=reason
  }
 }
 const explanations=buildExplainWhy(sortedMatrix,constraints)
 const auditIds=new Set([...sortedMatrix.flatMap(m=>m.evidenceIds),...seenIds])
 const auditEvidence=[...auditIds].map(id=>evMap.get(id)).filter(Boolean)
 const graph=buildDependencyGraph(sortedMatrix,auditEvidence,missing,docNameById)
 const lineage=buildLineage(auditEvidence)
 const warnings=ws.flatMap(d=>d.warnings.map(w=>`${d.name}: ${w}`))

 return {
  query,sortBy,budget,status,
  decisionState:status==='MATCH'?'ELIGIBLE':status==='INSUFFICIENT_EVIDENCE'?'NEEDS_EVIDENCE':status,
  reason,
  documents:ws.map(({nodes,html,...m})=>m),
  entityResolution:{
   entities:mergedOffers.map(o=>({name:o.name,aliases:o.aliases,sources:o.sources})),
   uncertainMappings
  },
  constraints,
  matrix:buildComparisonTable(sortedMatrix),
  explanations,
  dependencyGraph:graph,
  lineage,
  contradictions:contradictionReport,
  packet:fits&&!missing.length?packed:null,
  auditEvidence:auditEvidence.map(n=>({...n,docName:docNameById.get(n.id),pageNumber:n.pageNumber})),
  evidence:fits?evidence:[],
  missing,
  metrics:{
   documentsIndexed:activeDocs.length,
   passagesIndexed:allNodes.length,
   packetTokens,requiredTokens,
   fullDocTokens,
   tokenSavingsPct:status==='MATCH'?tokenSavingsPct:null,
   latencyMs:Math.round(performance.now()-t0)
  },
  trustIndicators:{
   requiredConditionsVerified:status==='MATCH'&&chosenRows.length?`${chosenRows[0].verifiedCount}/${chosenRows[0].totalConditions}`:`${sortedMatrix[0]?.verifiedCount||0}/${sortedMatrix[0]?.totalConditions||0}`,
   referencesResolved:`${fits?evidence.length:0}/${evidence.length+missing.length}`,
   missingEvidence:missing.length?missing:(anyMissing?sortedMatrix.filter(m=>m.decision==='NEEDS_EVIDENCE').map(m=>`${m.name}: ${m.reason}`):[]),
   conflictingClaims:contradictionReport.conflicts.length,
   sourceFreshness:activeDocs.map(d=>`${d.name} (${d.fetched.slice(0,19)}Z)`).join(', '),
   extractionWarnings:warnings,
   safetyStatus:warnings.some(w=>w.includes('Untrusted'))?'WARNINGS':'CLEAN'
  },
  timeline
 }
}

export function verifyWorkspaceEvidence({fingerprint='',spanIds=[],sessionId}){
 const ws=workspace(sessionId)
 const combined=createHash('sha256').update(ws.map(d=>d.fingerprint||'').join('|')).digest('hex').slice(0,16)
 const allNodes=ws.filter(d=>!fingerprint||fingerprint===combined||fingerprint===d.fingerprint).flatMap(d=>d.nodes)
 const map=new Map(allNodes.map(n=>[n.id,n]))
 const missingIds=spanIds.filter(id=>!map.has(id))
 const combinedFp=createHash('sha256').update(ws.map(d=>d.fingerprint||'').join('|')).digest('hex').slice(0,16)
 const matchesFp=!fingerprint||ws.some(d=>d.fingerprint===fingerprint)||combinedFp===fingerprint
 return {
  verified:!!(fingerprint||spanIds.length)&&missingIds.length===0&&matchesFp&&ws.length>0,
  workspaceDocuments:ws.length,
  workspaceFingerprint:combinedFp,
  requestedFingerprint:fingerprint||null,
  fingerprintValid:matchesFp,
  missingSpanIds:missingIds
 }
}
