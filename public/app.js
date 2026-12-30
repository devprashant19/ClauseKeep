const $=id=>document.getElementById(id)
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const json=x=>esc(JSON.stringify(x,null,2))
const names=['Starter','Studio','Scale','Launch','Creator','Agency','Solo','Team']
$('plan').innerHTML=names.map(x=>'<option>'+x+'</option>').join('')
let mode='fixture',controller,recent=[],last,produckConfigured=false
const fields=['ownership','billing','change','site','limit','budget','query','plan']

fetch('/api/v1/produck/status').then(r=>r.ok?r.json():null).then(s=>{
 if(!s)return
 produckConfigured=!!s.configured
 $('produckState').textContent=produckConfigured?'Server key configured':'Paste key from agentic.tryproduck.com/quickstart'
}).catch(()=>{})

function input(){
 const a=Object.fromEntries(fields.map(id=>[id,$(id).value]))
 return {...a,mode,budget:+a.budget,limit:+a.limit}
}

function switchTo(m){
 mode=m
 const live=m==='live',produck=m==='produck'
 $('docs').hidden=!live
 $('sim').hidden=live||produck
 $('produckBox').hidden=!produck
 $('live').classList.toggle('on',live)
 $('demo').classList.toggle('on',m==='fixture')
 $('produckBtn').classList.toggle('on',produck)
 $('hint').textContent=produck
  ?'Produck MCP router • calls search({ code }) and execute({ code }) across seeded APIs.'
  :live
  ?'Live public docs • try changing GitHub resource ownership. Cached up to 2 minutes.'
  :'Northstar • fictional pricing fixture. Change billing or remove the footnote to stress-test the answer.'
}

function restore(a){
 switchTo(a.mode)
 fields.forEach(id=>{if(a[id]!==undefined)$(id).value=a[id]})
 run()
}

const initial=input()
$('reset').onclick=$('demo').onclick=()=>restore(initial)
$('live').onclick=()=>restore({...initial,mode:'live',site:'',ownership:'unknown',query:'GitHub GITHUB_TOKEN rate limit per repository'})
$('produckBtn').onclick=()=>restore({...initial,mode:'produck',query:'Discover GitHub and weather API routes via Produck MCP'})

const presets=[
 ['Starter monthly ($15 vs $10)',{...initial}],
 ['Annual billing ($9)',{...initial,billing:'annual'}],
 ['Missing footnote',{...initial,change:'missing'}],
 ['Conflicting rates',{...initial,change:'conflict'}],
 ['Tight budget (64 tok)',{...initial,budget:64}],
 ['Live: GitHub token',{...initial,mode:'live',site:'GitHub',ownership:'unknown',query:'GitHub GITHUB_TOKEN rate limit per repository'}],
 ['Live: Cloudflare CPU',{...initial,mode:'live',site:'Cloudflare',ownership:'unknown',query:'CPU time per HTTP request'}],
 ['Live: Vite 7 Node.js',{...initial,mode:'live',site:'Vite',ownership:'unknown',query:'Vite 7 Node.js version requirements'}],
 ['Produck: Multi-API workflow',{...initial,mode:'produck',query:'Discover GitHub and weather API routes via Produck MCP'}]
]
$('presets').replaceChildren(...presets.map(([label,cfg])=>{
 const b=document.createElement('button')
 b.type='button'
 b.textContent=label
 b.onclick=()=>restore(cfg)
 return b
}))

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
 $('ownerLabel').hidden=(mode!=='live'&&mode!=='produck')||!/github_token/i.test(a.query)||!!(mode==='live'&&a.site&&a.site!=='GitHub')
 $('amount').textContent=a.budget
 controller?.abort()
 const c=controller=new AbortController()
 $('events').innerHTML=$('results').innerHTML=$('elapsed').textContent=''
 $('message').textContent=mode==='produck'?'Connecting to Produck MCP…':'Retrieving evidence…'
 try{
  const headers={'Content-Type':'application/json'}
  const pKey=$('produckKey')?.value.trim()
  if(mode==='produck'&&pKey)headers['x-produck-key']=pKey
  const response=await fetch('/api/v1/search/stream',{method:'POST',headers,body:JSON.stringify(a),signal:c.signal})
  if(!response.ok){
   let detail=''
   try{detail=(await response.json()).error||''}catch{}
   throw Error(response.status===429?'Search limit reached. Retry in one minute.':detail||'Request unavailable.')
  }
  const reader=response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buf=''
  const handleLine=line=>{
   if(!line.trim())return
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
     const b=document.createElement('button')
     b.type='button'
     b.textContent=x.query+' · '+(x.mode==='fixture'?x.billing+' / '+x.change:x.mode==='produck'?'produck':x.site||'live')+' · '+x.budget
     b.onclick=()=>restore(x)
     return b
    }))
   }
  }
  while(true){
   const {value,done}=await reader.read()
   if(c!==controller)return
   if(value){
    const lines=(buf+value).split('\n')
    buf=lines.pop()
    for(const line of lines)handleLine(line)
   }
   if(done){
    if(buf.trim())handleLine(buf)
    break
   }
  }
 }catch(e){if(!c.signal.aborted)$('message').textContent=e.message}
}

