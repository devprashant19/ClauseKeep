import test from 'node:test'
import assert from 'node:assert/strict'
import {parse,expand,rank} from './indexer.js'
test('keeps only applicable notes and detects broken references',()=>{
 const nodes=parse('<h1>Plans</h1><p>Basic<a href="#a">*</a></p><p>Plus<a href="#b">*</a></p><aside id="a">Annual</aside>')
 assert.deepEqual(expand(nodes,rank(nodes,'Basic')[0].id).bundle.map(n=>n.text),['Basic*','Plans','Annual'])
 assert.deepEqual(expand(nodes,'s3').missing,['#b'])
})
test('cell inherits row and column',()=>{
 const n=parse('<table><tr><th>Tier</th><th>CPU</th></tr><tr><th>Pro</th><td>50ms</td></tr></table>')
 assert.deepEqual(expand(n,'s4').bundle.map(x=>x.text),['50ms','Pro','CPU'])
})
