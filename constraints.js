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
 ['2fa',/\b2fa\b|two[- ]factor|\bmfa\b/i],
 ['rbac',/\brbac\b|role[- ]based/i],
 ['sla',/\bsla\b|uptime guarantee/i],
 ['webhooks',/webhooks?/i],
 ['api access',/\bapi\b|rest api/i],
 ['byok',/\bbyok\b|bring your own key/i],
 ['soc2',/\bsoc\s?2\b/i],
 ['hipaa',/\bhipaa\b|\bbaa\b/i]
]

const CURRENCY_MAP={
 '$':'USD',usd:'USD',
 '€':'EUR',eur:'EUR',euro:'EUR',euros:'EUR',
 '£':'GBP',gbp:'GBP',pound:'GBP',pounds:'GBP',
 '₹':'INR',inr:'INR',rs:'INR',
 'ca$':'CAD',cad:'CAD',
 'a$':'AUD',aud:'AUD'
}
const CURRENCY_SYMBOL={USD:'$',EUR:'€',GBP:'£',INR:'₹',CAD:'CA$',AUD:'A$'}

function normalizeCurrency(raw){
 if(!raw)return 'USD'
 const k=String(raw).trim().toLowerCase()
 return CURRENCY_MAP[k]||'USD'
}

const STOP_TERMS=new Set([
 'monthly','annual','annually','yearly','billing','plan','plans','provider','providers',
 'option','options','tier','tiers','hosting','cost','costs','price','pricing','under','below',
 'less','than','most','within','free','that','which','does','do','not','require','requires',
 'commit','commitment','month','months','year','years','per','a','an','the','any','all','some',
 'either','both','neither','or','and','preferably','optional','ideally','seats','seat','users','user'
])

function normalizeCanonicalTerm(phrase){
 const p=cleanTerm(phrase)
 if(!p)return ''
 for(const [name,re] of FEATURE_PATTERNS){
  if(re.test(p))return name
 }
 return p
}

function splitOrGroup(text){
 const orParts=text.split(/\s+\bor\b\s+/i).map(s=>s.replace(/^\s*either\s+/i,'').replace(/^\(|\)$/g,'').trim()).filter(Boolean)
 const mapped=orParts.map(p=>normalizeCanonicalTerm(p)).filter(Boolean)
 return mapped.length>=2?{anyOf:[...new Set(mapped)]}:null
}

