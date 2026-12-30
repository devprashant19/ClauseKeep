import test from 'node:test'
import assert from 'node:assert/strict'
import {parse,expand,rank} from './indexer.js'

test('keeps only applicable notes and detects broken references',()=>{
 const nodes=parse('<h1>Plans</h1><p>Basic<a href="#a">*</a></p><p>Plus<a href="#b">*</a></p><aside id="a">Annual</aside>')
 assert.deepEqual(expand(nodes,rank(nodes,'Basic')[0].id).bundle.map(n=>n.text),['Basic*','Plans','Annual'])
 assert.deepEqual(expand(nodes,'s3').missing,['#b'])
})

test('cell inherits row and column and ranks by header context',()=>{
 const n=parse('<table><tr><th>Tier</th><th>CPU</th></tr><tr><th>Pro</th><td>50ms</td></tr></table>')
 assert.deepEqual(expand(n,'s4').bundle.map(x=>x.text),['50ms','Pro','CPU'])
 const ranked=rank(n,'Pro CPU')
 assert.equal(ranked[0]?.text,'50ms')
})

test('preserves anchor on container aside with nested paragraphs',()=>{
 const nodes=parse('<main><p>Starter<a href="#fn1">*</a></p><aside id="fn1"><p>Billed annually.</p></aside></main>')
 const top=rank(nodes,'Starter')[0]
 const {bundle,missing}=expand(nodes,top.id)
 assert.deepEqual(missing,[])
 assert.ok(bundle.some(n=>n.text==='Billed annually.'))
})

test('expand handles undefined start and reference cycles safely',()=>{
 assert.deepEqual(expand([],undefined),{bundle:[],missing:[]})
 const cyclic=[
  {id:'s1',kind:'passage',text:'A',refs:['s2']},
  {id:'s2',kind:'note',text:'B',refs:['s1']}
 ]
 const {bundle,missing}=expand(cyclic,'s1')
 assert.deepEqual(bundle.map(n=>n.id),['s1','s2'])
 assert.deepEqual(missing,[])
})
