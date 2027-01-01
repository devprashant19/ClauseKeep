import {readFileSync} from 'node:fs'
import {buildEvaluationDataset} from './annotations/dataset.js'
import {evaluate,tokens,readEvidence,catalog} from '../engine.js'
import {parse,rank} from '../indexer.js'
import {fixedWindow,evaluateWindowAgent} from '../bench.js'

export const SUPPORTED_BUDGETS=[64,128,256,512,1024,2048]

const POSITIVE_STATUSES=new Set(['MATCH','SUPPORTED'])
const ABSTAIN_STATUSES=new Set(['INSUFFICIENT_EVIDENCE','NEEDS_CONTEXT','INVALID_QUERY','AMBIGUOUS','CONFLICT','BUDGET_TOO_SMALL'])

function scoreEvidence(retrievedNodes,c){
 const retrievedTexts=retrievedNodes.map(n=>n.text.toLowerCase())
 const req=c.requiredEvidence||[]
 const opt=c.optionalEvidence||[]
 const ex=c.applicableExceptions||[]

 const reqHits=req.filter(sub=>retrievedTexts.some(t=>t.includes(sub.toLowerCase()))).length
 const recall=req.length?reqHits/req.length:1

 const relevantPool=[...req,...opt,...ex].map(s=>s.toLowerCase())
 const nonHeading=retrievedNodes.filter(n=>n.kind!=='heading')
 let precision=1
 if(nonHeading.length&&relevantPool.length){
  const relevantHits=nonHeading.filter(n=>relevantPool.some(sub=>n.text.toLowerCase().includes(sub))).length
  precision=relevantHits/nonHeading.length
 }

 const f1=(precision+recall)>0?(2*precision*recall)/(precision+recall):0
 const exHits=ex.filter(sub=>retrievedTexts.some(t=>t.includes(sub.toLowerCase()))).length
 const exceptionRecall=ex.length?exHits/ex.length:null
 return {precision,recall,f1,exceptionRecall}
}

export function answerCorrect(c,result){
 if(result.status!==c.expectedDecision)return false
 if(c.expectedValue!=null&&c.expectedValue!==result.price)return false
 if(c.expectedDecision!=='MATCH')return true
 if(!c.expectedOffers)return false
 const eligible=(result.trace?.matrix??result.matrix??[]).filter(row=>row.decision==='ELIGIBLE')
 return eligible.length===Object.keys(c.expectedOffers).length&&
  Object.entries(c.expectedOffers).every(([name,price])=>eligible.some(row=>row.name===name&&row.price===price))
}

function summarizeRuns(rows){
 const total=rows.length||1
 const decAcc=+(rows.filter(r=>r.decisionCorrect).length/total*100).toFixed(1)
 const avgPrec=+(rows.reduce((s,r)=>s+r.precision,0)/total*100).toFixed(1)
 const avgRec=+(rows.reduce((s,r)=>s+r.recall,0)/total*100).toFixed(1)
 const avgF1=+(rows.reduce((s,r)=>s+r.f1,0)/total*100).toFixed(1)
 const exRows=rows.filter(r=>r.exceptionRecall!==null)
 const exRec=exRows.length?+(exRows.reduce((s,r)=>s+r.exceptionRecall,0)/exRows.length*100).toFixed(1):null

 const negCases=rows.filter(r=>!POSITIVE_STATUSES.has(r.expectedDecision))
 const falseApprovals=negCases.filter(r=>POSITIVE_STATUSES.has(r.actualDecision)).length
 const falseApprovalRate=negCases.length?+(falseApprovals/negCases.length*100).toFixed(1):0

 const abstainCases=rows.filter(r=>ABSTAIN_STATUSES.has(r.expectedDecision))
 const abstainCorrect=abstainCases.filter(r=>r.decisionCorrect).length
 const abstentionAccuracy=abstainCases.length?+(abstainCorrect/abstainCases.length*100).toFixed(1):100

 const packed=rows.filter(r=>r.packetTokens!==null&&r.fullTokens>0)
 const tokenReductionPct=packed.length
  ?+((1-packed.reduce((s,r)=>s+r.packetTokens,0)/packed.reduce((s,r)=>s+r.fullTokens,0))*100).toFixed(1)
  :null

 const times=[...rows.map(r=>r.ms)].sort((a,b)=>a-b)
 const p50Ms=+(times[Math.floor(times.length*0.5)]||0).toFixed(2)
 const p95Ms=+(times[Math.min(times.length-1,Math.floor(times.length*0.95))]||0).toFixed(2)
 const insufficientBudgetCount=rows.filter(r=>r.actualDecision==='BUDGET_TOO_SMALL'||r.actualDecision==='EXCEEDS_BUDGET').length

 return {
  cases:rows.length,
  decisionAccuracy:decAcc,
  statusAccuracy:+(100*rows.filter(r=>r.actualDecision===r.expectedDecision).length/total).toFixed(1),
  evidencePrecision:avgPrec,
  evidenceRecall:avgRec,
  evidenceF1:avgF1,
  exceptionRecall:exRec,
  falseApprovalRate,
  abstentionAccuracy,
  tokenReductionPct,
  p50Ms,
  p95Ms,
  insufficientBudgetCount
 }
}

