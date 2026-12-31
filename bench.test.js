import {benchmark,runBattleArena} from './bench.js'
import {runIndependentEvaluation,SUPPORTED_BUDGETS} from './evaluation/runner.js'
import test from 'node:test'
import assert from 'node:assert/strict'

test('all controlled cases at 512, holdout suite, and equal-budget baseline',()=>{
 const res512=benchmark(512)
 assert.equal(res512.correct,30)
 assert.equal(res512.summary.completeCorrect,26)
 assert.equal(res512.summary.refusalCorrect,4)
 assert.ok(res512.summary.tokenSavingsPct>50)
 assert.equal(res512.holdout.passed,res512.holdout.total)
 assert.equal(res512.blindSuite.passed,res512.blindSuite.total)
 const res256=benchmark(256)
 assert.equal(res256.correct,30)
 assert.equal(res256.holdout.passed,res256.holdout.total)
 assert.deepEqual(res256.diverseSuite.items.filter(i=>!i.passed).map(i=>i.id),[])
 assert.equal(res512.diverseSuite.passed,res512.diverseSuite.total)
 for(const i of [...res256.diverseSuite.items,...res256.blindSuite.items])if(i.tokens)assert.equal(i.budget,256)
 assert.equal(res256.blindSuite.passed,res256.blindSuite.total)
 assert.equal(res256.baselineComparison.clauseKeepComplete,8)
 assert.equal(res256.baselineComparison.fixedWindowComplete,0)
 assert.ok(res256.baselineComparison.fixedWindowCrossPlanLeaks>0)
 assert.ok(benchmark(64).correct<30)
})

test('Battle Arena uses uniform token accounting and independent baseline evaluations',()=>{
 const arena=runBattleArena({query:'Starter monthly price',budget:256,limit:10,billing:'monthly'})
 assert.ok(arena.uniformTokenMethod.includes('cl100k_base'))
 assert.equal(arena.strategies.length,4)
 const [bm,fw,full,ck]=arena.strategies
 assert.ok(bm.tokens>10&&fw.tokens>bm.tokens&&full.tokens>fw.tokens)
 assert.equal(bm.qualificationPreserved,false)
 assert.equal(fw.qualificationPreserved,false)
 assert.equal(ck.qualificationPreserved,true)
 assert.equal(ck.decision,'EXCEEDS_LIMIT')
 assert.match(bm.decision,/Proceed \(\$9/)
})

test('Phase 2: independent 104-case evaluation across 10 domains and 6 exact budgets without silent budget bumps',()=>{
 const r512=runIndependentEvaluation(512)
 assert.ok(r512.totalCases>=100)
 assert.equal(r512.domains,10)
 assert.equal(r512.silentBudgetIncrease,false)
 assert.ok(r512.strategies.clauseKeep.decisionAccuracy>=95)
 assert.equal(r512.strategies.clauseKeep.falseApprovalRate,0)
 assert.ok(r512.strategies.clauseKeep.decisionAccuracy>r512.strategies.bm25Top1.decisionAccuracy)
 assert.ok(r512.strategies.clauseKeep.decisionAccuracy>r512.strategies.fixedWindow.decisionAccuracy)

 // Budget integrity: 64-token budget refuses honestly instead of silently escalating budget
 const r64=runIndependentEvaluation(64)
 assert.equal(r64.budget,64)
 assert.ok(r64.strategies.clauseKeep.decisionAccuracy>=65)
 assert.ok(r64.strategies.clauseKeep.insufficientBudgetCount>0)
 assert.equal(r64.strategies.clauseKeep.falseApprovalRate,0)

 // Holdout split & 2048 ceiling check
 assert.equal(SUPPORTED_BUDGETS.includes(1024)&&SUPPORTED_BUDGETS.includes(2048),true)
 const rHoldout=runIndependentEvaluation(1024,{split:'holdout'})
 assert.ok(rHoldout.totalCases>=20)
 assert.ok(rHoldout.strategies.clauseKeep.decisionAccuracy>=90)
})

test('refusals cannot be reported as token savings',()=>{
 const small=benchmark(64),large=benchmark(256)
 assert.equal(small.summary.tokenSavingsPct,null)
 assert.equal(large.summary.compressedCases,26)
 assert.ok(small.rows.every(r=>r.returned===null))
})

import {answerCorrect} from './evaluation/runner.js'
test('matching status cannot conceal wrong provider, extra candidates or wrong amount',()=>{
 const c={expectedDecision:'MATCH',expectedOffers:{Pine:40}}
 const grade=rows=>answerCorrect(c,{status:'MATCH',matrix:rows.map(([name,price])=>({name,price,decision:'ELIGIBLE'}))})
 assert.equal(grade([['Pine',40]]),true)
 assert.equal(grade([['Pine',24]]),false)
 assert.equal(grade([['Elm',40]]),false)
 assert.equal(grade([['Pine',40],['Elm',40]]),false)
})

test('arena conditions change actual fixture evidence',()=>{
 for(const [change,status] of [['missing','INSUFFICIENT_EVIDENCE'],['conflict','CONFLICT'],['normal','EXCEEDS_LIMIT']]){
  const result=runBattleArena({change})
  assert.equal(result.strategies.at(-1).status,status)
 }
})
