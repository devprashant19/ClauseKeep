import {expand} from './indexer.js'

const FEATURE_PATTERNS=[
 ['sso',/\bsso\b|single sign[- ]on/i],
 ['custom domain',/custom domains?/i],
 ['ssl',/\bssl\b|tls certificate|free ssl/i],
 ['shared dashboards',/shared dashboards?/i],
 ['version history',/version history/i],
 ['usage reports',/usage reports?/i],
 ['access controls',/access controls?/i],
 ['email support',/email support/i],
 ['audit log',/audit logs?/i],
 ['2fa',/\b2fa\b|two[- ]factor|mfa\b/i],
 ['rbac',/\brbac\b|role[- ]based/i],
 ['sla',/\bsla\b|uptime guarantee/i],
 ['webhooks',/webhooks?/i],
 ['api access',/\bapi\b|rest api/i]
]

const CURRENCY_MAP={
 '$':'USD',usd:'USD',
 '€':'EUR',eur:'EUR',euro:'EUR',euros:'EUR',
 '£':'GBP',gbp:'GBP',pound:'GBP',pounds:'GBP',
 '₹':'INR',inr:'INR',rs:'INR'
}
const CURRENCY_SYMBOL={USD:'$',EUR:'€',GBP:'£',INR:'₹'}

function normalizeCurrency(raw){
 if(!raw)return 'USD'
 const k=String(raw).trim().toLowerCase()
 return CURRENCY_MAP[k]||'USD'
}

const STOP_TERMS=new Set([
 'monthly','annual','annually','yearly','billing','plan','plans','provider','providers',
 'option','options','tier','tiers','hosting','cost','costs','price','pricing','under','below',
 'less','than','most','within','free','that','which','does','do','not','require','requires',
 'commit','commitment','month','months','year','years','per','a','an','the','any','all','some'
])