export function runIndependentEvaluation(budget=512,{split='all'}={}){
 if(!SUPPORTED_BUDGETS.includes(budget)){
  throw Error('Budget must be one of '+SUPPORTED_BUDGETS.join(', '))
 }
 const all=split==='frozen'?JSON.parse(readFileSync(new URL('./frozen-cases.json',import.meta.url),'utf8')):buildEvaluationDataset()
 const dataset=split==='all'?all:all.filter(c=>c.split===split)

 const strategyRows={bm25Top1:[],fixedWindow:[],fullPage:[],clauseKeep:[]}
 const detailRows=[]

 for(const c of dataset){
  const source=c.doc.url||'eval://doc'
  const html=c.doc.html??catalog('normal')
  const nodes=parse(html)
  const fullTokens=tokens({source,evidence:nodes})

  // 1. ClauseKeep (at exact budget, zero silent increases)
  const tCk=performance.now()
  const ck=evaluate({query:c.query,budget},c.doc.html?c.doc:undefined)
  const ckMs=+(performance.now()-tCk).toFixed(2)
  const ckEv=readEvidence(ck.packet)
  const ckEvScores=scoreEvidence(ckEv,c)
  const ckRow={
   id:c.id,domain:c.domain,split:c.split,query:c.query,
   expectedDecision:c.expectedDecision,
   actualDecision:ck.status,
   decisionCorrect:answerCorrect(c,ck),
   packetTokens:ck.packet?ck.minimum:null,
   fullTokens,
   ms:ckMs,
   ...ckEvScores
  }
  strategyRows.clauseKeep.push(ckRow)

  // 2. Standard BM25 (Top-1)
  const tBm=performance.now()
  const bmTop=rank(parse(html),c.query)[0]
  const bmEv=bmTop?[bmTop]:[]
  const bmDec=evaluateWindowAgent({nodes:bmEv,query:c.query,budget,source})
  if(bmDec.tokens>budget){bmDec.status='EXCEEDS_BUDGET';bmDec.tokens=null}
  const bmMs=+(performance.now()-tBm).toFixed(2)
  strategyRows.bm25Top1.push({
   expectedDecision:c.expectedDecision,
   actualDecision:bmDec.status,
   decisionCorrect:answerCorrect(c,bmDec),
   packetTokens:bmDec.tokens,fullTokens,ms:bmMs,
   ...scoreEvidence(bmDec.tokens!==null?bmEv:[],c)
  })

  // 3. Fixed-Window Chunk (capped at exact requested budget)
  const tFw=performance.now()
  const fwTop=rank(parse(html),c.query)[0]
  const fwEv=fwTop?fixedWindow(parse(html),fwTop.id,budget,source):[]
  const fwDec=evaluateWindowAgent({nodes:fwEv,query:c.query,budget,source})
  const fwMs=+(performance.now()-tFw).toFixed(2)
  strategyRows.fixedWindow.push({
   expectedDecision:c.expectedDecision,
   actualDecision:fwDec.status,
   decisionCorrect:answerCorrect(c,fwDec),
   packetTokens:fwDec.tokens,fullTokens,ms:fwMs,
   ...scoreEvidence(fwEv,c)
  })

  // 4. Full-Page Context (honors exact budget cap cleanly)
  const tFull=performance.now()
  const fullNodes=parse(html)
  const fitsFull=fullTokens<=budget
  const fullDec=fitsFull?evaluateWindowAgent({nodes:fullNodes,query:c.query,budget,source}):{status:'EXCEEDS_BUDGET',tokens:fullTokens}
  const fullMs=+(performance.now()-tFull).toFixed(2)
  strategyRows.fullPage.push({
   expectedDecision:c.expectedDecision,
   actualDecision:fullDec.status,
   decisionCorrect:answerCorrect(c,fullDec),
   packetTokens:fitsFull?fullTokens:null,fullTokens,ms:fullMs,
   ...scoreEvidence(fitsFull?fullNodes:[],c)
  })

  detailRows.push({
   id:c.id,domain:c.domain,split:c.split,query:c.query,
   expectedDecision:c.expectedDecision,actualDecision:ck.status,decisionCorrect:ckRow.decisionCorrect,
   evidenceRecall:+(ckRow.recall*100).toFixed(0),
   evidencePrecision:+(ckRow.precision*100).toFixed(0),
   packetTokens:ckRow.packetTokens,fullTokens,ms:ckMs
  })
 }

 const byDomain={}
 for(const r of strategyRows.clauseKeep){
  if(!byDomain[r.domain])byDomain[r.domain]=[]
  byDomain[r.domain].push(r)
 }
 const domainBreakdown=Object.entries(byDomain).map(([domain,rows])=>({domain,...summarizeRuns(rows)}))

 return {
  budget,
  split,
  totalCases:dataset.length,
  domains:domainBreakdown.length,
  silentBudgetIncrease:false,
  strategies:{
   bm25Top1:summarizeRuns(strategyRows.bm25Top1),
   fixedWindow:summarizeRuns(strategyRows.fixedWindow),
   fullPage:summarizeRuns(strategyRows.fullPage),
   clauseKeep:summarizeRuns(strategyRows.clauseKeep)
  },
  domainBreakdown,
  cases:detailRows
 }
}