const metrics=items=>'<div class="metrics">'+items.map(([k,v])=>'<div><small>'+esc(k)+'</small><b>'+esc(v)+'</b></div>').join('')+'</div>'

function renderDiff(prev,curr){
 if(!prev||prev.a.query!==curr.a.query||prev.r.source.split('/')[0]!==curr.r.source.split('/')[0]||prev.r.fingerprint===curr.r.fingerprint)return ''
 const oldSet=new Set(prev.r.trace.evidence.map(n=>n.text))
 const newSet=new Set(curr.r.trace.evidence.map(n=>n.text))
 const added=[...newSet].filter(x=>!oldSet.has(x))
 const removed=[...oldSet].filter(x=>!newSet.has(x))
 const parts=[]
 if(added.length)parts.push('+ '+added.map(x=>esc(x.slice(0,70))).join('; '))
 if(removed.length)parts.push('− '+removed.map(x=>esc(x.slice(0,70))).join('; '))
 return '<div class="diff"><small>EVIDENCE CHANGED · PRIOR '+esc(prev.r.status)+' ('+esc(prev.r.fingerprint)+')</small>'+(parts.length?'<p>'+parts.join('<br>')+'</p>':'')+'</div>'
}

function render(r,a){
 const {trace:t,...agent}=r
 const live=a.mode==='live',produck=a.mode==='produck',nodes=t.evidence,conflictSet=new Set(t.conflicts||[])
 const roleLabel=(n,idx)=>{
  if(conflictSet.has(n.id))return 'conflicting claim'
  if(idx===0)return 'primary match'
  return n.kind==='header'?'column header':n.kind==='note'?(produck?'discovered routes':'footnote'):n.kind
 }
 const node=(n,idx)=>'<button type="button" class="node '+esc(n.kind)+(conflictSet.has(n.id)?' conflict':'')+'" data-id="'+esc(n.id)+'"><small>'+esc(n.id)+' / '+esc(roleLabel(n,idx))+'</small>'+esc(n.text.slice(0,110))+(n.text.length>110?'…':'')+'</button>'
 const sourceLog=t.sources?.length
  ?t.sources.map(s=>'<p>'+esc(s.site)+' · '+(s.ok?'Retrieved':'Unavailable')+'</p>').join('')
  :'<p>Controlled fixture · Northstar ('+esc(a.change)+')</p>'
 const altLog=t.alternatives?.length
  ?'<p><strong>Other accessible docs:</strong></p>'+t.alternatives.map(x=>'<p>'+esc(x.source)+' ('+esc(x.status)+', score '+x.score+') · '+esc(x.top)+'</p>').join('')
  :''
 $('results').innerHTML=`
 <article class="hero"><div class="row"><small>${produck?'PRODUCK MCP ROUTER':live?'LIVE DOCUMENTATION':'NORTHSTAR / '+esc(a.change.toUpperCase())}</small><span class="pill ${['MATCH','SUPPORTED'].includes(r.status)?'good':''}">${esc(r.status.replaceAll('_',' '))}</span></div>
 <h2>${esc(r.reason)}</h2>
 ${renderDiff(last,{a,r})}
 ${metrics([['Source spans',t.passages],['Packet / budget',(r.packet?r.minimum:'—')+' / '+a.budget],['Full text tokens',t.fullTokens]])}</article>
 <article><div class="row"><h2>Evidence map</h2><small>${nodes.length} selected spans</small></div>
 ${nodes.length?'<div class="graph"><div>'+node(nodes[0],0)+'</div><div>'+nodes.slice(1).map((n,i)=>node(n,i+1)).join('')+'</div></div>':''}
 <div id="inspector"></div>
 ${t.missing.length?'<p>Unresolved links · '+esc(t.missing.join(', '))+'</p>':''}
 <p class="sub">${r.packet?'Included in agent packet':'Diagnostic preview only · no packet returned'} · ${r.minimum} tokens to pack</p>
 ${(live||produck)&&t.fetched?'<a target="_blank" rel="noopener" href="'+esc(r.source)+'">Open source ↗</a> <small>'+esc(t.fetched)+'</small>':''}
 </article>
 <article><h2>Passage vs. complete context</h2><div class="pair"><div><small>TOP PASSAGE</small><p>${esc(t.baseline||'No match')}</p></div><div><small>AGENT PACKET</small><p>${esc(r.packet?nodes.map(n=>n.text).join(' · '):r.status)}</p></div></div>
 <details><summary>Ranking &amp; source availability</summary>${sourceLog}${altLog}${t.candidates.map(n=>'<p>'+n.score.toFixed(2)+' · '+esc(n.text)+'</p>').join('')}</details>
 <details><summary>Inspect API response</summary><pre>${json(agent)}</pre></details></article>`
 last={a,r}
 document.querySelectorAll('.node').forEach((b,idx)=>b.onclick=()=>{
  const n=nodes.find(x=>x.id===b.dataset.id)
  if(!n)return
  document.querySelectorAll('.node').forEach(el=>el.classList.toggle('active',el===b))
  const isConflict=conflictSet.has(n.id)
  $('inspector').innerHTML='<small>'+esc(n.id)+' · '+esc(roleLabel(n,idx))+' · references '+esc(n.refs.join(', ')||'none')+'</small><p class="quote'+(isConflict?' conflict':'')+'">'+esc(n.text)+'</p>'
 })
 document.querySelector('.node')?.click()
}

