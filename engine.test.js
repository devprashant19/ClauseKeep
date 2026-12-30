import test from 'node:test'
import assert from 'node:assert/strict'
import {evaluate,tokens} from './engine.js'
test('pricing conditions and controlled changes',()=>{
 const q={query:'Starter monthly price'}
 for(const [opts,status] of [[{},'EXCEEDS_LIMIT'],[{billing:'annual'},'MATCH'],[{billing:'unknown'},'NEEDS_CONTEXT'],[{change:'revised'},'MATCH'],[{change:'missing'},'INSUFFICIENT_EVIDENCE'],[{change:'conflict'},'CONFLICT']])
 assert.equal(evaluate({...q,...opts}).status,status)
 const {minimum,packet}=evaluate(q)
 assert.equal(tokens(packet),minimum)
 assert.equal(evaluate({...q,budget:minimum-1}).packet,null)
 assert.equal(evaluate({...q,budget:minimum}).price,15)
})
