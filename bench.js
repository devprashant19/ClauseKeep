import {evaluate,tokens} from './engine.js'

export function benchmark(budget=256){
 const cases=[]
 for(const [name,a,m] of [['Starter',9,15],['Studio',18,24],['Scale',39,55],['Launch',6,11],['Creator',13,19],['Agency',65,80],['Solo',4,7],['Team',29,45]]){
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
   full:r.trace.fullTokens,
   ms:+(performance.now()-t).toFixed(2)
  }
 })

 const completeCorrect=rows.slice(0,26).filter(r=>r.correct).length
 const refusalCorrect=rows.slice(26).filter(r=>r.correct).length
 const avgPacketTokens=Math.round(rows.reduce((s,r)=>s+r.required,0)/rows.length)
 const avgFullTokens=Math.round(rows.reduce((s,r)=>s+r.full,0)/rows.length)
 const tokenSavingsPct=Math.round((1-avgPacketTokens/avgFullTokens)*100)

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
   avgPacketTokens,
   avgFullTokens,
   tokenSavingsPct
  }
 }
}