run()

document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{
 document.querySelectorAll('[data-tab]').forEach(t=>{
  const on=t===b
  t.classList.toggle('on',on)
  t.setAttribute('aria-selected',String(on))
 })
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
  const rows=data.rows,s=data.summary,h=data.holdout,bc=data.baselineComparison
  $('scores').innerHTML=`<article class="hero">${metrics([
   ['Regression suite',data.correct+' / '+s.total],
   ['Holdout suite',h.passed+' / '+h.total],
   ['Token savings',s.tokenSavingsPct+'%'],
   ['Separated footnotes (CK vs FW)',bc.clauseKeepComplete+'/'+bc.cases+' vs '+bc.fixedWindowComplete+'/'+bc.cases],
   ['Fixed-window leaks',bc.fixedWindowCrossPlanLeaks+' / '+bc.cases],
   ['Latency (p50 / p95)',s.p50Ms+' / '+s.p95Ms+' ms']
  ])}</article>
  <article class="scroll"><h2>Independent holdout suite (${h.passed} / ${h.total})</h2><p>Separated from regression catalog: cross-plan isolation, table row-key inheritance, definition lists, broken references, cycles, compatibility vs conflict, and scoped GitHub rules.</p><table><thead><tr><th>Case</th><th>Check</th><th>Status</th><th>Actual</th><th>Time</th></tr></thead><tbody>${h.items.map(i=>'<tr><td>'+esc(i.id)+'</td><td>'+esc(i.label)+'</td><td>'+(i.passed?'✓ PASS':'× FAIL')+'</td><td>'+esc(i.actual)+'</td><td>'+i.ms+' ms</td></tr>').join('')}</tbody></table></article>
  <article class="scroll"><h2>Equal-budget baseline comparison (separated footnotes @ ${bc.budget} tokens)</h2><p>Compares ClauseKeep dependency expansion against a contiguous fixed-window chunk starting at the top match under the same token budget.</p><table><thead><tr><th>Plan</th><th>ClauseKeep tokens</th><th>ClauseKeep complete</th><th>Fixed-window nodes</th><th>Fixed-window complete</th><th>Cross-plan leak</th></tr></thead><tbody>${bc.rows.map(r=>'<tr><td>'+esc(r.plan)+'</td><td>'+r.ckTokens+'</td><td>'+(r.ckComplete?'✓ Yes':'× No')+'</td><td>'+r.fwNodes+'</td><td>'+(r.fwHasNote?'✓ Yes':'× No')+'</td><td>'+(r.fwLeaked?'⚠ Yes':'✓ None')+'</td></tr>').join('')}</tbody></table></article>
  <article class="scroll"><h2>Controlled regression explorer (${s.completeCorrect}/${s.completeTotal} decisions · ${s.refusalCorrect}/${s.refusalTotal} refusals)</h2><p>Results cached per instance and budget. Times include local evaluation only.</p><table><thead><tr>${['Search','Scenario','Expected','Returned','Top passage tokens','Packet tokens','Time'].map(k=>'<th>'+k+'</th>').join('')}</tr></thead><tbody>${rows.map(r=>'<tr>'+[r.query,r.scenario,r.expected,(r.correct?'✓ ':'× ')+r.actual,r.baselineTokens,r.required,r.ms+' ms'].map(c=>'<td>'+esc(c)+'</td>').join('')+'</tr>').join('')}</tbody></table></article>`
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
$('sampleLive').textContent="curl -X POST "+location.origin+"/api/v1/search -H 'Content-Type: application/json' -d '"+JSON.stringify({query:'GitHub GITHUB_TOKEN rate limit per repository',mode:'live',site:'GitHub',ownership:'enterprise',budget:512})+"'"
$('sampleProduck').textContent="curl -X POST "+location.origin+"/api/v1/produck/workflow -H 'Content-Type: application/json' -H 'x-produck-key: YOUR_PRODUCK_API_KEY' -d '"+JSON.stringify({query:'Discover GitHub and weather API routes via Produck MCP',budget:512})+"'"
$('mcp').textContent=location.origin+'/mcp'
$('sampleMcp').textContent="curl -X POST "+location.origin+"/mcp -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -d '"+JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'search_evidence',arguments:{query:'Starter',budget:512}}})+"'"

function bindCopy(btnId,srcId,label){
 $(btnId).onclick=async()=>{
  try{
   await navigator.clipboard.writeText($(srcId).textContent)
   $(btnId).textContent='Copied ✓'
   setTimeout(()=>{$(btnId).textContent=label},1800)
  }catch{$(btnId).textContent='Select command above'}
 }
}
bindCopy('copy','sample','Copy fixture curl')
bindCopy('copyLive','sampleLive','Copy live curl')
bindCopy('copyProduck','sampleProduck','Copy Produck curl')
bindCopy('copyMcp','sampleMcp','Copy MCP request')
