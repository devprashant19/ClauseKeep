import {benchmark} from './bench.js'
import test from 'node:test'
import assert from 'node:assert/strict'
test('all controlled cases at 512 and refusal cost at 64',()=>{
 assert.equal(benchmark(512).correct,30)
 assert.ok(benchmark(64).correct<30)
})
