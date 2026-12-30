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

export function interpretQuery(query,opts={}){
 const q=String(query||'')
 const knownPlans=(opts.knownPlans||['Starter','Studio','Scale','Launch','Creator','Agency','Solo','Team'])
 const tokens=q.toLowerCase().split(/[^a-z0-9.]+/).filter(Boolean)
 const plansMentioned=knownPlans.filter(p=>tokens.includes(p.toLowerCase()))

 const priceMatch=q.match(/(?:under|below|less than|at most|max(?:imum)?|within|<=?|budget(?:\s+of)?|for)\s*\$\s*(\d+(?:\.\d+)?)/i)
  ||q.match(/\$\s*(\d+(?:\.\d+)?)\s*(?:or less|max|limit)/i)
 const queryMaxPrice=priceMatch?Number(priceMatch[1]):null
 const maxPrice=opts.limitExplicit?opts.limit:(queryMaxPrice??opts.limit??null)

 const annualProhibited=/(?:doesn['’]?t|does not|don['’]?t|do not|no|without|avoid)\s+(?:require\s+)?annual|month[- ]to[- ]month\s+only/i.test(q)
 const queryAnnual=/\b(?:paid|billed|pay|commit(?:ted)?)\s+annually\b|\bannual(?:ly)?\s+(?:billing|plan|commitment)\b|\byearly\b/i.test(q)
 const queryMonthly=/\bmonthly\b|\bper\s+month\b/i.test(q)
 let billing=opts.billing||'monthly'
 if(!opts.billingExplicit){
  if(annualProhibited)billing='monthly'
  else if(queryAnnual)billing='annual'
  else if(queryMonthly&&!opts.billing)billing='monthly'
 }

 const requiredFeatures=FEATURE_PATTERNS.filter(([,re])=>re.test(q)).map(([name])=>name)

 const viteMatch=q.match(/\bvite\s*(\d+)/i)
 const nodeMatch=q.match(/\bnode(?:\.js)?\s*(?:v(?:ersion)?\s*)?(\d+(?:\.\d+)*)/i)
 const softwarePin=viteMatch||nodeMatch?{
  viteMajor:viteMatch?Number(viteMatch[1]):null,
  nodeVersion:opts.runtimeVersion||(nodeMatch?nodeMatch[1]:'')
 }:null

 const isCompare=/\b(compare|versus|vs\.?|difference between)\b/i.test(q)||plansMentioned.length>=2
 const isFilter=/\b(which|what|find|list|show|any)\b.*\b(plans?|providers?|tiers?|options?|hosting)\b/i.test(q)||(queryMaxPrice!==null&&!plansMentioned.length&&requiredFeatures.length>0)
 const isFeatureCheck=/\b(include|includes|have|has|support|supports|offer|offers|come with|feature)\b/i.test(q)&&requiredFeatures.length>0&&!isFilter

 let intent='lookup'
 if(softwarePin&&(viteMatch||/vite/i.test(q)))intent='version_check'
 else if(isCompare)intent='compare'
 else if(isFilter)intent='filter'
 else if(isFeatureCheck)intent='feature_check'

 return {
  intent,
  plansMentioned,
  maxPrice,
  queryMaxPrice,
  billing,
  annualProhibited,
  requiredFeatures,
  softwarePin
 }
}

