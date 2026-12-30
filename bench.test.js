import {benchmark} from './bench.js'
import test from 'node:test'
import assert from 'node:assert/strict'

test('all controlled cases at 512 and refusal cost at 64',()=>{
 const res512=benchmark(512)
 assert.equal(res512.correct,30)
 assert.equal(res512.summary.completeCorrect,26)
 assert.equal(res512.summary.refusalCorrect,4)
 assert.ok(res512.summary.tokenSavingsPct>50)
 assert.ok(benchmark(64).correct<30)
})
