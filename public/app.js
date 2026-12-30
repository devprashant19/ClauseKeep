const $=id=>document.getElementById(id)
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const json=x=>esc(JSON.stringify(x,null,2))
const names=['Starter','Studio','Scale','Launch','Creator','Agency','Solo','Team']
$('plan').innerHTML=names.map(x=>'<option>'+x+'</option>').join('')
let mode='fixture',controller,recent=[],last
const fields=['ownership','billing','change','site','limit','budget','query','plan']
function input(){
 const a=Object.fromEntries(fields.map(id=>[id,$(id).value]))
 return {...a,mode,budget:+a.budget,limit:+a.limit}
}
function switchTo(m){
 mode=m
 const live=m==='live'
 $('docs').hidden=!live;$('sim').hidden=live
 $('live').classList.toggle('on',live);$('demo').classList.toggle('on',!live)
 $('hint').textContent=live?'Live public docs • try changing GitHub resource ownership. Cached up to 2 minutes.':'Northstar • fictional pricing fixture. Change billing or remove the footnote to stress-test the answer.'
}
function restore(a){
 switchTo(a.mode)
 fields.forEach(id=>$(id).value=a[id])
 run()
}
const initial=input()
$('reset').onclick=$('demo').onclick=()=>restore(initial)
$('live').onclick=()=>restore({...initial,mode:'live',query:'GitHub GITHUB_TOKEN rate limit per repository'})
$('budget').oninput=()=>$('amount').textContent=$('budget').value
$('plan').onchange=()=>{$('query').value='What does '+$('plan').value+' cost per month?';run()}
$('query').oninput=()=>{
 const p=names.find(n=>$('query').value.toLowerCase().split(/\W+/).includes(n.toLowerCase()))
 $('plan').value=p||''
}
for(const id of ['ownership','budget','limit','billing','change','site'])$(id).onchange=()=>run()
$('search').onsubmit=e=>{e.preventDefault();run()}
async function run(){
 if(!$('search').reportValidity())return
 const a=input()
 $('ownerLabel').hidden=mode!=='live'||!/github_token/i.test(a.query)||!!(a.site&&a.site!=='GitHub')
 $('amount').textContent=a.budget
 controller?.abort()
 const c=controller=new AbortController()
 $('events').innerHTML=$('results').innerHTML=$('elapsed').textContent=''
 $('message').textContent='Retrieving evidence…'
 try{
  const response=await fetch('/api/v1/search/stream',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(a),signal:c.signal})
  if(!response.ok)throw Error(response.status===429?'Search limit reached. Retry in one minute.':'Request unavailable.')
  let buf=''
  for await(const chunk of response.body.pipeThrough(new TextDecoderStream())){
   if(c!==controller)return
   const lines=(buf+chunk).split('\n');buf=lines.pop()
   for(const line of lines){
    const {event,result,error}=JSON.parse(line)
    if(error)throw Error(error)
    if(event){
     $('events').insertAdjacentHTML('beforeend','<li><b>'+esc(event.label)+'</b><small>'+esc(event.detail)+' · '+event.ms+' ms</small></li>')
     $('elapsed').textContent=event.ms+' ms'
    }
    if(result){
     $('message').textContent=''
     render(result,a)
     recent.unshift(a);recent=recent.slice(0,6)
     $('history').replaceChildren(...recent.map(x=>{
      const b=document.createElement('button');b.textContent=x.query+' · '+(x.mode==='fixture'?x.billing+' / '+x.change:x.site||'live')+' · '+x.budget
      b.onclick=()=>restore(x);return b
     }))
    }
   }
  }
 }catch(e){if(!c.signal.aborted)$('message').textContent=e.message}
}
const metrics=items=>'<div class="metrics">'+items.map(([k,v])=>'<div><small>'+esc(k)+'</small><b>'+esc(v)+'</b></div>').join('')+'</div>'
function render(r,a){
 const {trace:t,...agent}=r
 const live=a.mode==='live',nodes=t.evidence
 const diff=last&&last.a.query===a.query&&last.r.source.split('/')[0]===r.source.split('/')[0]&&last.r.fingerprint!==r.fingerprint
 const node=n=>'<button class="node '+n.kind+'" data-id="'+n.id+'"><small>'+n.id+' / '+n.kind+'</small>'+esc(n.text.slice(0,110))+(n.text.length>110?'…':'')+'</button>'
 $('results').innerHTML=`
 <article class="hero"><div class="row"><small>${live?'LIVE DOCUMENTATION':'NORTHSTAR / '+a.change.toUpperCase()}</small><span class="pill ${['MATCH','SUPPORTED'].includes(r.status)?'good':''}">${r.status.replaceAll('_',' ')}</span></div>
 <h2>${esc(r.reason)}</h2>
 ${diff?'<p>Evidence changed · prior decision '+last.r.status+'</p>':''}
 ${metrics([['Source spans',t.passages],['Packet / budget',(r.packet?r.minimum:'—')+' / '+a.budget],['Full text tokens',t.fullTokens]])}</article>
 <article><div class="row"><h2>Evidence map</h2><small>${nodes.length} selected spans</small></div>
 ${nodes.length?'<div class="graph"><div>'+node(nodes[0])+'</div><div>'+nodes.slice(1).map(node).join('')+'</div></div>':''}
 <div id="inspector"></div>
 ${t.missing.length?'<p>Unresolved links · '+esc(t.missing.join(', '))+'</p>':''}
 <p class="sub">${r.packet?'Included in agent packet':'Diagnostic preview only · no packet returned'} · ${r.minimum} tokens to pack</p>
 ${live?'<a target="_blank" rel="noopener" href="'+esc(r.source)+'">Open original ↗</a> <small>'+esc(t.fetched)+'</small>':''}
 </article>
 <article><h2>Passage vs. complete context</h2><div class="pair"><div><small>TOP PASSAGE</small><p>${esc(t.baseline||'No match')}</p></div><div><small>AGENT PACKET</small><p>${esc(r.packet?nodes.map(n=>n.text).join(' · '):r.status)}</p></div></div>
 <details><summary>Ranking & source availability</summary>${t.sources.map(s=>'<p>'+s.site+' · '+(s.ok?'Retrieved':'Unavailable')+'</p>').join('')}${t.candidates.map(n=>'<p>'+n.score.toFixed(2)+' · '+esc(n.text)+'</p>').join('')}</details>
 <details><summary>Inspect API response</summary><pre>${json(agent)}</pre></details></article>`
 last={a,r}
 document.querySelectorAll('.node').forEach(b=>b.onclick=()=>{
  const n=nodes.find(x=>x.id===b.dataset.id)
  document.querySelectorAll('.node').forEach(el=>el.classList.toggle('active',el===b))
  $('inspector').innerHTML='<small>'+n.id+' · '+n.kind+' · references '+esc(n.refs.join(', ')||'none')+'</small><p class="quote">'+esc(n.text)+'</p>'
 })
 document.querySelector('.node')?.click()
}
run()
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{
 document.querySelectorAll('[data-tab]').forEach(t=>t.classList.toggle('on',t===b))
 for(const id of ['desk','lab','dev'])$(id).hidden=id!==b.dataset.tab
 if(b.dataset.tab==='lab')lab()
})
let report
async function lab(){
 const size=$('size').value
 $('scores').textContent='Evaluating…'
 $('download').disabled=true
 try{
 const resp=await fetch('/api/v1/benchmark?budget='+size)
 if(!resp.ok)throw Error()
 const data=await resp.json()
 if(size!==$('size').value)return
 report=data
 const rows=data.rows
 $('scores').innerHTML='<article class="hero">'+metrics([['Correct outcomes',data.correct+' / 30'],['Complete decisions',rows.slice(0,26).filter(r=>r.correct).length+' / 26'],['Correct refusals',rows.slice(26).filter(r=>r.correct).length+' / 4']])+'</article><article class="scroll"><h2>Case explorer</h2><p>Results cached per instance and budget. Times include local evaluation only.</p><table><thead><tr>'+['Search','Scenario','Expected','Returned','Top passage tokens','Packet tokens','Time'].map(k=>'<th>'+k+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+[r.query,r.scenario,r.expected,(r.correct?'✓ ':'× ')+r.actual,r.baselineTokens,r.required,r.ms+' ms'].map(c=>'<td>'+esc(c)+'</td>').join('')+'</tr>').join('')+'</tbody></table></article>'
 $('download').disabled=false
 }catch{$('scores').textContent='Benchmark unavailable. Please retry.'}
}
$('size').onchange=lab
$('download').onclick=()=>{
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}))
 link.download='clausekeep-'+report.budget+'.json'
 link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
$('sample').textContent="curl -X POST "+location.origin+"/api/v1/search -H 'Content-Type: application/json' -d '"+JSON.stringify({query:'Starter',mode:'fixture',billing:'monthly',limit:10,budget:512})+"'"
$('mcp').textContent=location.origin+'/mcp'
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('sample').textContent);$('copy').textContent='Copied ✓'}catch{$('copy').textContent='Select the command above to copy'}}
