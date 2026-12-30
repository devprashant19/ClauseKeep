import test from 'node:test'
import assert from 'node:assert/strict'
import {parse,expand,rank,buildLineage} from './indexer.js'
import {markdownOrCsvToHtml} from './live.js'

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

test('table with td row-key binds sibling value cells and handles empty cells',()=>{
 const n=parse('<table><tr><th>Limit</th><th>Free</th><th>Paid</th></tr><tr><td>CPU time</td><td></td><td>30 seconds</td></tr></table>')
 const top=rank(n,'CPU time')[0]
 const texts=expand(n,top.id).bundle.map(x=>x.text)
 assert.ok(texts.includes('CPU time'))
 assert.ok(texts.includes('30 seconds'))
 assert.ok(texts.includes('Paid'))
})

test('definition list dd links to dt term',()=>{
 const n=parse('<dl><dt>Retention</dt><dd>Logs kept 90 days.</dd></dl>')
 const top=rank(n,'90 days')[0]
 assert.deepEqual(expand(n,top.id).bundle.map(x=>x.text),['Logs kept 90 days.','Retention'])
})

test('preserves anchor on container aside with multiple nested paragraphs and See terms link',()=>{
 const nodes=parse('<main><p>Starter (<a href="#fn1">See terms</a>)</p><aside id="fn1"><p>Billed annually.</p><p>Monthly costs $15.</p></aside></main>')
 const top=rank(nodes,'Starter')[0]
 const {bundle,missing}=expand(nodes,top.id)
 assert.deepEqual(missing,[])
 assert.ok(bundle.some(n=>n.text==='Billed annually.'))
 assert.ok(bundle.some(n=>n.text==='Monthly costs $15.'))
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

test('complex table rowspan, multi-level header colspan, Markdown pipe tables, lineage, and PDF extraction',()=>{
 const complexHtml=`<main><table>
  <tr><th scope="col" colspan="2">Compute Pricing</th><th scope="col">Notes</th></tr>
  <tr><th scope="col">Tier</th><th scope="col">Rate</th><th scope="col">Details</th></tr>
  <tr><th scope="row" rowspan="2">Core</th><td>$12/mo</td><td>Includes SSL<a href="#tcore">*</a></td></tr>
  <tr><td>$19/mo</td><td>Adds BYOK</td></tr>
 </table><aside id="tcore">Requires annual billing on Core discount.</aside></main>`
 const nodes=parse(complexHtml)
 const cell=nodes.find(n=>n.text==='Includes SSL*')
 const ex=expand(nodes,cell.id)
 assert.ok(ex.bundle.some(b=>b.text==='Core'))
 assert.ok(ex.bundle.some(b=>b.text==='Requires annual billing on Core discount.'))
 const lin=buildLineage(ex.bundle)
 assert.ok(lin.edges.some(e=>e.relation==='qualifies'))

 const mdPipe=markdownOrCsvToHtml('| Plan | Price | Notes |\n|---|---|---|\n| Nano | €9/mo | See terms[^n1] |\n\n[^n1]: Requires 12-month contract.\n  Auto-renews unless cancelled.','markdown')
 const mdNodes=parse(mdPipe)
 const nanoCell=rank(mdNodes,'Nano')[0]
 const mdExp=expand(mdNodes,nanoCell.id)
 assert.ok(mdExp.bundle.some(n=>n.text.includes('12-month contract')))
 assert.ok(mdExp.bundle.some(n=>n.text.includes('Auto-renews')))

 // Minimal valid uncompressed PDF stream with footnote text
 const pdfStr='%PDF-1.4\n1 0 obj << /Length 96 >> stream\nBT\n(EdgeVault costs $11/mo[^ev]) Tj\nT*\n([^ev]: Requires annual commitment; monthly $18/mo) Tj\nET\nendstream\nendobj\n%%EOF'
 const pdfHtml=markdownOrCsvToHtml(Buffer.from(pdfStr,'latin1').toString('base64'),'pdf')
 const pdfNodes=parse(pdfHtml)
 const pdfExp=expand(pdfNodes,rank(pdfNodes,'EdgeVault')[0].id)
 assert.ok(pdfExp.bundle.some(n=>n.text.includes('monthly $18/mo')))
})