function parseOfferText(name,text){
 const monthlyExplicit=text.match(/(?:monthly\s+billing\s+costs|monthly(?:\s+plan|\s+price|\s+rate)?\s*(?:is|costs|:)?)\s*\$\s*(\d+(?:\.\d+)?)/i)
  ||text.match(/\$\s*(\d+(?:\.\d+)?)\s*(?:\/mo|per\s+month)\s*(?:\(monthly|with\s+monthly|billed\s+monthly|no\s+annual)/i)
 const annualExplicit=text.match(/\$\s*(\d+(?:\.\d+)?)\s*(?:\/mo|per\s+month)?\s*(?:requires\s+annual|billed\s+annually|annual\s+only|with\s+annual)/i)
  ||text.match(/annual(?:\s+billing)?\s*(?:costs|is|:)?\s*\$\s*(\d+(?:\.\d+)?)(?:\s*(?:\/mo|per\s+month))?/i)
 const freeMatch=/\bfree\b|\$\s*0\b/i.test(text)
 const headline=text.match(/\$\s*(\d+(?:\.\d+)?)\s*(?:\/mo|per\s+month)?/i)

 let monthlyPrice=monthlyExplicit?Number(monthlyExplicit[1]):null
 let annualPrice=annualExplicit?Number(annualExplicit[1]):null
 const listedPrice=headline?Number(headline[1]):(freeMatch?0:null)
 const annualOnly=/(?:billed\s+)?annually\s+only|annual\s+only|requires?\s+annual|annual\s+commitment\s+required|no\s+month[- ]to[- ]month/i.test(text)&&monthlyPrice===null
 if(monthlyPrice===null&&!annualOnly&&listedPrice!==null)monthlyPrice=listedPrice
 if(annualPrice===null&&annualOnly&&listedPrice!==null)annualPrice=listedPrice

 const features={}
 for(const [feat,re] of FEATURE_PATTERNS){
  const neg=new RegExp('(?:no|without|excludes?|not\\s+include)\\s+(?:'+re.source+')','i')
  if(neg.test(text))features[feat]=false
  else if(re.test(text))features[feat]=true
  else if(/\bincludes\b/i.test(text))features[feat]=false
  else features[feat]=null
 }

 return {
  name,
  monthlyPrice,
  annualPrice,
  listedPrice,
  annualRequired:annualOnly,
  hasMonthlyOption:monthlyPrice!==null&&!annualOnly,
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
  if(/\$|\bfree\b|\bmonthly\b|\bannual\b|\bsso\b|\bssl\b|\bdomain\b/i.test(combined)){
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
   const combined=r.bundle.map(b=>{
    const hdr=b.refs.map(id=>map.get(id)).find(x=>x?.kind==='header')
    return hdr?`${hdr.text}: ${b.text}`:b.text
   }).join(' · ')
   if(/\$|\bfree\b|\bmonthly\b|\bannual\b/i.test(combined)){
    candidates.push({
     ...parseOfferText(first.text,combined),
     evidence:r.bundle,
     missing:r.missing
    })
   }
  }
 }

 return candidates
}

export function evaluateConditionalOffers(candidates,constraints){
 return candidates.map(c=>{
  const billing=constraints.billing||'monthly'
  const price=billing==='annual'?(c.annualPrice??c.listedPrice):(c.monthlyPrice??c.listedPrice)
  let decision='ELIGIBLE'
  const reasons=[]

  if(c.missing.length){
   decision='NEEDS_EVIDENCE'
   reasons.push('Unresolved reference: '+c.missing.join(', '))
  }else if(constraints.annualProhibited&&c.annualRequired){
   decision='REJECTED'
   reasons.push('Requires annual commitment')
  }else if(billing==='monthly'&&c.annualRequired&&c.monthlyPrice===null){
   decision='REJECTED'
   reasons.push('Annual billing only')
  }

  if(decision==='ELIGIBLE'){
   if(price===null){
    decision='NEEDS_EVIDENCE'
    reasons.push('No '+billing+' price found')
   }else if(constraints.maxPrice!==null&&price>constraints.maxPrice){
    decision='OVER_BUDGET'
    reasons.push('$'+price+'/mo exceeds $'+constraints.maxPrice+'/mo')
   }
  }

  for(const feat of constraints.requiredFeatures||[]){
   const has=c.features[feat]
   if(has===false){
    if(decision==='ELIGIBLE')decision='REJECTED'
    reasons.push('Does not include '+feat)
   }else if(has===null&&decision==='ELIGIBLE'){
    decision='NEEDS_EVIDENCE'
    reasons.push('Missing evidence for '+feat)
   }
  }

  return {
   name:c.name,
   price,
   monthlyPrice:c.monthlyPrice,
   annualPrice:c.annualPrice,
   hasMonthly:c.hasMonthlyOption,
   features:c.features,
   decision,
   reason:reasons.join('; ')||'Satisfies all conditions',
   evidenceIds:c.evidence.map(e=>e.id)
  }
 })
}