function extractDynamicTerms(q){
 const req=[],neg=[]
 // Extract negative requirements e.g. "without setup fee", "no lock-in", "excludes OAuth"
 for(const m of q.matchAll(/\b(?:without|no|excludes?|avoid)\s+([a-z0-9][a-z0-9\-/\s]{1,42}?)(?=(?:,|;|\band\b|\bor\b|\bthat\b|\bwhich\b|$))/gi)){
  const phrase=cleanTerm(m[1])
  if(phrase&&!/^(?:annual|yearly|month[- ]to[- ]month)/.test(phrase))neg.push(phrase)
 }
 // Extract positive arbitrary terms e.g. "supports SAML audit logs and custom RBAC"
 for(const m of q.matchAll(/\b(?:supports?|with|has|have|includes?|offers?|provides?|featuring|capable of)\s+([^.?]+?)(?=(?:\b(?:without|excludes?|avoid|doesn['’]?t|does\s+not|don['’]?t|do\s+not|and\s+(?:that|which|does|doesn['’]?t|is|are|costs?|under|below|at|without|no)|that\s+(?:does|doesn['’]?t|is|are|costs?)|which\s+(?:does|doesn['’]?t|is|are|costs?))\b|[.?]|$))/gi)){
  const parts=m[1].split(/,|\band\b/i)
  for(let p of parts){
   p=p.replace(/\b(?:a|an|the|free|supports?|with|has|have|includes?|that|which)\b/gi,' ').trim()
   const phrase=cleanTerm(p)
   if(phrase)req.push(phrase)
  }
 }
 return {req:[...new Set(req)],neg:[...new Set(neg)]}
}

function cleanTerm(raw){
 const cleaned=String(raw||'').replace(/[^a-z0-9\-\s/+]/gi,' ').replace(/\s+/g,' ').trim().toLowerCase()
 if(!cleaned||cleaned.length<2||STOP_TERMS.has(cleaned))return ''
 if(/^\$?\d+(?:\.\d+)?$/.test(cleaned))return ''
 if(/^(?:usd|eur|gbp|inr|month|monthly|annual|annually)$/i.test(cleaned))return ''
 return cleaned
}

export function formatMoney(amount,currency='USD'){
 if(amount===null||amount===undefined)return '—'
 const sym=CURRENCY_SYMBOL[currency]||'$'
 return `${sym}${amount}`
}

export function comparePrice(price,threshold,op='lte'){
 if(price===null||price===undefined||threshold===null||threshold===undefined)return true
 if(op==='lt')return price<threshold
 if(op==='gt')return price>threshold
 if(op==='gte')return price>=threshold
 return price<=threshold
}

export function interpretQuery(query,opts={}){
 const q=String(query||'')
 const knownPlans=(opts.knownPlans||['Starter','Studio','Scale','Launch','Creator','Agency','Solo','Team'])
 const tokens=q.toLowerCase().split(/[^a-z0-9.]+/).filter(Boolean)
 const plansMentioned=knownPlans.filter(p=>tokens.includes(p.toLowerCase()))

 const symPrefix='(?:\\$|€|£|₹|usd|eur|gbp|inr)'
 let priceOperator=opts.limitExplicit?'lte':'lte'
 let queryMaxPrice=null
 let currency=null

 const strictLt=q.match(new RegExp(`(?:strictly\\s+)?(?:under|below|less\\s+than|fewer\\s+than|cheaper\\s+than|lower\\s+than|<)\\s*(${symPrefix})?\\s*(\\d+(?:\\.\\d+)?)\\s*(usd|eur|gbp|inr|euros?|pounds?)?`,'i'))
 const lteMatch=q.match(new RegExp(`(?:at\\s+most|up\\s+to|no\\s+more\\s+than|not\\s+more\\s+than|within|<=|budget(?:\\s+of)?|for)\\s*(${symPrefix})?\\s*(\\d+(?:\\.\\d+)?)\\s*(usd|eur|gbp|inr|euros?|pounds?)?`,'i'))
  ||q.match(new RegExp(`(${symPrefix})?\\s*(\\d+(?:\\.\\d+)?)\\s*(usd|eur|gbp|inr|euros?|pounds?)?\\s*(?:or\\s+less|max(?:imum)?|limit|cap)\\b`,'i'))
 const strictGt=q.match(new RegExp(`(?:over|above|more\\s+than|greater\\s+than|>)\\s*(${symPrefix})?\\s*(\\d+(?:\\.\\d+)?)\\s*(usd|eur|gbp|inr|euros?|pounds?)?`,'i'))
 const gteMatch=q.match(new RegExp(`(?:at\\s+least|minimum\\s+(?:of)?|>=)\\s*(${symPrefix})?\\s*(\\d+(?:\\.\\d+)?)\\s*(usd|eur|gbp|inr|euros?|pounds?)?`,'i'))
  ||q.match(new RegExp(`(${symPrefix})?\\s*(\\d+(?:\\.\\d+)?)\\s*(usd|eur|gbp|inr|euros?|pounds?)?\\s*or\\s+more\\b`,'i'))

 const picked=strictLt?['lt',strictLt]
  :lteMatch?['lte',lteMatch]
  :strictGt?['gt',strictGt]
  :gteMatch?['gte',gteMatch]
  :null

 if(picked){
  priceOperator=opts.limitExplicit?'lte':picked[0]
  queryMaxPrice=Number(picked[1][2])
  currency=normalizeCurrency(picked[1][1]||picked[1][3])
 }else{
  const curOnly=q.match(/(?:\$|€|£|₹|\b(?:usd|eur|gbp|inr)\b)/i)
  currency=curOnly?normalizeCurrency(curOnly[0]):null
 }
 const maxPrice=opts.limitExplicit?opts.limit:(queryMaxPrice??opts.limit??null)

 const annualProhibited=/(?:doesn['’]?t|does not|don['’]?t|do not|no|without|avoid|never)\s+(?:require\s+)?annual|month[- ]to[- ]month\s+only/i.test(q)
 const queryAnnual=/\b(?:paid|billed|pay|commit(?:ted)?)\s+annually\b|\bannual(?:ly)?\s+(?:billing|plan|commitment)\b|\byearly\b/i.test(q)
 const queryMonthly=/\bmonthly\b|\bper\s+month\b/i.test(q)
 let billing=opts.billing||'monthly'
 if(!opts.billingExplicit){
  if(annualProhibited)billing='monthly'
  else if(queryAnnual)billing='annual'
  else if(queryMonthly&&!opts.billing)billing='monthly'
 }

 const matchedCanonical=FEATURE_PATTERNS.filter(([,re])=>re.test(q))
 const dynamic=extractDynamicTerms(q)
 const requiredFeatures=[...new Set([
  ...matchedCanonical.map(([name])=>name),
  ...dynamic.req.filter(t=>!matchedCanonical.some(([,re])=>re.test(t)))
 ])]
 const prohibitedTerms=dynamic.neg

 const viteMatch=q.match(/\bvite\s*(\d+)/i)
 const nodeMatch=q.match(/\bnode(?:\.js)?\s*(?:v(?:ersion)?\s*)?(\d+(?:\.\d+)*)/i)
 const softwarePin=viteMatch||nodeMatch?{
  viteMajor:viteMatch?Number(viteMatch[1]):null,
  nodeVersion:opts.runtimeVersion||(nodeMatch?nodeMatch[1]:'')
 }:null

 const isCompare=/\b(compare|versus|vs\.?|difference between)\b/i.test(q)||plansMentioned.length>=2
 const isFilter=/\b(which|what|find|list|show|any)\b.*\b(plans?|providers?|tiers?|options?|hosting|services?|vendors?)\b/i.test(q)||(queryMaxPrice!==null&&!plansMentioned.length&&(requiredFeatures.length>0||prohibitedTerms.length>0))
 const isFeatureCheck=/\b(include|includes|have|has|support|supports|offer|offers|provide|provides|come with|feature)\b/i.test(q)&&(requiredFeatures.length>0||prohibitedTerms.length>0)&&!isFilter

 let intent='lookup'
 if(softwarePin&&(viteMatch||/vite/i.test(q)))intent='version_check'
 else if(isCompare)intent='compare'
 else if(isFilter)intent='filter'
 else if(isFeatureCheck)intent='feature_check'

 return {
  intent,
  plansMentioned,
  maxPrice,
  priceOperator,
  currency:currency||'USD',
  queryCurrency:currency,
  queryMaxPrice,
  billing,
  annualProhibited,
  requiredFeatures,
  prohibitedTerms,
  softwarePin
 }
}

function extractExceptions(text){
 const out=[]
 const patterns=[
  /\b(?:requires?\s+annual[^.;\n]*|annual\s+billing\s+only[^.;\n]*|billed\s+annually\s+only[^.;\n]*|no\s+month[- ]to[- ]month[^.;\n]*)/ig,
  /\b(?:introductory\s+rate[^.;\n]*|renews\s+at[^.;\n]*|auto[- ]renews[^.;\n]*|promo(?:tion)?[^.;\n]*ends[^.;\n]*)/ig,
  /\b(?:add[- ]on\s+only[^.;\n]*|extra\s+(?:fee|cost)[^.;\n]*|minimum\s+\d+\s+\w+[^.;\n]*|subject\s+to\s+[^.;\n]*|excluding\s+[^.;\n]*|vat\s+(?:not\s+included|excluded)[^.;\n]*)/ig,
  /\b(?:available\s+only\s+(?:on|with|for)\s+[^.;\n]*|excludes?\s+[^.;\n]*|does\s+not\s+(?:include|support)\s+[^.;\n]*)/ig
 ]
 for(const re of patterns){
  for(const m of text.matchAll(re)){
   const s=m[0].trim()
   if(s&&!out.includes(s))out.push(s)
  }
 }
 return out
}

export function matchTermInText(term,text){
 const pat=FEATURE_PATTERNS.find(([n])=>n===term)?.[1]
 const escaped=term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/\s+/g,'\\s+')
 const re=pat||new RegExp(`\\b${escaped}\\b`,'i')
 const negRe=new RegExp(`(?:no|without|excludes?|not\\s+include|does\\s+not\\s+(?:include|support)|requires\\s+upgrade\\s+for)\\s+(?:${re.source})`,'i')
 if(negRe.test(text))return false
 if(re.test(text))return true
 return null
}

function parseOfferText(name,text){
 const curPat='(?:\\$|€|£|₹|usd|eur|gbp|inr)'
 const monthlyExplicit=text.match(new RegExp(`(?:monthly\\s+billing\\s+costs|monthly(?:\\s+plan|\\s+price|\\s+rate)?\\s*(?:is|costs|:)?)\\s*(${curPat})?\\s*(\\d+(?:\\.\\d+)?)\\s*(usd|eur|gbp|inr)?`,'i'))
  ||text.match(new RegExp(`(${curPat})\\s*(\\d+(?:\\.\\d+)?)\\s*(usd|eur|gbp|inr)?\\s*(?:\\/mo|per\\s+month)?\\s*(?:\\(monthly|with\\s+monthly|billed\\s+monthly|no\\s+annual)`,'i'))
 const annualExplicit=text.match(new RegExp(`(${curPat})\\s*(\\d+(?:\\.\\d+)?)\\s*(usd|eur|gbp|inr)?\\s*(?:\\/mo|per\\s+month)?\\s*(?:requires\\s+annual|billed\\s+annually|annual\\s+only|with\\s+annual)`,'i'))
  ||text.match(new RegExp(`annual(?:\\s+billing)?\\s*(?:costs|is|:)?\\s*(${curPat})?\\s*(\\d+(?:\\.\\d+)?)\\s*(usd|eur|gbp|inr)?(?:\\s*(?:\\/mo|per\\s+month))?`,'i'))
 const freeMatch=/\bfree\b|\$\s*0\b|€\s*0\b|£\s*0\b/i.test(text)
 const headline=text.match(new RegExp(`(${curPat})\\s*(\\d+(?:\\.\\d+)?)\\s*(usd|eur|gbp|inr)?(?:\\s*(?:\\/mo|per\\s+month|\\/))?`,'i'))
  ||text.match(/(\d+(?:\.\d+)?)\s*(usd|eur|gbp|inr)(?:\s*(?:\/mo|per\s+month))?/i)

 let monthlyPrice=monthlyExplicit?Number(monthlyExplicit[2]):null
 let annualPrice=annualExplicit?Number(annualExplicit[2]):null
 let currency=normalizeCurrency(monthlyExplicit?.[1]||monthlyExplicit?.[3]||annualExplicit?.[1]||annualExplicit?.[3]||headline?.[1]||headline?.[3]||headline?.[2])
 if(headline&&/^\d/.test(headline[1]))currency=normalizeCurrency(headline[2])
 const listedPrice=headline?Number(/^\d/.test(headline[1])?headline[1]:headline[2]):(freeMatch?0:null)
 const annualOnly=/(?:billed\s+)?annually\s+only|annual\s+only|requires?\s+annual|annual\s+commitment\s+required|no\s+month[- ]to[- ]month/i.test(text)&&monthlyPrice===null
 if(monthlyPrice===null&&!annualOnly&&listedPrice!==null)monthlyPrice=listedPrice
 if(annualPrice===null&&annualOnly&&listedPrice!==null)annualPrice=listedPrice

 const features={}
 for(const [feat] of FEATURE_PATTERNS){
  const m=matchTermInText(feat,text)
  if(m!==null)features[feat]=m
  else if(/\bincludes\b/i.test(text))features[feat]=false
  else features[feat]=null
 }

 return {
  name,
  currency,
  rawText:text,
  monthlyPrice,
  annualPrice,
  listedPrice,
  annualRequired:annualOnly,
  hasMonthlyOption:monthlyPrice!==null&&!annualOnly,
  exceptions:extractExceptions(text),
  features
 }
}

export function extractOfferCandidates(nodes,excludedIds=[]){
 const candidates=[]
 const byHeading=new Map()
 const map=new Map(nodes.map(n=>[n.id,n]))

 // 1. Group by section headings (h2-h4)
 for(const n of nodes){
  if(n.kind==='heading'&&!/subscription pricing|billing footnotes|plans|pricing/i.test(n.text)){
   byHeading.set(n.id,{name:n.text.replace(/\s+plan$/i,'').trim(),startId:n.id,nodes:[n]})
  }
 }
 for(const n of nodes){
  if(['passage','note'].includes(n.kind)){
   const parentHeading=[...n.refs].reverse().find(id=>byHeading.has(id))
   if(parentHeading)byHeading.get(parentHeading).nodes.push(n)
  }
 }
 for(const grp of byHeading.values()){
  const expanded=[],missing=[]
  const seen=new Set()
  for(const item of grp.nodes){
   const r=expand(nodes,item.id,excludedIds)
   for(const m of r.missing)if(!missing.includes(m))missing.push(m)
   for(const b of r.bundle)if(!seen.has(b.id)){seen.add(b.id);expanded.push(b)}
  }
  const bodyNodes=expanded.filter(b=>b.id!==grp.startId&&b.kind!=='heading')
  const combined=bodyNodes.map(b=>b.text).join(' ')
  if(/\$|€|£|₹|\b(?:usd|eur|gbp|inr|free|monthly|annual|sso|ssl|domain|includes?|supports?)\b/i.test(combined)){
   candidates.push({
    ...parseOfferText(grp.name,combined),
    evidence:expanded,
    missing
   })
  }
 }

 // 2. Extract table row offers if no heading cards were found or table rows have prices
 if(!candidates.length){
  const rows=new Map()
  for(const n of nodes){
   if(n.kind==='cell'){
    const rowRef=n.refs.find(id=>map.get(id)?.kind==='header'||map.get(id)?.kind==='cell')
    const key=rowRef||n.id
    if(!rows.has(key))rows.set(key,[])
    rows.get(key).push(n)
   }
  }
  for(const [key,cells] of rows.entries()){
   const first=map.get(key)||cells[0]
   const r=expand(nodes,first.id,excludedIds)
   const seenIds=new Set(r.bundle.map(b=>b.id))
   const missing=[...r.missing]
   for(const c of cells){
    const rc=expand(nodes,c.id,excludedIds)
    for(const m of rc.missing)if(!missing.includes(m))missing.push(m)
    for(const b of rc.bundle)if(!seenIds.has(b.id)){seenIds.add(b.id);r.bundle.push(b)}
   }
   const combined=r.bundle.map(b=>{
    const hdr=b.refs.map(id=>map.get(id)).find(x=>x?.kind==='header')
    return hdr?`${hdr.text}: ${b.text}`:b.text
   }).join(' · ')
   if(/\$|€|£|₹|\b(?:usd|eur|gbp|inr|free|monthly|annual)\b/i.test(combined)){
    candidates.push({
     ...parseOfferText(first.text,combined),
     evidence:r.bundle,
     missing
    })
   }
  }
 }

 return candidates
}

export function evaluateConditionalOffers(candidates,constraints){
 const op=constraints.priceOperator||'lte'
 return candidates.map(c=>{
  const billing=constraints.billing||'monthly'
  const price=billing==='annual'?(c.annualPrice??c.listedPrice):(c.monthlyPrice??c.listedPrice)
  const offerCur=c.currency||'USD'
  let decision='ELIGIBLE'
  const reasons=[]

  if(c.missing.length){
   decision='NEEDS_EVIDENCE'
   reasons.push('Unresolved reference: '+c.missing.join(', '))
  }else if(constraints.queryCurrency&&constraints.queryCurrency!==offerCur){
   decision='NEEDS_EVIDENCE'
   reasons.push(`Quoted in ${offerCur}, query specifies ${constraints.queryCurrency}`)
  }else if(constraints.annualProhibited&&c.annualRequired){
   decision='REJECTED'
   reasons.push('Requires annual commitment')
  }else if(billing==='monthly'&&c.annualRequired&&c.monthlyPrice===null){
   decision='REJECTED'
   reasons.push('Annual billing only')
  }

  if(decision==='ELIGIBLE'){
   if(price===null&&constraints.maxPrice!==null){
    decision='NEEDS_EVIDENCE'
    reasons.push('No '+billing+' price found')
   }else if(price!==null&&constraints.maxPrice!==null&&!comparePrice(price,constraints.maxPrice,op)){
    decision=op==='lt'||op==='lte'?'OVER_BUDGET':'REJECTED'
    const money=formatMoney(price,offerCur),cap=formatMoney(constraints.maxPrice,offerCur)
    reasons.push(
     op==='lt'?`${money}/mo is not strictly under ${cap}/mo`
      :op==='gt'?`${money}/mo is not above ${cap}/mo`
      :op==='gte'?`${money}/mo is below minimum ${cap}/mo`
      :`${money}/mo exceeds ${cap}/mo`
    )
   }
  }

  const featureMap={...c.features}
  for(const feat of constraints.requiredFeatures||[]){
   let has=Object.prototype.hasOwnProperty.call(featureMap,feat)?featureMap[feat]:matchTermInText(feat,c.rawText||'')
   featureMap[feat]=has
   if(has===false){
    if(decision==='ELIGIBLE')decision='REJECTED'
    reasons.push('Does not include '+feat)
   }else if(has===null&&decision==='ELIGIBLE'){
    decision='NEEDS_EVIDENCE'
    reasons.push('Missing evidence for '+feat)
   }
  }

  for(const banned of constraints.prohibitedTerms||[]){
   if(matchTermInText(banned,c.rawText||'')===true){
    if(decision==='ELIGIBLE')decision='REJECTED'
    reasons.push('Includes prohibited term: '+banned)
   }
  }

  return {
   name:c.name,
   currency:offerCur,
   price,
   monthlyPrice:c.monthlyPrice,
   annualPrice:c.annualPrice,
   hasMonthly:c.hasMonthlyOption,
   exceptions:c.exceptions||[],
   features:featureMap,
   decision,
   reason:reasons.join('; ')||'Satisfies all conditions',
   evidenceIds:c.evidence.map(e=>e.id)
  }
 })
}
