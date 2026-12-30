const PRECEDENCE={official:4,help_center:3,blog:2,third_party:1}

export function parseStructuredClaim(entry){
 const text=String(entry?.text||'')
 const source=entry?.source||'Unknown'
 const sourceType=entry?.sourceType||(/official|docs\./i.test(source)?'official':/help|support/i.test(source)?'help_center':/blog|promo/i.test(source)?'blog':'third_party')
 const amt=text.match(/\$\s*(\d+(?:\.\d+)?)/)
 const amount=amt?Number(amt[1]):null
 const period=/(?:no|without|not)\s+annual/i.test(text)?'monthly':/annual|yearly|upfront/i.test(text)?'annual':/monthly|per\s+month|\/mo/i.test(text)?'monthly':'unspecified'
 const outdated=/outdated|expired|promo|legacy|2023|2024/i.test(text)||sourceType==='blog'&&/promo|discount|limited time/i.test(text)
 const unverified=/unverified|unofficial|rumor|comparison/i.test(text)||sourceType==='third_party'
 const subjectMatch=text.match(/^([A-Z][a-z]+)\b/)
 return {
  source,
  sourceType,
  precedence:PRECEDENCE[sourceType]||1,
  subject:entry?.subject||(subjectMatch?subjectMatch[1]:'Offer'),
  amount,
  period,
  outdated,
  unverified,
  text
 }
}

export function analyzeContradictions(entries){
 const claims=entries.map(parseStructuredClaim)
 const relations=[]
 const conflicts=[]

 for(let i=0;i<claims.length;i++){
  for(let j=i+1;j<claims.length;j++){
   const a=claims[i],b=claims[j]
   if(a.amount===null||b.amount===null)continue
   if(a.outdated||b.outdated){
    relations.push({
     from:a.source,to:b.source,type:'OUTDATED_PROMO',
     explanation:(a.outdated?a.source:b.source)+' reflects an outdated promotion superseded by current official terms.'
    })
    continue
   }
   if(a.unverified||b.unverified){
    relations.push({
     from:a.source,to:b.source,type:'UNVERIFIED_EXTERNAL',
     explanation:(a.unverified?a.source:b.source)+' is an unverified third-party claim and yields to primary documentation.'
    })
    continue
   }
   if(a.period!=='unspecified'&&b.period!=='unspecified'&&a.period!==b.period){
    relations.push({
     from:a.source,to:b.source,type:'COMPATIBLE_DIFFERENT_PERIOD',
     explanation:`$${a.amount}/mo (${a.period}) and $${b.amount}/mo (${b.period}) are compatible because they apply to different billing schedules.`
    })
    continue
   }
   if(a.amount!==b.amount){
    const rel={
     from:a.source,to:b.source,type:'DIRECT_CONFLICT',
     explanation:`Conflicting ${a.period==='unspecified'?'rates':a.period+' rates'} ($${a.amount} vs $${b.amount}) between ${a.source} and ${b.source}.`
    }
    relations.push(rel)
    conflicts.push(rel)
   }
  }
 }

 const explanations=relations.map(r=>r.explanation)
 return {
  claims:claims.sort((a,b)=>b.precedence-a.precedence),
  relations,
  conflicts,
  hasConflict:conflicts.length>0,
  summary:explanations.join(' ')||'All extracted claims are mutually consistent.'
 }
}

export const DEFAULT_CONFLICT_SCENARIO=[
 {source:'Official pricing',sourceType:'official',text:'Starter costs $9/month with annual billing ($108 upfront).'},
 {source:'Help center',sourceType:'help_center',text:'Starter monthly billing costs $15/month without annual commitment.'},
 {source:'Blog article',sourceType:'blog',text:'Starter promo $7/month (outdated promotion, expired).'},
 {source:'Comparison website',sourceType:'third_party',text:'Starter listed at $10/month (unverified third-party summary).'}
]

export function buildTrustReport({evidence=[],missing=[],conflicts=[],safetyWarnings=[],sources=[],fetched=null,constraints={},status='REVIEW'}){
 const contextNodes=evidence.filter(n=>n.kind!=='passage'||n!==evidence[0])
 const totalRefs=evidence.reduce((s,n)=>s+(n.refs?.length||0),0)
 const resolvedCount=Math.max(0,totalRefs-missing.length)
 const distinctOrigins=new Set(
  sources.length?sources.filter(s=>s.ok!==false).map(s=>s.url||s.site):['controlled-fixture']
 )
 const condTotal=(constraints.requiredFeatures?.length||0)+(constraints.maxPrice!==null&&constraints.maxPrice!==undefined?1:0)+(constraints.billing?1:0)
 const condMet=status==='MATCH'||status==='SUPPORTED'?condTotal:status==='NEEDS_CONTEXT'||status==='INSUFFICIENT_EVIDENCE'?Math.max(0,condTotal-1):condTotal
 return {
  citationsRecovered:contextNodes.length,
  resolvedReferences:{resolved:resolvedCount,total:Math.max(resolvedCount,totalRefs)},
  independentSources:distinctOrigins.size,
  unresolvedConflicts:conflicts.length,
  conditionsSatisfied:{met:condMet,total:Math.max(1,condTotal)},
  sourceFreshness:fetched||'controlled-snapshot',
  safetyStatus:safetyWarnings.length?'flagged':'clean',
  safetyWarningsCount:safetyWarnings.length,
  missingItems:missing
 }
}
