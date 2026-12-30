import {benchmark} from './bench.js'
import test from 'node:test'
import assert from 'node:assert/strict'

test('all controlled cases at 512, holdout suite, and equal-budget baseline',()=>{
 const res512=benchmark(512)
 assert.equal(res512.correct,30)
 assert.equal(res512.summary.completeCorrect,26)
 assert.equal(res512.summary.refusalCorrect,4)
 assert.ok(res512.summary.tokenSavingsPct>50)
 assert.equal(res512.holdout.passed,res512.holdout.total)
 const res256=benchmark(256)
 assert.equal(res256.correct,30)
 assert.equal(res256.holdout.passed,res256.holdout.total)
 assert.equal(res256.diverseSuite.passed,res256.diverseSuite.total)
 assert.equal(res256.baselineComparison.clauseKeepComplete,8)
 assert.equal(res256.baselineComparison.fixedWindowComplete,0)
 assert.ok(res256.baselineComparison.fixedWindowCrossPlanLeaks>0)
 assert.ok(benchmark(64).correct<30)
})

test('refusals cannot be reported as token savings',()=>{
 const small=benchmark(64),large=benchmark(256)
 assert.equal(small.summary.tokenSavingsPct,null)
 assert.equal(large.summary.compressedCases,26)
 assert.ok(small.rows.every(r=>r.returned===null))
})