function extractDynamicTerms(q){
 const req=[],neg=[],anyGroups=[],optional=[]

 // Optional / preferred terms
 for(const m of q.matchAll(/\b(?:preferably|optionally|optional|bonus|nice to have)\s+([^.?]+?)(?=(?:\b(?:without|excludes?|and|but)\b|[.?]|$))/gi)){
  for(const part of m[1].split(/,|\band\b|\bor\b/i)){
   const norm=normalizeCanonicalTerm(part.replace(/\b(?:with|supports?|includes?|has)\b/gi,' '))
   if(norm)optional.push(norm)
  }
 }

 // Negative / excluded terms
 for(const m of q.matchAll(/\b(?:without|no|excludes?|avoid|not\s+include|not\s+require)\s+([a-z0-9][a-z0-9\-/\s]{1,48}?)(?=(?:,|;|\band\b|\bor\b|\bthat\b|\bwhich\b|\bwith\b|$))/gi)){
  const phrase=normalizeCanonicalTerm(m[1])
  if(phrase&&!/^(?:annual|yearly|month[- ]to[- ]month|annual commitment)/.test(phrase))neg.push(phrase)
 }

 // Independent "either X or Y" OR-groups anywhere in query
 const withoutOptional=q.replace(/\b(?:preferably|optionally|optional|bonus|nice to have)\s+[^.?]+/gi,' ')
 for(const m of withoutOptional.matchAll(/\beither\s+([^,.?]+?)\s+or\s+([^,.?]+?)(?=(?:,|;|\band\b|\bwithout\b|\bexcluding\b|\bexcludes?\b|\bthat\b|\bwhich\b|[.?]|$))/gi)){
  const a=normalizeCanonicalTerm(m[1].replace(/\b(?:a|an|the|supports?|with|has|includes?)\b/gi,' '))
  const b=normalizeCanonicalTerm(m[2].replace(/\b(?:a|an|the|supports?|with|has|includes?)\b/gi,' '))
  if(a&&b&&a!==b)anyGroups.push({anyOf:[a,b]})
 }

 // Positive terms including either X or Y boolean groups (strip negated "doesn't require/include/support ..." clauses first)
 const cleanPositive=withoutOptional.replace(/\b(?:doesn['’]?t|does\s+not|don['’]?t|do\s+not|didn['’]?t|not|never|avoid|without)\s+(?:require|include|support|offer|provide|have)\s+[^,.?]+/gi,' ')
 for(const m of cleanPositive.matchAll(/(?:\b(?:supports?|supporting|with|has|have|includes?|including|offers?|offering|provides?|providing|featuring|requires?|requiring|capable of)\s+)(?:\(\s*)?([^.?()]+?)(?:\s*\))?(?=(?:\b(?:without|excludes?|avoid|doesn['’]?t|does\s+not|don['’]?t|do\s+not|but\s+under|and\s+(?:that|which|does|doesn['’]?t|is|are|costs?|under|below|above|between|at|without|no)|that\s+(?:does|doesn['’]?t|is|are|costs?)|which\s+(?:does|doesn['’]?t|is|are|costs?))\b|[.?]|$))/gi)){
  const clause=m[1].trim()
  if(/^(?:dropped|removed|added|changed)\b/i.test(clause))continue
  if(/\beither\b|\bor\b/i.test(clause)){
   for(const seg of clause.split(/,|\band\b/i)){
    const grp=splitOrGroup(seg)
    if(grp)anyGroups.push(grp)
    else{
     const norm=normalizeCanonicalTerm(seg.replace(/\b(?:a|an|the|supports?|supporting|with|has|have|includes?|that|which)\b/gi,' '))
     if(norm)req.push(norm)
    }
   }
  }else{
   for(let p of clause.split(/,|\band\b/i)){
    p=p.replace(/\b(?:a|an|the|supports?|supporting|with|has|have|includes?|that|which)\b/gi,' ').trim()
    if(/\b\d+[- ]?(?:day|month|year|seat|user)\b/i.test(p)||/\b\d+(?:\.\d+)?%\b/.test(p))continue
    const norm=normalizeCanonicalTerm(p)
    if(norm)req.push(norm)
   }
  }
 }
 const uniqAny=[],seenAny=new Set()
 for(const g of anyGroups){
  const key=[...g.anyOf].sort().join('|')
  if(!seenAny.has(key)){seenAny.add(key);uniqAny.push(g)}
 }
 return {req:[...new Set(req)],neg:[...new Set(neg)],anyGroups:uniqAny,optional:[...new Set(optional)]}
}

function cleanTerm(raw){
 const cleaned=String(raw||'').replace(/[^a-z0-9\-\s/+%]/gi,' ').replace(/\s+/g,' ').trim().toLowerCase()
 if(!cleaned||cleaned.length<2||STOP_TERMS.has(cleaned))return ''
 if(/^\$?\d+(?:\.\d+)?%?$/.test(cleaned))return ''
 if(/^(?:usd|eur|gbp|inr|cad|aud|month|monthly|annual|annually)$/i.test(cleaned))return ''
 if(/^\d+\s*[- ]?\s*(?:seats?|users?|days?|months?|years?)(?:\s+(?:refund|warranty|coverage|term))?$/i.test(cleaned))return ''
 if(/\b\d+[- ]day\b|\bat\s+least\b/i.test(cleaned))return ''
 return cleaned
}

export function formatMoney(amount,currency='USD'){
 if(amount===null||amount===undefined)return '—'
 const sym=CURRENCY_SYMBOL[currency]||'$'
 return `${sym}${Number.isInteger(amount)?amount:+amount.toFixed(2)}`
}

export function comparePrice(price,threshold,op='lte',bounds=null){
 if(price===null||price===undefined)return true
 if(bounds&&(bounds.contradictory||bounds.eq!==null&&bounds.eq!==undefined||bounds.min!==null&&bounds.min!==undefined||bounds.max!==null&&bounds.max!==undefined)){
  if(bounds.contradictory)return false
  if(bounds.eq!==null&&bounds.eq!==undefined&&Math.abs(price-bounds.eq)>0.001)return false
  if(bounds.min!==null&&bounds.min!==undefined){
   if(bounds.minInc?price<bounds.min:price<=bounds.min)return false
  }
  if(bounds.max!==null&&bounds.max!==undefined){
   if(bounds.maxInc?price>bounds.max:price>=bounds.max)return false
  }
  return true
 }
 if(threshold===null||threshold===undefined)return true
 if(op==='eq')return Math.abs(price-threshold)<=0.001
 if(op==='lt')return price<threshold
 if(op==='gt')return price>threshold
 if(op==='gte')return price>=threshold
 return price<=threshold
}

// Kleene 3-valued boolean evaluator (null = missing evidence, never coerced to false)
export function evalBooleanCondition(node,lookup){
 if(typeof node==='string')return lookup(node)
 if(!node||typeof node!=='object')return true
 if(Array.isArray(node.allOf)){
  let hasNull=false
  for(const c of node.allOf){
   const v=evalBooleanCondition(c,lookup)
   if(v===false)return false
   if(v===null)hasNull=true
  }
  return hasNull?null:true
 }
 if(Array.isArray(node.anyOf)){
  let hasNull=false
  for(const c of node.anyOf){
   const v=evalBooleanCondition(c,lookup)
   if(v===true)return true
   if(v===null)hasNull=true
  }
  return hasNull?null:false
 }
 if(node.not!==undefined){
  const v=evalBooleanCondition(node.not,lookup)
  return v===null?null:!v
 }
 return true
}

function parsePriceBounds(q,opts){
 const symPrefix='(?:ca\\$|a\\$|\\$|€|£|₹|usd|eur|gbp|inr|cad|aud)'
 const curSuffix='(?:usd|eur|gbp|inr|cad|aud|euros?|pounds?)'
 const valPat=`(${symPrefix})?\\s*(\\d+(?:\\.\\d+)?)\\s*(${curSuffix})?`

 let min=null,minInc=true,max=null,maxInc=true,eq=null
 let priceOperator='lte',currency=null,queryMaxPrice=null,contradictory=false

 // 1. Tolerance: "$20 ± 10%" or "$20 +/- $3"
 const tolPct=q.match(new RegExp(`${valPat}\\s*(?:±|\\+/-|plus\\s+or\\s+minus)\\s*(\\d+(?:\\.\\d+)?)\\s*%`,'i'))
 const tolAbs=q.match(new RegExp(`${valPat}\\s*(?:±|\\+/-|plus\\s+or\\s+minus)\\s*${valPat}`,'i'))
 if(tolPct){
  const base=Number(tolPct[2]),pct=Number(tolPct[4])/100
  min=+(base*(1-pct)).toFixed(4);max=+(base*(1+pct)).toFixed(4)
  minInc=true;maxInc=true;queryMaxPrice=max
  currency=normalizeCurrency(tolPct[1]||tolPct[3])
  return {min,minInc,max,maxInc,eq,priceOperator:'between',currency,queryMaxPrice,contradictory}
 }
 if(tolAbs){
  const base=Number(tolAbs[2]),delta=Number(tolAbs[5])
  min=+(base-delta).toFixed(4);max=+(base+delta).toFixed(4)
  minInc=true;maxInc=true;queryMaxPrice=max
  currency=normalizeCurrency(tolAbs[1]||tolAbs[3]||tolAbs[4]||tolAbs[6])
  return {min,minInc,max,maxInc,eq,priceOperator:'between',currency,queryMaxPrice,contradictory}
 }

 // 2. Inclusive range: "between $10 and $30" / "from $10 to $30" / "$10-$30"
 const betweenM=q.match(new RegExp(`(?:between|from)\\s+${valPat}\\s+(?:and|to|-)\\s+${valPat}`,'i'))
  ||q.match(new RegExp(`(${symPrefix})\\s*(\\d+(?:\\.\\d+)?)\\s*-\\s*(${symPrefix})?\\s*(\\d+(?:\\.\\d+)?)`,'i'))
 if(betweenM){
  const a=Number(betweenM[2]),b=Number(betweenM[betweenM.length===5?4:5])
  min=a;max=b;minInc=true;maxInc=true;queryMaxPrice=b;priceOperator='between'
  currency=normalizeCurrency(betweenM[1]||betweenM[3])
  if(min>max)contradictory=true
  return {min,minInc,max,maxInc,eq,priceOperator,currency,queryMaxPrice,contradictory}
 }

 // 3. Lower & Upper clauses scanned independently (exclude non-monetary duration/seat numbers)
 const valPatMoney=`(${symPrefix})\\s*(\\d+(?:\\.\\d+)?)\\s*(${curSuffix})?|(\\d+(?:\\.\\d+)?)\\s*(${curSuffix})(?!\\s*[- ]?(?:day|days|month|months|year|years|seat|seats|user|users|%|uptime|refund|ms|sec))`
 const extractVal=m=>m?Number(m[2]||m[4]):null
 const extractCur=m=>m?normalizeCurrency(m[1]||m[3]||m[5]):null
 const ltM=q.match(new RegExp(`(?:strictly\\s+)?(?:under|below|less\\s+than|fewer\\s+than|cheaper\\s+than|lower\\s+than|<(?!=))\\s*(?:${valPatMoney})`,'i'))
 const lteM=q.match(new RegExp(`(?:at\\s+most|up\\s+to|no\\s+more\\s+than|not\\s+more\\s+than|within|<=|budget(?:\\s+of)?|max(?:imum)?(?:\\s+of)?)\\s*(?:${valPatMoney})`,'i'))
  ||q.match(new RegExp(`(?:${valPatMoney})\\s*(?:or\\s+less|max(?:imum)?|limit|cap)\\b`,'i'))
  ||(!ltM&&q.match(new RegExp(`\\bfor\\s+(?:${valPatMoney})(?!\\s*(?:percent|%|years?|months?|days?|seats?|users?))`,'i')))
 const gtM=q.match(new RegExp(`(?:strictly\\s+)?(?:over|above|more\\s+than|greater\\s+than|exceeds?|higher\\s+than|>(?!=))\\s*(?:${valPatMoney})`,'i'))
 const gteM=q.match(new RegExp(`(?:at\\s+least|minimum(?:\\s+of)?|>=)\\s*(?:${valPatMoney})`,'i'))
  ||q.match(new RegExp(`(?:${valPatMoney})\\s*(?:or\\s+more|min(?:imum)?)\\b`,'i'))
 const eqM=q.match(new RegExp(`(?:exactly|precisely|equal\\s+to|=)\\s*(?:${valPatMoney})`,'i'))

 if(eqM){
  eq=extractVal(eqM);min=eq;max=eq;minInc=true;maxInc=true;priceOperator='eq';queryMaxPrice=eq
  currency=extractCur(eqM)
 }
 if(ltM){
  const v=extractVal(ltM)
  if(max===null||v<=max){max=v;maxInc=false}
  priceOperator='lt';queryMaxPrice=v
  currency=currency||extractCur(ltM)
 }
 if(lteM){
  const v=extractVal(lteM)
  if(max===null||v<max){max=v;maxInc=true}
  if(!ltM)priceOperator='lte'
  queryMaxPrice=queryMaxPrice??v
  currency=currency||extractCur(lteM)
 }
 if(gtM){
  const v=extractVal(gtM)
  if(min===null||v>=min){min=v;minInc=false}
  if(max===null)priceOperator='gt'
  else priceOperator='between'
  currency=currency||extractCur(gtM)
 }
 if(gteM){
  const v=extractVal(gteM)
  if(min===null||v>min){min=v;minInc=true}
  if(max===null&&!gtM)priceOperator='gte'
  else if(max!==null)priceOperator='between'
  currency=currency||extractCur(gteM)
 }

 if(opts.limitExplicit){
  max=opts.limit;maxInc=true;priceOperator='lte';queryMaxPrice=opts.limit
 }else if(max===null&&!min&&eq===null){
  queryMaxPrice=null
 }

 if(min!==null&&max!==null){
  if(min>max||(min===max&&(!minInc||!maxInc)))contradictory=true
 }
 if(eq!==null){
  if((ltM&&eq>=extractVal(ltM))||(lteM&&eq>extractVal(lteM))||(gtM&&eq<=extractVal(gtM))||(gteM&&eq<extractVal(gteM)))contradictory=true
 }

 if(!currency){
  const curOnly=q.match(/(?:ca\$|a\$|\$|€|£|₹|\b(?:usd|eur|gbp|inr|cad|aud)\b)/i)
  currency=curOnly?normalizeCurrency(curOnly[0]):null
 }
 return {min,minInc,max,maxInc,eq,priceOperator,currency,queryMaxPrice,contradictory}
}

export function interpretQuery(query,opts={}){
 const q=String(query||'')
 const knownPlans=(opts.knownPlans||['Starter','Studio','Scale','Launch','Creator','Agency','Solo','Team'])
 const tokens=q.toLowerCase().split(/[^a-z0-9.]+/).filter(Boolean)
 const plansMentioned=knownPlans.filter(p=>tokens.includes(p.toLowerCase()))

 const bounds=parsePriceBounds(q,opts)
 const hasQueryBound=bounds.queryMaxPrice!==null||bounds.min!==null||bounds.eq!==null
 const maxPrice=opts.limitExplicit?opts.limit:(hasQueryBound?bounds.queryMaxPrice:null)

 const annualProhibited=/(?:doesn['’]?t|does not|don['’]?t|do not|no|without|avoid|never)\s+(?:require\s+)?(?:an?\s+|the\s+)?annual|month[- ]to[- ]month\s+only/i.test(q)
 const cleanedForReq=q.replace(/(?:doesn['’]?t|does not|don['’]?t|do not|not|no|without|avoid|never)\s+(?:require\s+)?(?:an?\s+|the\s+)?annual/gi,' ')
 const annualRequiredByQuery=/\bmust\s+be\s+annual|\brequires?\s+annual\b|\bannual\s+only\b/i.test(cleanedForReq)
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
 const anyOfNames=new Set(dynamic.anyGroups.flatMap(g=>g.anyOf))
 const matchedMust=matchedCanonical.map(([n])=>n).filter(n=>!anyOfNames.has(n)&&!dynamic.neg.includes(n)&&!dynamic.optional.includes(n))
 const requiredAll=[...new Set([
  ...matchedMust,
  ...dynamic.req.filter(t=>!anyOfNames.has(t)&&!dynamic.neg.includes(t)&&!dynamic.optional.includes(t))
 ])]
 const requiredFeatures=[...new Set([...requiredAll,...anyOfNames])]
 const prohibitedTerms=dynamic.neg
 const optionalFeatures=dynamic.optional

 const allNodes=[...requiredAll,...dynamic.anyGroups,...prohibitedTerms.map(n=>({not:n}))]
 const booleanAst=allNodes.length?{allOf:allNodes}:null

 const seatMatch=q.match(/\b(\d+)\s+(?:seats?|users?|members?|licenses?)\b/i)
 const coverage=q.match(/\b(\d+)[- ]year(?:s)?\s+(?:limited\s+)?(?:coverage|warranty)/i)
 const refundMatch=q.match(/\b(?:at least|min(?:imum)?|>=)?\s*(\d+)[- ]day\s+refund\b/i)
 const uptimeMatch=q.match(/\b(\d{2,3}(?:\.\d+)?)\s*%\s*(?:sla|uptime)\b/i)
 const noHiddenFees=/\b(?:no|without|avoid)\s+(?:hidden|setup|onboarding)\s+fees?\b/i.test(q)

 const viteMatch=q.match(/\bvite\s*(\d+)/i)
 const nodeMatch=q.match(/\bnode(?:\.js)?\s*(?:v(?:ersion)?\s*)?(\d+(?:\.\d+)*)/i)
 const softwarePin=viteMatch||nodeMatch?{
  viteMajor:viteMatch?Number(viteMatch[1]):null,
  nodeVersion:opts.runtimeVersion||(nodeMatch?nodeMatch[1]:'')
 }:null

 // Contradictions within query itself -> INVALID_QUERY
 const contradictionReasons=[]
 if(bounds.contradictory)contradictionReasons.push('Contradictory price bounds in query.')
 if(annualProhibited&&annualRequiredByQuery)contradictionReasons.push('Query both requires and prohibits annual billing.')
 for(const r of dynamic.req){
  if(prohibitedTerms.includes(r))contradictionReasons.push(`Contradictory requirement: both requires and excludes "${r}".`)
 }
 if(plansMentioned.length&&contradictionReasons.length===0&&opts.billing==='monthly'&&annualRequiredByQuery)contradictionReasons.push('Contradictory billing constraint.')

 const isAmbiguous=/^\s*(?:which\s+is\s+better|best\s+plan|cheap(?:est)?\s+good\s+option|recommend\s+something)\s*\??\s*$/i.test(q)

 const isCompare=/\b(compare|versus|vs\.?|difference between)\b/i.test(q)||plansMentioned.length>=2
 const isFilter=/\b(which|what|find|list|show|any|pick|choose|recommend)\b.*\b(plans?|providers?|tiers?|options?|hosting|services?|vendors?|subscriptions?|policies?|fares?|tickets?|warrant(?:y|ies)|licenses?|packages?|products?|offers?)\b/i.test(q)
  ||(hasQueryBound&&!plansMentioned.length&&(requiredFeatures.length>0||prohibitedTerms.length>0||dynamic.anyGroups.length>0||seatMatch!==null||refundMatch!==null||uptimeMatch!==null||/^(?:which|what|find|list|show)\b/i.test(q)))
 const isFeatureCheck=/^(?:does|do|can|will|is|are)\b|\b(include|includes|supports|supporting|offers|provides)\b/i.test(q)&&(requiredFeatures.length>0||prohibitedTerms.length>0)&&!isFilter

 let intent='lookup'
 if(contradictionReasons.length)intent='invalid'
 else if(softwarePin&&(viteMatch||/vite/i.test(q)))intent='version_check'
 else if(isCompare)intent='compare'
 else if(isFilter)intent='filter'
 else if(isFeatureCheck)intent='feature_check'

 // Structured machine-readable representation (spec section 1.2)
 const priceSpec={}
 if(bounds.eq!==null)priceSpec.eq=bounds.eq
 if(bounds.min!==null)priceSpec[bounds.minInc?'gte':'gt']=bounds.min
 if(bounds.max!==null)priceSpec[bounds.maxInc?'lte':'lt']=bounds.max
 if(bounds.currency)priceSpec.currency=bounds.currency

 const structured={
  price:Object.keys(priceSpec).length?priceSpec:null,
  required:dynamic.anyGroups.length===1&&!requiredAll.length?dynamic.anyGroups[0]:booleanAst,
  optional:optionalFeatures,
  excluded:[...(annualProhibited?['annual_commitment']:[]),...prohibitedTerms,...(noHiddenFees?['hidden_fees']:[])],
  seats:seatMatch?Number(seatMatch[1]):null,
  minRefundDays:refundMatch?Number(refundMatch[1]):null,
  minUptimePct:uptimeMatch?Number(uptimeMatch[1]):null
 }

 return {
  intent,
  plansMentioned,
  maxPrice,
  priceOperator:bounds.priceOperator,
  priceBounds:bounds,
  currency:bounds.currency||'USD',
  queryCurrency:bounds.currency,
  queryMaxPrice:bounds.queryMaxPrice,
  billing,
  annualProhibited,
  requiredFeatures,
  requiredAll,
  anyGroups:dynamic.anyGroups,
  optionalFeatures,
  prohibitedTerms,
  booleanAst,
  seats:seatMatch?Number(seatMatch[1]):null,
  minRefundDays:refundMatch?Number(refundMatch[1]):null,
  minUptimePct:uptimeMatch?Number(uptimeMatch[1]):null,
  noHiddenFees,
  coverageYears:coverage?Number(coverage[1]):null,
  invalidReason:contradictionReasons.join(' ')||null,
  isAmbiguous,
  structured,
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
 const negRe=new RegExp(`(?:no|without|excludes?|not\\s+include|not\\s+included|does\\s+not\\s+(?:include|support)|requires\\s+upgrad(?:e|ing)\\s+(?:for|to))\\s+(?:${re.source})`,'i')
 if(negRe.test(text))return false
 // Table cell icon semantics: e.g. "SSO: ❌" / "SSO: ✕" / "SSO: Not included" vs "SSO: ✅" / "SSO: ✓"
 if(new RegExp(`\\b(?:${re.source})\\b\\s*[:·-]?\\s*(?:(?:is|are|was|currently)\\s+)*(?:unavailable|unsupported|disabled|excluded|not\\s+(?:available|offered|supported|included|enabled)|isn['’]t\\s+(?:supported|included|available))\\b`,'i').test(text))return false
 const cellNeg=new RegExp(`(?:${re.source})\\s*[:·\\-]?\\s*(?:❌|✕|✖|✗|\\bno\\b|none|not\\s+included|unavailable)`,'i')
 const cellPos=new RegExp(`(?:${re.source})\\s*[:·\\-]?\\s*(?:✅|✓|✔|\\byes\\b|included|supported)`,'i')
 if(cellNeg.test(text))return false
 if(cellPos.test(text))return true

 if(/\b(?:hipaa|baa)\b/i.test(term)&&/\bnot\s+included\b|\brequires?\s+upgrad(?:e|ing)\b/i.test(text)&&/\b(?:hipaa|baa)\b/i.test(text))return false
 if(term==='free changes'&&/\$?\d+\s*change\s+fee|non-refundable/i.test(text))return false
 if(term==='accidental liquid protection'&&/excludes?\s+accidental\s+liquid/i.test(text))return false
 if(re.test(text))return true
 return null
}

// Read the qualification adjoining each requested feature, never another sentence.
function featureTerms(term,text,currency){
 const pat=FEATURE_PATTERNS.find(([k])=>k===term)?.[1]
 const escaped=term.replace(/[.*+?^$()|[\]{}\\]/g,'\\$&')
 const re=pat||new RegExp('\\b'+escaped+'\\b','i')
 for(const clause of text.split(/[.;·\n](?!\d)/)){
  const hit=re.exec(clause)
  if(!hit)continue
  const tail=clause.slice(hit.index+hit[0].length).trim()
  if(/^(?:(?:is|will be|available|currently|:)\s*)*(?:coming soon|planned|on (?:the )?roadmap|not yet|launching|in development)/i.test(tail)||/\bcoming soon\s*[:–-]?\s*$/i.test(clause.slice(0,hit.index)))return {available:false}
  if(/^(?:is\s+)?(?:(?:available|included|supported)\s+)?(?:only (?:available |included )?(?:on|for|in|with)|requires? (?:an? )?(?:upgrade|enterprise|premium)|enterprise[- ]only)/i.test(tail))return {available:null}
  if(/^(?:(?:is|costs?|for|available for|requires?|as|:)\s*)*(?:(?:an? )?(?:additional|extra|paid|add[- ]on)|\+)/i.test(tail)||/^\s*(?:costs?|:)\s*[$€£₹]/i.test(tail)){
   const fee=tail.match(/([$€£₹])\s*(\d+(?:\.\d+)?)\s*(?:\/\s*(?:mo|month)|per month|monthly)\b/i)
   if(!fee||normalizeCurrency(fee[1])!==currency||/per (?:seat|user)/i.test(tail))return {available:null}
   return {available:true,fee:Number(fee[2])}
  }
 }
 return {}
}

export function parseOfferText(name,text){
 const curPat='(?:ca\\$|a\\$|\\$|€|£|₹|usd|eur|gbp|inr)'
 const monthlyExplicit=text.match(new RegExp(`(?:monthly\\s+billing\\s+costs|monthly(?:\\s+plan|\\s+price|\\s+rate)?\\s*(?:is|costs|:)?)\\s*(${curPat})?\\s*(\\d+(?:\\.\\d+)?)\\s*(usd|eur|gbp|inr|cad|aud)?`,'i'))
  ||text.match(new RegExp(`(${curPat})\\s*(\\d+(?:\\.\\d+)?)\\s*(usd|eur|gbp|inr|cad|aud)?\\s*(?:\\/mo|per\\s+month)?\\s*(?:\\(monthly|with\\s+monthly|billed\\s+monthly|no\\s+annual)`,'i'))
 const annualExplicit=text.match(new RegExp(`(${curPat})\\s*(\\d+(?:\\.\\d+)?)\\s*(usd|eur|gbp|inr|cad|aud)?\\s*(?:\\/mo|per\\s+month)?\\s*(?:requires\\s+annual|billed\\s+annually|annual\\s+only|with\\s+annual)`,'i'))
  ||text.match(new RegExp(`annual(?:\\s+billing)?\\s*(?:costs|is|:)?\\s*(${curPat})?\\s*(\\d+(?:\\.\\d+)?)\\s*(usd|eur|gbp|inr|cad|aud)?(?:\\s*(?:\\/mo|per\\s+month))?`,'i'))
 const freeMatch=/\bfree\b|\$\s*0\b|€\s*0\b|£\s*0\b/i.test(text)
 const headline=text.match(new RegExp(`(${curPat})\\s*(\\d+(?:\\.\\d+)?)\\s*(usd|eur|gbp|inr|cad|aud)?(?:\\s*(?:\\/mo|per\\s+month|\\/))?`,'i'))
  ||text.match(/(\d+(?:\.\d+)?)\s*(usd|eur|gbp|inr|cad|aud)(?:\s*(?:\/mo|per\s+month))?/i)

 let monthlyPrice=monthlyExplicit?Number(monthlyExplicit[2]):null
 let annualPrice=annualExplicit?Number(annualExplicit[2]):null
 let currency=normalizeCurrency(monthlyExplicit?.[1]||monthlyExplicit?.[3]||annualExplicit?.[1]||annualExplicit?.[3]||headline?.[1]||headline?.[3]||headline?.[2])
 if(headline&&/^\d/.test(headline[1]))currency=normalizeCurrency(headline[2])
 const listedPrice=headline?Number(/^\d/.test(headline[1])?headline[1]:headline[2]):(freeMatch?0:null)
 const locked=/\b(?:requires?|minimum|mandatory|subject to)\s+(?:a\s+)?(?:12[- ]months?|one[- ]year|year[- ]long|annual)\s+(?:contract|term|commitment|agreement)|\b12[- ]month\s+(?:contract|commitment)\s+required/i.test(text.replace(/\b(?:does not|doesn't|without|no)\s+require\b/gi,''))
 const annualOnly=/(?:billed\s+)?annually\s+only|annual\s+only|requires?\s+annual|annual\s+commitment\s+required|no\s+month[- ]to[- ]month/i.test(text)&&monthlyPrice===null
 if(monthlyPrice===null&&!annualOnly&&listedPrice!==null)monthlyPrice=listedPrice
 if(annualPrice===null&&annualOnly&&listedPrice!==null)annualPrice=listedPrice

 // Additional reasoning: per-seat, minimum seats, intro/renewal rates, hidden setup/onboarding fees, refund days, SLA %
 const perSeat=/(?:per\s+(?:seat|user|member)|\/(?:seat|user))/i.test(text)
 const minSeatsM=text.match(/\bmin(?:imum)?\.?\s*(?:(?:purchase|order|commitment|quantity)\s*)?(?:(?:is|of|:)\s*)?(\d+)\s*(?:seats?|users?|licenses?|members?)\b/i)
 const capacity=text.match(/\b(?:includes?|supports?|up to|maximum(?: of)?|limited to|for)\s+(\d+)\s+(?:seats?|users?|members?|licenses?)\b/i)||text.match(/\b(\d+)\s+(?:seats?|users?|members?|licenses?)\s+included\b/i)
 const extraSeat=currency==='USD'&&capacity&&/includ/i.test(capacity[0])&&!/\b(?:up to|maximum|limited to)\s+(?:of )?\d+\s+(?:seats?|users?)/i.test(text)&&text.match(/\b(?:additional|extra) (?:seats|users) cost \$(\d+(?:\.\d{1,2})?) each(?: per month)?(?=[.;·]|$)/i)
 const unlimited=/\bunlimited\s+(?:seats|users|members|licenses)\b/i.test(text)
 const introM=text.match(new RegExp(`(?:introductory|promo(?:tional)?|first\\s+\\d+\\s+months?)[^\\d$€£₹]*(${curPat})?\\s*(\\d+(?:\\.\\d+)?)`,'i'))
 const renewM=text.match(new RegExp(`(?:renews\\s+at|renewal\\s+(?:price|rate)(?:\\s+is)?|then)\\s*(${curPat})?\\s*(\\d+(?:\\.\\d+)?)`,'i'))
 const hiddenFeeM=text.match(new RegExp(`(${curPat})?\\s*(\\d+(?:\\.\\d+)?)?\\s*(?:setup|onboarding|activation)\\s+fee`,'i'))
 const refundM=text.match(/\b(\d+)[- ]day\s+(?:money[- ]back|refund)/i)
 const noRefund=text.split(/[.;\n]/).some(clause=>/\bno\s+refunds?\b|non[- ]refundable/i.test(clause)&&!/(?:add[- ]ons?|accessories)\b/i.test(clause))
 const uptimeM=text.match(/\b(\d{2,3}(?:\.\d+)?)\s*%\s*(?:uptime|sla)/i)

 const features={}
 for(const [feat] of FEATURE_PATTERNS){
  const rule=featureTerms(feat,text,currency)
  if('available' in rule){features[feat]=rule.available;continue}
  const m=matchTermInText(feat,text)
  if(m!==null)features[feat]=m
  else features[feat]=null
 }

 return {
  name,
  currency,
  rawText:text,
  monthlyPrice,
  annualPrice,
  listedPrice,
  perSeat,extraSeatPrice:extraSeat?Number(extraSeat[1]):null,seatCapacity:capacity?Number(capacity[1]):null,unlimited,
  minSeats:minSeatsM?Number(minSeatsM[1]):1,
  introPrice:introM?Number(introM[2]):null,
  renewalPrice:renewM?Number(renewM[2]):null,
  hasHiddenFee:Boolean(hiddenFeeM)||/\bextra\s+fee\b|\bsetup\s+fee\b/i.test(text),
  coverageYears:Number(text.match(/\b(\d+)[- ]years?\s+(?:limited\s+)?(?:coverage|warranty)/i)?.[1])||null,
  refundDays:noRefund?0:(refundM?Number(refundM[1]):null),
  uptimePct:uptimeM?Number(uptimeM[1]):null,
  annualRequired:annualOnly||locked,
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
 const linkedNotes=new Set(nodes.flatMap(n=>n.refs).filter(id=>map.get(id)?.kind==='note'))
 for(const n of nodes){
  // Referenced footnotes already enter through expand on their owning passage.
  if(linkedNotes.has(n.id))continue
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
 const bounds=constraints.priceBounds||null
 return candidates.map(c=>{
  const billing=constraints.billing||'monthly'
  let price=billing==='annual'?(c.annualPrice??c.listedPrice):(c.monthlyPrice??c.listedPrice)
  if(billing==='monthly'&&c.renewalPrice!=null&&(c.introPrice==null||c.monthlyPrice===c.introPrice)){
   price=c.renewalPrice
  }
  const seatCount=constraints.seats||1
  const terms=new Map((constraints.requiredFeatures||[]).map(f=>[f,featureTerms(f,c.rawText||'',c.currency)]))
  const mandatory=constraints.requiredAll||constraints.requiredFeatures||[]
  let fees=mandatory.reduce((sum,f)=>sum+(terms.get(f)?.fee||0),0)
  for(const group of constraints.anyGroups||[]){
   const options=group.anyOf.filter(f=>c.features[f]===true)
   if(options.length)fees+=Math.min(...options.map(f=>terms.get(f)?.fee||0))
  }
  const seatFees=c.extraSeatPrice!=null?Math.max(0,seatCount-c.seatCapacity)*c.extraSeatPrice:0
  const base=price!==null&&c.perSeat?+(price*Math.max(seatCount,c.minSeats||1)).toFixed(2):price
  const effectivePrice=base===null?null:+(base+fees+seatFees).toFixed(2)
  const offerCur=c.currency||'USD'
  let decision='ELIGIBLE'
  const reasons=[],remediation=[]
  if(seatFees)reasons.push('Additional seats cost '+formatMoney(seatFees,offerCur)+'/mo extra')
  if(fees)reasons.push('Required add-ons cost '+formatMoney(fees,offerCur)+'/mo extra')

  if(c.missing.length){
   decision='NEEDS_EVIDENCE'
   reasons.push('Unresolved reference: '+c.missing.join(', '))
  }else if(constraints.queryCurrency&&constraints.queryCurrency!==offerCur){
   decision='NEEDS_EVIDENCE'
   reasons.push(`Quoted in ${offerCur}, query specifies ${constraints.queryCurrency}`)
  }else if(constraints.annualProhibited&&c.annualRequired){
   decision='REJECTED'
   reasons.push('Requires annual commitment')
   remediation.push('Removing the monthly-only requirement would make it eligible.')
  }else if(billing==='monthly'&&c.annualRequired&&c.monthlyPrice===null){
   decision='REJECTED'
   reasons.push('Annual billing only')
   remediation.push('Switch billing mode to annual to qualify.')
  }

  if(decision==='ELIGIBLE'&&constraints.seats&&c.minSeats>constraints.seats){
   decision='REJECTED'
   reasons.push(`Minimum ${c.minSeats} seats required (requested ${constraints.seats})`)
  }
  if(decision==='ELIGIBLE'&&constraints.seats){
   if(c.extraSeatPrice==null&&c.seatCapacity!=null&&constraints.seats>c.seatCapacity){
    decision='REJECTED'
    reasons.push('Only '+c.seatCapacity+' seats supported')
   }else if(!c.perSeat&&!c.unlimited&&c.seatCapacity==null){
    decision='NEEDS_EVIDENCE'
    reasons.push('No capacity evidence for '+constraints.seats+' seats')
   }
  }
  if(decision==='ELIGIBLE'&&constraints.noHiddenFees&&c.hasHiddenFee){
   decision='REJECTED'
   reasons.push('Includes setup/activation fee')
  }
  if(decision==='ELIGIBLE'&&constraints.coverageYears){
   if(!c.coverageYears){decision='NEEDS_EVIDENCE';reasons.push('Coverage term unknown')}
   else if(c.coverageYears<constraints.coverageYears){decision='REJECTED';reasons.push('Coverage is only '+c.coverageYears+' years')}
  }
  if(decision==='ELIGIBLE'&&constraints.minRefundDays!==null&&constraints.minRefundDays!==undefined){
   if(c.refundDays===null){decision='NEEDS_EVIDENCE';reasons.push('Missing refund window evidence')}
   else if(c.refundDays<constraints.minRefundDays){decision='REJECTED';reasons.push(`${c.refundDays}-day refund is below ${constraints.minRefundDays}-day requirement`)}
  }
  if(decision==='ELIGIBLE'&&constraints.minUptimePct!==null&&constraints.minUptimePct!==undefined){
   if(c.uptimePct===null){decision='NEEDS_EVIDENCE';reasons.push('Missing SLA uptime evidence')}
   else if(c.uptimePct<constraints.minUptimePct){decision='REJECTED';reasons.push(`${c.uptimePct}% uptime is below ${constraints.minUptimePct}% requirement`)}
  }

  const activeThreshold=bounds?.max??constraints.maxPrice
  if(decision==='ELIGIBLE'){
   if(effectivePrice===null&&(activeThreshold!==null||bounds?.min!==null||bounds?.eq!==null)){
    decision='NEEDS_EVIDENCE'
    reasons.push('No '+billing+' price found')
   }else if(effectivePrice!==null&&(activeThreshold!==null||bounds?.min!==null||bounds?.eq!==null)&&!comparePrice(effectivePrice,activeThreshold,op,bounds)){
    decision=(op==='lt'||op==='lte'||op==='between'||op==='eq')?'OVER_BUDGET':'REJECTED'
    const money=formatMoney(effectivePrice,offerCur)
    if(bounds?.eq!==null&&bounds?.eq!==undefined)reasons.push(`${money}/mo does not equal ${formatMoney(bounds.eq,offerCur)}/mo`)
    else if(bounds?.min!==null&&bounds?.max!==null)reasons.push(`${money}/mo is outside range (${formatMoney(bounds.min,offerCur)}–${formatMoney(bounds.max,offerCur)}/mo)`)
    else{
     const cap=formatMoney(activeThreshold,offerCur)
     reasons.push(
      op==='lt'?`${money}/mo is not strictly under ${cap}/mo`
       :op==='gt'?`${money}/mo is not above ${cap}/mo`
       :op==='gte'?`${money}/mo is below minimum ${cap}/mo`
       :`${money}/mo exceeds ${cap}/mo`
     )
    }
   }
  }

  const featureMap={...c.features}
  const lookupFeature=term=>{
   let has=Object.prototype.hasOwnProperty.call(featureMap,term)?featureMap[term]:matchTermInText(term,c.rawText||'')
   const rule=terms.get(term)
   if(rule&&'available' in rule)has=rule.available
   featureMap[term]=has
   return has
  }
  for(const grp of constraints.anyGroups||[]){
   const res=evalBooleanCondition(grp,lookupFeature)
   if(res===false){
    if(decision==='ELIGIBLE')decision='REJECTED'
    reasons.push('Does not satisfy any of: '+grp.anyOf.join(' OR '))
   }else if(res===null&&decision==='ELIGIBLE'){
    decision='NEEDS_EVIDENCE'
    reasons.push('Missing evidence for any of: '+grp.anyOf.join(' OR '))
   }
  }
  for(const feat of (constraints.requiredAll||constraints.requiredFeatures||[])){
   const has=lookupFeature(feat)
   if(has===false){
    if(decision==='ELIGIBLE'||(decision==='NEEDS_EVIDENCE'&&!c.missing.length))decision='REJECTED'
    reasons.push('Does not include '+feat)
   }else if(has===null&&decision==='ELIGIBLE'){
    decision='NEEDS_EVIDENCE'
    reasons.push('Missing evidence for '+feat)
   }
  }
  for(const banned of constraints.prohibitedTerms||[]){
   if(lookupFeature(banned)===true){
    if(decision==='ELIGIBLE')decision='REJECTED'
    reasons.push('Includes prohibited term: '+banned)
   }
  }

  const conditionChecks=[]
  const check=(label,value)=>conditionChecks.push({label,met:value===true})
  if(activeThreshold!=null||bounds?.min!=null||bounds?.eq!=null)check('Price',effectivePrice!=null&&(!constraints.queryCurrency||offerCur===constraints.queryCurrency)&&comparePrice(effectivePrice,activeThreshold,op,bounds))
  for(const f of mandatory)check(f,lookupFeature(f))
  for(const group of constraints.anyGroups||[])check(group.anyOf.join(' or '),evalBooleanCondition(group,lookupFeature))
  for(const f of constraints.prohibitedTerms||[])check('Exclude '+f,lookupFeature(f)===false)
  if(constraints.annualProhibited)check('Monthly option',!c.annualRequired&&c.monthlyPrice!=null)
  if(constraints.seats)check('Seats',!(c.minSeats>seatCount)&&(c.seatCapacity!=null?c.extraSeatPrice!=null||c.seatCapacity>=seatCount:!!(c.perSeat||c.unlimited)))
  if(constraints.noHiddenFees)check('No setup fee',!c.hasHiddenFee&&/no (?:setup|activation|hidden) fees?/i.test(c.rawText))
  for(const [label,value,min] of [['Coverage',c.coverageYears,constraints.coverageYears],['Refund',c.refundDays,constraints.minRefundDays],['Uptime',c.uptimePct,constraints.minUptimePct]])if(min!=null)check(label,value!=null&&value>=min)
  const optionalMatched=(constraints.optionalFeatures||[]).filter(f=>lookupFeature(f)===true).length

  return {
   name:c.name,
   currency:offerCur,
   price:effectivePrice,
   unitPrice:price,addOnMonthly:fees,conditionChecks,verifiedCount:conditionChecks.filter(x=>x.met).length,totalConditions:conditionChecks.length,
   annualRequired:c.annualRequired,
   perSeat:c.perSeat,
   minSeats:c.minSeats,
   monthlyPrice:c.monthlyPrice,
   annualPrice:c.annualPrice,
   renewalPrice:c.renewalPrice,
   refundDays:c.refundDays,
   uptimePct:c.uptimePct,
   hasMonthly:c.hasMonthlyOption,
   optionalMatched,
   exceptions:c.exceptions||[],
   remediation,
   features:featureMap,
   decision,
   reason:reasons.join('; ')||'Satisfies all conditions',
   evidenceIds:c.evidence.map(e=>e.id)
  }
 })
}
