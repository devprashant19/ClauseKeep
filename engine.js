import {parse,rank,expand} from './indexer.js'
import {getEncoding} from 'js-tiktoken'
import {createHash} from 'node:crypto'

const encoder=getEncoding('cl100k_base')
export const tokens=x=>encoder.encode(typeof x==='string'?x:JSON.stringify(x),[],[]).length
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

function checkViteNode(version,text){
 const req=text.match(/requires Node\.js ([0-9.]+)\+,\s*([0-9.]+)\+/i)
 if(!req)return null
 if(!version)return {status:'NEEDS_CONTEXT',reason:'Which Node.js version is your environment running (Vite 7 requires '+req[1]+'+ or '+req[2]+'+)?'}
 const match=/^v?(\d+)\.(\d+)(?:\.(\d+))?$/i.exec(version)
 if(!match)return {status:'NEEDS_CONTEXT',reason:'Provide a numeric Node.js version like 20.19.0 or 22.15.1.'}
 const floors=req.slice(1).map(s=>s.split('.').map(Number))
 if(floors.some(x=>x.length!==2||x.some(n=>!Number.isSafeInteger(n)))||floors[0][0]>=floors[1][0])return null
 const [maj,min]=match.slice(1).map(Number)
 const [[first,firstMinor],[last,lastMinor]]=floors
 const ok=(maj===first&&min>=firstMinor)||(maj===last&&min>=lastMinor)||maj>last
 return ok
  ?{status:'SUPPORTED',reason:'Node.js '+version+' satisfies Vite 7 requirements ('+req[1]+'+ or '+req[2]+'+).'}
  :{status:'UNSUPPORTED',reason:'Node.js '+version+' does not meet Vite 7 requirements ('+req[1]+'+ or '+req[2]+'+).'}
}

export function evaluate({query,budget=512,limit=10,billing='monthly',change='normal',ownership='unknown',planTier='unknown',runtimeVersion=''},doc={}){
 const html=doc.html??catalog(change),source=doc.url||'fixture:Northstar/'+change
 const nodes=parse(html),ranked=rank(nodes,query)
 const wall=doc.html?isInaccessiblePage(nodes,html):false
 const plan=doc.html?null:plans.find(([name])=>query.toLowerCase().split(/\W+/).includes(name.toLowerCase()))
 let top=wall?null:(plan?nodes.find(n=>n.text.startsWith(plan[0]+' costs')):ranked[0])
 let {bundle,missing}=expand(nodes,top?.id)
 const conflicts=plan?nodes.filter(n=>n.text.startsWith(plan[0]+' monthly billing costs')):[]
 if(top&&!plan&&!missing.length&&tokens({source,evidence:bundle})>budget){
  for(const alt of ranked.slice(1,5)){
   const next=expand(nodes,alt.id)
   if(!next.missing.length&&tokens({source,evidence:next.bundle})<=budget){
    top=alt;bundle=next.bundle;missing=next.missing;break
   }
  }
 }
 const evidence=[...bundle,...conflicts]
 const packet={source,evidence},minimum=tokens(packet)
 const fingerprint=createHash('sha256').update(JSON.stringify(evidence.map(n=>n.text))).digest('hex').slice(0,16)
 const safetyWarnings=detectSafetyWarnings(evidence)
 let rate=null,status='INSUFFICIENT_EVIDENCE',reason=wall?'Source page appears empty or gated behind login/JavaScript.':'No matching passage with the required support.',price=null

 if(top&&missing.length){
  reason='A required reference could not be resolved: '+missing.join(', ')
 }else if(top&&minimum>budget){
  status='BUDGET_TOO_SMALL'
  reason='Increase the evidence budget to '+minimum+' tokens.'
 }else if(top&&doc.html){
  status='REVIEW'
  reason='Ranked source passages only. Check applicability before acting.'
  const rates=top.text.match(/^The rate limit for GITHUB_TOKEN is ([0-9,]+) requests per hour per repository\.\s+For requests to resources that belong to a GitHub Enterprise Cloud account, the limit is ([0-9,]+) requests per hour per repository\.$/i)
  if(rates&&source.startsWith('https://docs.github.com/')&&/github_token/i.test(query)){
   if(ownership==='unknown'){
    status='NEEDS_CONTEXT'
    reason='Do the requested resources belong to a GitHub Enterprise Cloud account?'
   }else{
    const enterprise=ownership==='enterprise'
    rate=Number(rates[enterprise?2:1].replaceAll(',',''))
    status='SUPPORTED'
    reason=rate.toLocaleString('en-US')+' requests/hour per repository for '+(enterprise?'Enterprise Cloud resources.':'standard resources.')
   }
  }else if(source.startsWith('https://developers.cloudflare.com/workers/platform/limits')&&/cpu/i.test(query)){
   const row=bundle.find(n=>n.kind==='cell'&&/^CPU time per HTTP request$/i.test(n.text))
   const scoped=label=>bundle.find(n=>n.kind==='cell'&&n.refs.includes(row?.id)&&
    bundle.some(h=>h.kind==='header'&&h.text===label&&n.refs.includes(h.id)))
   const freeCell=scoped('Workers Free'),paidCell=scoped('Workers Paid')
   if(freeCell&&paidCell&&/http/i.test(query)&&!/(cron|scheduled)/i.test(query)){
    if(planTier==='unknown'){
     status='NEEDS_CONTEXT'
     reason='Are you running on Cloudflare Workers Free or Workers Paid?'
    }else if(planTier==='free'){
     status='SUPPORTED'
     reason='Workers Free CPU time limit: '+freeCell.text+' per HTTP request.'
    }else{
     status='SUPPORTED'
     reason='Workers Paid CPU time limit: '+paidCell.text+' per HTTP request.'
    }
   }
  }else if(source.startsWith('https://vite.dev/blog/announcing-vite7')&&/node/i.test(query)){
   const viteCheck=checkViteNode(runtimeVersion,top.text)
   if(viteCheck){
    status=viteCheck.status
    reason=viteCheck.reason
   }
  }
 }else if(plan&&top){
  const note=bundle.find(n=>n.kind==='note')?.text||''
  const realConflict=conflicts.some(c=>areClaimsContradictory(note.replace(/^\*[^.]*\.\s*/,''),c.text))
  if(realConflict||conflicts.length){
   status='CONFLICT'
   reason='Two different monthly rates appear for the same plan.'
  }else if(billing==='unknown'){
   status='NEEDS_CONTEXT'
   reason='Can you commit to annual billing?'
  }else{
   const value=note.match(billing==='monthly'?/Monthly billing costs \$(\d+)/:/\$(\d+) requires annual/)
   if(value){
    price=Number(value[1])
    status=price<=limit?'MATCH':'EXCEEDS_LIMIT'
    reason='$'+price+'/mo '+(billing==='monthly'?'with monthly billing':'billed annually ($'+price*12+' upfront)')+' is '+(price<=limit?'within':'above')+' your $'+limit+'/mo limit.'
   }
  }
 }else if(top){
  status='NEEDS_CONTEXT'
  reason='Specify a Northstar plan in the query.'
 }

 const result={status,reason,price,rate,minimum,budget,source,fingerprint,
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
   fetched:doc.fetched
  }
 }
}
