const $=id=>document.getElementById(id)
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const json=x=>esc(JSON.stringify(x,null,2))
const names=['Starter','Studio','Scale','Launch','Creator','Agency','Solo','Team']
$('plan').innerHTML=names.map(x=>'<option>'+x+'</option>').join('')

let mode='fixture',controller,recent=[],last,lastResult=null,activeTour=-1,excludedNodeIds=[],activeByoe=null
const fields=['ownership','planTier','runtimeVersion','profile','billing','change','site','limit','budget','query','plan']
const views=['studio','simulator','byoe','xray','timeline','contradictions','arena','lab','dev','produckIntel']

$('themeBtn').onclick=()=>{
 const dark=document.documentElement.dataset.theme==='dark'
 document.documentElement.dataset.theme=dark?'light':'dark'
 $('themeBtn').textContent=dark?'☾ Dark':'☀ Light'
}

function showView(view){
 for(const v of views){
  const el=$(v+'View')
  if(el)el.hidden=v!==view
 }
 document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('on',b.dataset.view===view))
 if(view==='lab')lab()
 if(view==='simulator')renderSimulator()
 if(view==='xray')renderXray()
 if(view==='timeline')runTimeMachine()
 if(view==='contradictions')runContradictions()
 if(view==='arena')runArena()
 if(view==='produckIntel')loadProduckIntel()
}

document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>showView(b.dataset.view))

fetch('/api/v1/produck/status').then(r=>r.ok?r.json():null).then(s=>{
 if(!s)return
 $('produckState').textContent=s.configured?'Server/shared presets active':'Paste key from agentic.tryproduck.com/quickstart'
}).catch(()=>{})

function input(){
 const a=Object.fromEntries(fields.map(id=>[id,$(id).value]))
 const out={...a,mode,budget:+a.budget,limit:+a.limit,excludedNodeIds:[...excludedNodeIds]}
 if(activeByoe)out.byoe=activeByoe
 return out
}

function switchTo(m){
 mode=m
 const live=m==='live',produck=m==='produck'
 $('docs').hidden=!live
 $('sim').hidden=live||produck||Boolean(activeByoe)
 $('produckBox').hidden=!produck
 $('live').classList.toggle('on',live)
 $('demo').classList.toggle('on',m==='fixture')
 $('produckBtn').classList.toggle('on',produck)
 $('hint').textContent=activeByoe
  ?'Using Bring Your Own Evidence document. Click Clear BYOE to return to standard sources.'
  :produck
  ?'Produck MCP router • runs search({ code }) + execute({ code }) across Tavily, Exa, Firecrawl, Frankfurter & OSV.'
  :live
  ?'Live public docs • test GitHub ownership, Cloudflare tier, or Vite 6 vs. Vite 7 Node.js compatibility.'
  :'Northstar • controlled pricing fixture. Try multi-plan comparisons, SSO checks, or removed footnotes.'
}

function restore(a,tourIdx=-1){
 activeTour=tourIdx
 excludedNodeIds=[]
 if(!a.byoe)activeByoe=null
 document.querySelectorAll('#tour button').forEach((b,i)=>b.classList.toggle('on',i===activeTour))
 switchTo(a.mode||'fixture')
 fields.forEach(id=>{if(a[id]!==undefined)$(id).value=a[id]})
 updateByoeBanner()
 run()
}

const initial=input()
$('reset').onclick=$('demo').onclick=()=>{activeByoe=null;restore(initial)}
$('live').onclick=()=>{activeByoe=null;restore({...initial,mode:'live',site:'',ownership:'unknown',planTier:'unknown',runtimeVersion:'',query:'GitHub GITHUB_TOKEN rate limit per repository'})}
$('produckBtn').onclick=()=>{activeByoe=null;restore({...initial,mode:'produck',ownership:'enterprise',planTier:'unknown',runtimeVersion:'',query:'GitHub GITHUB_TOKEN rate limit per repository'})}

const tourSteps=[
 ['1. Headline trap ($9* vs $15)',{...initial}],
 ['2. Removed note / budget refusal',{...initial,change:'missing'}],
 ['3. Live Vite 6 vs 7 / Cloudflare',{...initial,mode:'live',site:'Cloudflare',planTier:'paid',query:'CPU time per HTTP request'}],
 ['4. Produck MCP (4 APIs + bundle)',{...initial,mode:'produck',ownership:'enterprise',query:'GitHub GITHUB_TOKEN rate limit per repository'}]
]
$('tour').replaceChildren(
 Object.assign(document.createElement('small'),{textContent:'Guided demo:'}),
 ...tourSteps.map(([label,cfg],i)=>{
  const b=document.createElement('button')
  b.type='button'
  b.textContent=label
  b.onclick=()=>restore(cfg,i)
  return b
 })
)

const presets=[
 ['Starter monthly ($15 vs $10)',{...initial}],
 ['Compare Starter & Studio',{...initial,query:'Compare Starter and Studio monthly prices'}],
 ['Under $10 monthly',{...initial,query:'Which plans cost under $10 monthly?'}],
 ['Does Starter include SSO?',{...initial,query:'Does Starter include SSO?'}],
 ['Paid annually @ $10',{...initial,query:'Can I buy Starter for $10 per month paid annually?'}],
 ['Missing footnote',{...initial,change:'missing'}],
 ['Live: Vite 6 + Node 18',{...initial,mode:'live',site:'Vite',runtimeVersion:'18.20.0',query:'Does Vite 6 support Node.js 18?'}],
 ['Live: Vite 7 + Node 18',{...initial,mode:'live',site:'Vite',runtimeVersion:'18.20.0',query:'Does Vite 7 support Node.js 18?'}],
 ['Live: Cloudflare CPU',{...initial,mode:'live',site:'Cloudflare',planTier:'unknown',query:'CPU time per HTTP request'}],
 ['Produck: GitHub rate limit',{...initial,mode:'produck',ownership:'enterprise',query:'GitHub GITHUB_TOKEN rate limit per repository'}],
 ['Produck: Cloudflare pricing + FX',{...initial,mode:'produck',budget:768,query:'Cloudflare Workers Paid plan USD pricing'}]
]
$('presets').replaceChildren(...presets.map(([label,cfg])=>{
 const b=document.createElement('button')
 b.type='button'
 b.textContent=label
 b.onclick=()=>restore(cfg)
 return b
}))

$('shareBtn').onclick=async()=>{
 const url=location.href
 try{
  await navigator.clipboard.writeText(url)
  $('shareBtn').textContent='Copied ✓'
  setTimeout(()=>{$('shareBtn').textContent='Copy link'},1600)
 }catch{}
}

$('budget').oninput=()=>$('amount').textContent=$('budget').value
$('plan').onchange=()=>{$('query').value='What does '+$('plan').value+' cost per month?';run()}
$('query').oninput=()=>{
 const p=names.find(n=>$('query').value.toLowerCase().split(/\W+/).includes(n.toLowerCase()))
 $('plan').value=p||''
}
for(const id of ['ownership','planTier','runtimeVersion','profile','budget','limit','billing','change','site'])$(id).onchange=()=>run()
$('search').onsubmit=e=>{e.preventDefault();excludedNodeIds=[];run()}

function syncUrl(a){
 const p=new URLSearchParams({mode:a.mode,q:a.query,budget:String(a.budget)})
 if(a.profile&&a.profile!=='general')p.set('profile',a.profile)
 if(a.mode==='fixture'){p.set('billing',a.billing);p.set('change',a.change);p.set('limit',String(a.limit))}
 else{
  if(a.site)p.set('site',a.site)
  if(a.ownership!=='unknown')p.set('ownership',a.ownership)
  if(a.planTier!=='unknown')p.set('planTier',a.planTier)
  if(a.runtimeVersion)p.set('runtimeVersion',a.runtimeVersion)
 }
 history.replaceState(null,'','?'+p.toString())
}

function updateByoeBanner(){
 if(!activeByoe){$('activeByoeBanner').hidden=true;return}
 $('activeByoeBanner').hidden=false
 $('activeByoeBanner').innerHTML='<span><strong>Active BYOE Source:</strong> '+esc(activeByoe.url||activeByoe.format.toUpperCase())+'</span><button type="button" id="bannerClearByoe">Clear BYOE</button>'
 $('bannerClearByoe').onclick=()=>{activeByoe=null;switchTo(mode);run()}
}

async function run(){
 if(!$('search').reportValidity())return
 const a=input()
 const liveOrProd=mode==='live'||mode==='produck'||Boolean(activeByoe)
 $('ownerLabel').hidden=!liveOrProd||!/github_token/i.test(a.query)||!!(mode==='live'&&a.site&&a.site!=='GitHub')
 $('tierLabel').hidden=!liveOrProd||!/cpu/i.test(a.query)||!!(mode==='live'&&a.site&&a.site!=='Cloudflare')
 $('nodeLabel').hidden=!liveOrProd||!/node/i.test(a.query)||!!(mode==='live'&&a.site&&a.site!=='Vite')
 $('amount').textContent=a.budget
 syncUrl(a)
 controller?.abort()
 const c=controller=new AbortController()
 $('events').innerHTML=$('results').innerHTML=$('elapsed').textContent=''
 $('message').textContent=mode==='produck'&&!activeByoe?'Running Produck MCP search() + execute()…':'Retrieving evidence…'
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
    lastResult={a,r:result}
    render(result,a)
    renderTrustCard(result.trace.trustReport)
    if(!$('simulatorView').hidden)renderSimulator()
    if(!$('xrayView').hidden)renderXray()
    recent.unshift(a);recent=recent.slice(0,6)
    $('history').replaceChildren(...recent.map(x=>{
     const b=document.createElement('button')
     b.type='button'
     b.textContent=x.query+' · '+(x.byoe?'BYOE':x.mode==='fixture'?x.billing+' / '+x.change:x.mode==='produck'?'produck':x.site||'live')+' · '+x.budget
     b.onclick=()=>{activeByoe=x.byoe||null;restore(x)}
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

function renderTrustCard(tr){
 if(!tr)return
 $('trustBody').innerHTML=`<div class="trust-grid">
  <div class="trust-item"><small>CONDITIONS MET</small><b>${tr.conditionsSatisfied.met} / ${tr.conditionsSatisfied.total}</b></div>
  <div class="trust-item"><small>RESOLVED REFS</small><b>${tr.resolvedReferences.resolved} / ${tr.resolvedReferences.total}</b></div>
  <div class="trust-item"><small>CITATIONS</small><b>${tr.citationsRecovered}</b></div>
  <div class="trust-item"><small>CONFLICTS</small><b>${tr.unresolvedConflicts}</b></div>
  <div class="trust-item"><small>SOURCES</small><b>${tr.independentSources}</b></div>
  <div class="trust-item"><small>SAFETY</small><b>${esc(tr.safetyStatus)}</b></div>
 </div><small class="sub">Freshness: ${esc(tr.sourceFreshness)}</small>`
}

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

function renderProduckCard(t,r){
 const p=t.produck
 if(!p)return ''
 const badges=(p.usedApis||[]).map(api=>'<span class="tag">'+esc(api)+'</span>').join('')
 const fxLine=p.fx?'<span class="tag fx">FX 1 '+esc(p.fx.base)+' = ₹'+esc(p.fx.rate)+' ('+esc(p.fx.date)+')</span>':''
 const tavCompare=p.tavilySnippet
  ?'<div class="pair"><div><small>TAVILY RAW EXCERPT ('+p.tavilySnippet.tokens+' TOKENS)</small><p>'+esc(p.tavilySnippet.content)+'…</p></div><div><small>CLAUSEKEEP DEPENDENCY BUNDLE ('+r.minimum+' TOKENS)</small><p>'+esc(t.evidence.map(n=>n.text).join(' · ').slice(0,500))+'</p></div></div>'
  :''
 return `<article><div class="row"><h2>Produck MCP multi-service composition</h2><small>${esc((p.usedApis||[]).length+' live APIs')}</small></div><div class="tags">${badges}${fxLine}</div>${tavCompare}</article>`
}

function renderMatrixCard(matrix){
 if(!matrix||!matrix.length)return ''
 return `<article class="scroll"><h2>Conditional Evaluation Matrix</h2><table><thead><tr><th>Offer</th><th>Price</th><th>Monthly</th><th>Decision</th><th>Reason</th></tr></thead><tbody>${matrix.map(m=>`<tr><td><strong>${esc(m.name)}</strong></td><td>${m.price!==null?'$'+m.price:'—'}</td><td>${m.hasMonthly?'✓':'✕'}</td><td><span class="pill ${m.decision==='ELIGIBLE'?'good':m.decision==='REJECTED'||m.decision==='OVER_BUDGET'?'bad':''}">${esc(m.decision)}</span></td><td>${esc(m.reason)}</td></tr>`).join('')}</tbody></table></article>`
}

function render(r,a){
 const {trace:t,...agent}=r
 const live=a.mode==='live',produck=a.mode==='produck',nodes=t.evidence,conflictSet=new Set(t.conflicts||[])
 const roleLabel=(n,idx)=>{
  if(conflictSet.has(n.id))return 'conflicting claim'
  if(idx===0)return 'primary match'
  return n.kind==='header'?'column header':n.kind==='note'?(produck&&!t.produck?.tavilySnippet?'discovered routes':'footnote'):n.kind
 }
 const node=(n,idx)=>'<button type="button" class="node '+esc(n.kind)+(conflictSet.has(n.id)?' conflict':'')+'" data-id="'+esc(n.id)+'"><small>'+esc(n.id)+' / '+esc(roleLabel(n,idx))+'</small>'+esc(n.text.slice(0,110))+(n.text.length>110?'…':'')+'</button>'
 const sourceLog=t.sources?.length
  ?t.sources.map(s=>'<p>'+esc(s.site)+' · '+(s.ok?'Retrieved':'Unavailable')+(s.summary?' — '+esc(s.summary):'')+'</p>').join('')
  :'<p>Controlled fixture · Northstar ('+esc(a.change)+')</p>'
 const altLog=t.alternatives?.length
  ?'<p><strong>Other accessible docs:</strong></p>'+t.alternatives.map(x=>'<p>'+esc(x.source)+' ('+esc(x.status)+', score '+x.score+') · '+esc(x.top)+'</p>').join('')
  :''
 const warnCount=t.safetyWarnings?.length||0
 const safetyPill='<span class="tag '+(warnCount?'warn':'safe')+'">'+(warnCount?'⚠ '+warnCount+' untrusted directive(s) isolated':'✓ 0 injection markers')+'</span>'
 const highlightContext=nodes.map(n=>n.kind==='note'||conflictSet.has(n.id)?'<mark>'+esc(n.text)+'</mark>':esc(n.text)).join(' · ')
 $('results').innerHTML=`
 <article class="hero"><div class="row"><small>${a.byoe?'BRING YOUR OWN EVIDENCE':produck?'PRODUCK MCP ROUTER':live?'LIVE DOCUMENTATION':'NORTHSTAR / '+esc(a.change.toUpperCase())}</small><span class="pill ${['MATCH','SUPPORTED'].includes(r.status)?'good':''}">${esc(r.status.replaceAll('_',' '))}</span></div>
 <h2>${esc(r.reason)}</h2>
 ${renderDiff(last,{a,r})}
 ${metrics([['Source spans',t.passages],['Packet / budget',(r.packet?r.minimum:'—')+' / '+a.budget],['Full text tokens',t.fullTokens]])}</article>
 ${renderMatrixCard(t.matrix)}
 ${renderProduckCard(t,r)}
 <article><div class="row"><h2>Evidence map</h2><span class="row">${safetyPill}<small>${nodes.length} selected spans</small></span></div>
 ${nodes.length?'<div class="graph"><div>'+node(nodes[0],0)+'</div><div>'+nodes.slice(1).map((n,i)=>node(n,i+1)).join('')+'</div></div>':''}
 <div id="inspector"></div>
 ${t.missing.length?'<p>Unresolved links · '+esc(t.missing.join(', '))+'</p>':''}
 <p class="sub">${r.packet?'Included in agent packet':'Diagnostic preview only · no packet returned'} · ${r.minimum} tokens to pack</p>
 ${(live||produck)&&t.fetched?'<a target="_blank" rel="noopener" href="'+esc(r.source)+'">Open source ↗</a> <small>'+esc(t.fetched)+'</small>':''}
 </article>
 <article><h2>Passage vs. complete context</h2><div class="pair"><div><small>TOP PASSAGE</small><p>${esc(t.baseline||'No match')}</p></div><div><small>AGENT PACKET (QUALIFYING CONTEXT HIGHLIGHTED)</small><p>${r.packet?highlightContext:esc(r.status)}</p></div></div>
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

function renderSimulator(){
 if(!lastResult){$('simulatorOut').innerHTML='<article><p>Run a search in Search Studio first.</p></article>';return}
 const {r}=lastResult
 const sim=r.trace.simulator
 const missed=sim.standard.missedContext||[]
 $('simulatorOut').innerHTML=`<article><div class="row"><h2>${esc(lastResult.a.query)}</h2><span class="tag">Deterministic policy comparison</span></div>
 <div class="pair">
  <div>
   <small>STANDARD RETRIEVAL AGENT</small>
   <h3>${esc(sim.standard.decision)}</h3>
   <p>${esc(sim.standard.reason)}</p>
   <p><strong>Seen snippet:</strong> ${esc(sim.standard.claim)}</p>
   ${missed.length?'<p><strong>Missed governing context:</strong><br><mark>'+missed.map(esc).join('<br>')+'</mark></p>':''}
  </div>
  <div>
   <small>CLAUSEKEEP AGENT</small>
   <h3>${esc(sim.clauseKeep.decision)}</h3>
   <p>${esc(sim.clauseKeep.reason)}</p>
   <p><strong>Status:</strong> ${esc(r.status)} · <strong>Packet:</strong> ${r.packet?r.minimum+' tokens':'Refused'}</p>
  </div>
 </div>
 <div class="row actions">
  <button type="button" id="simOpenStudio">Adjust controls in Search Studio</button>
  <button type="button" id="simOpenXray">Test removing footnote in X-Ray</button>
 </div></article>`
 $('simOpenStudio').onclick=()=>showView('studio')
 $('simOpenXray').onclick=()=>showView('xray')
}

function renderXray(){
 if(!lastResult){$('xrayOut').innerHTML='<article><p>Run a search first to inspect dependencies.</p></article>';return}
 const {r}=lastResult,nodes=r.trace.evidence
 $('xrayOut').innerHTML=`<article><div class="row"><h2>Dependency X-Ray · ${esc(r.status)} (${r.minimum} / ${r.budget} tokens)</h2>
 ${excludedNodeIds.length?'<button type="button" id="xrayRestoreAll">Restore all removed spans ('+excludedNodeIds.length+')</button>':''}</div>
 <p class="sub">${esc(r.reason)}</p>
 <div class="actions">${nodes.map((n,i)=>`<div class="card" style="margin-top:10px"><div class="row"><strong>${esc(n.id)} · ${esc(n.kind)}</strong>
  ${i>0?`<button type="button" class="xray-toggle" data-id="${esc(n.id)}">Remove span ✕</button>`:'<small>Primary match</small>'}
 </div><p>${esc(n.text)}</p><small>References: ${esc(n.refs.join(', ')||'none')}</small></div>`).join('')}
 ${excludedNodeIds.length?'<div class="card" style="margin-top:10px"><strong>Removed spans (ablation active):</strong> '+excludedNodeIds.map(esc).join(', ')+'</div>':''}
 </div></article>`
 if($('xrayRestoreAll'))$('xrayRestoreAll').onclick=()=>{excludedNodeIds=[];run()}
 document.querySelectorAll('.xray-toggle').forEach(b=>b.onclick=()=>{
  const id=b.dataset.id
  if(!excludedNodeIds.includes(id))excludedNodeIds.push(id)
  run()
 })
}

// BYOE handlers
const HOSTING_HTML=`<main><h1>Cloud Hosting Comparison 2026</h1>
<section><h2>Provider A</h2><p>Starts at $12/month with monthly billing, custom domains, and free SSL certificate.</p></section>
<section><h2>Provider B</h2><p>Starts at $9/month (<a href="#pb-terms">See terms</a>). Includes custom domain and free SSL certificate.</p><aside id="pb-terms"><p>Billed annually only.</p><p>No month-to-month plan is available.</p></aside></section>
<section><h2>Provider C</h2><p>Costs $18/month with monthly billing and free SSL certificate.</p></section>
<section><h2>Provider D</h2><p>Costs $25/month with monthly billing, custom domains, and free SSL certificate.</p></section>
</main>`
const MD_SAMPLE=`# Edge Compute Pricing\n\nEdge plan costs $8/month[^edge].\n\n[^edge]: Requires annual commitment ($96 upfront). Monthly billing costs $14.`
const CSV_SAMPLE=`Provider,Monthly,Custom Domain,SSL\nHostOne,$11,Yes,Free SSL\nHostTwo,$29,Yes,Free SSL`

$('byoeFormat').onchange=()=>{
 const isUrl=$('byoeFormat').value==='url'
 $('byoeUrlBox').hidden=!isUrl
 $('byoeContentBox').hidden=isUrl
}
$('byoePresetHosting').onclick=()=>{
 $('byoeFormat').value='html';$('byoeFormat').onchange()
 $('byoeContent').value=HOSTING_HTML
 $('byoeQuery').value="Find a hosting provider under $20 monthly that supports custom domains, has a free SSL certificate and doesn't require annual billing"
}
$('byoePresetMarkdown').onclick=()=>{
 $('byoeFormat').value='markdown';$('byoeFormat').onchange()
 $('byoeContent').value=MD_SAMPLE
 $('byoeQuery').value='Edge monthly price'
}
$('byoePresetCsv').onclick=()=>{
 $('byoeFormat').value='csv';$('byoeFormat').onchange()
 $('byoeContent').value=CSV_SAMPLE
 $('byoeQuery').value='HostOne'
}
$('byoeClear').onclick=()=>{activeByoe=null;updateByoeBanner();switchTo(mode);showView('studio');run()}
$('byoeRun').onclick=()=>{
 const fmt=$('byoeFormat').value
 activeByoe=fmt==='url'?{format:'html',url:$('byoeUrl').value.trim()}:{format:fmt,content:$('byoeContent').value}
 $('query').value=$('byoeQuery').value.trim()
 $('budget').value='1024';$('amount').textContent='1024'
 excludedNodeIds=[]
 updateByoeBanner()
 showView('studio')
 run()
}
$('byoePresetHosting').click()

// Time Machine
async function runTimeMachine(){
 $('timelineOut').innerHTML='<article>Loading timeline…</article>'
 const resp=await fetch('/api/v1/time-machine',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({plan:$('tmPlan').value,limit:+$('tmLimit').value,priorFingerprint:$('tmFp').value.trim()||undefined})})
 const d=await resp.json()
 const fpBanner=d.fingerprintCheck?`<article class="hero"><small>PRIOR FINGERPRINT CHECK</small><h2>${esc(d.fingerprintCheck.verdict)}</h2><p>Prior ${esc(d.fingerprintCheck.priorFingerprint)} vs. current ${esc(d.fingerprintCheck.currentFingerprint)}</p></article>`:''
 $('timelineOut').innerHTML=`${fpBanner}<div class="timeline-bar">${d.entries.map(e=>`<div class="timeline-card ${e.invalidatedFromPrior?'stale':''}">
  <div class="row"><strong>${esc(e.date)}</strong><span class="pill ${e.eligible?'good':'bad'}">${e.eligible?'ELIGIBLE':'INELIGIBLE'}</span></div>
  <p><strong>Headline:</strong> ${esc(e.headline)}</p>
  <p><strong>Qualification:</strong> ${esc(e.qualification)}</p>
  <p><strong>Actual:</strong> $${e.price}/mo · <small>fp ${esc(e.fingerprint)}</small></p>
  ${e.invalidatedFromPrior?'<small class="tag warn">Citation invalidated from prior snapshot</small>':''}
 </div>`).join('')}</div>`
}
$('tmRun').onclick=runTimeMachine

// Contradictions
const DEFAULT_CLAIMS=[
 {source:'Official pricing',sourceType:'official',text:'Starter costs $9/month with annual billing ($108 upfront).'},
 {source:'Help center',sourceType:'help_center',text:'Starter monthly billing costs $15/month without annual commitment.'},
 {source:'Blog article',sourceType:'blog',text:'Starter promo $7/month (outdated promotion, expired).'},
 {source:'Comparison website',sourceType:'third_party',text:'Starter listed at $10/month (unverified third-party summary).'}
]
$('contraInput').value=JSON.stringify(DEFAULT_CLAIMS,null,2)
$('contraReset').onclick=()=>{$('contraInput').value=JSON.stringify(DEFAULT_CLAIMS,null,2);runContradictions()}
async function runContradictions(){
 let claims=DEFAULT_CLAIMS
 try{claims=JSON.parse($('contraInput').value)}catch{}
 const resp=await fetch('/api/v1/contradictions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({claims})})
 const d=await resp.json()
 $('contradictionsOut').innerHTML=`<article class="hero"><small>CONTRADICTION INTELLIGENCE</small><h2>${esc(d.summary)}</h2></article>
 <article class="scroll"><h2>Claims by Source Precedence</h2><table><thead><tr><th>Source</th><th>Type</th><th>Period</th><th>Amount</th><th>Claim</th></tr></thead><tbody>${d.claims.map(c=>`<tr><td><strong>${esc(c.source)}</strong></td><td>${esc(c.sourceType)}</td><td>${esc(c.period)}</td><td>${c.amount!==null?'$'+c.amount:'—'}</td><td>${esc(c.text)}</td></tr>`).join('')}</tbody></table></article>
 <article class="scroll"><h2>Detected Pairwise Relations</h2><table><thead><tr><th>From</th><th>To</th><th>Classification</th><th>Explanation</th></tr></thead><tbody>${d.relations.map(r=>`<tr><td>${esc(r.from)}</td><td>${esc(r.to)}</td><td><span class="tag ${r.type==='DIRECT_CONFLICT'?'warn':'safe'}">${esc(r.type)}</span></td><td>${esc(r.explanation)}</td></tr>`).join('')}</tbody></table></article>`
}
$('contraRun').onclick=runContradictions

// Battle Arena
async function runArena(){
 $('arenaOut').innerHTML='<article>Running retrieval strategies…</article>'
 const resp=await fetch('/api/v1/arena',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:$('arenaQuery').value,budget:+$('arenaBudget').value})})
 const d=await resp.json()
 $('arenaOut').innerHTML=`<article class="scroll"><h2>Battle Arena · ${esc(d.query)} @ ${d.budget} tokens</h2>
 <table><thead><tr><th>Strategy</th><th>Tokens</th><th>Spans</th><th>Qualification</th><th>Decision</th><th>Latency</th><th>Est. $/1k calls</th></tr></thead>
 <tbody>${d.strategies.map(s=>`<tr><td><strong>${esc(s.name)}</strong></td><td>${s.tokens}</td><td>${s.spansRecovered} / ${s.requiredSpans}</td><td>${s.qualificationPreserved?'✓ Preserved':'✕ Missed'}</td><td>${esc(s.decision)}</td><td>${s.ms} ms</td><td>$${s.estCostPer1kUsd}</td></tr>`).join('')}</tbody></table></article>`
}
$('arenaRun').onclick=runArena

// Benchmarks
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
  const rows=data.rows,s=data.summary,h=data.holdout,ds=data.diverseSuite,bc=data.baselineComparison
  $('scores').innerHTML=`<article class="hero">${metrics([
   ['Regression suite',data.correct+' / '+s.total],
   ['Holdout suite',h.passed+' / '+h.total],
   ['Diverse unseen suite',ds.passed+' / '+ds.total],
   ['Separated footnotes (CK vs FW)',bc.clauseKeepComplete+'/'+bc.cases+' vs '+bc.fixedWindowComplete+'/'+bc.cases],
   ['Fixed-window leaks',bc.fixedWindowCrossPlanLeaks+' / '+bc.cases],
   ['Token savings',s.tokenSavingsPct===null?'Refused':s.tokenSavingsPct+'%']
  ])}</article>
  <article class="scroll"><h2>Diverse Unseen-Layout Evaluation (${ds.passed} / ${ds.total})</h2><p>Tests multi-plan comparison, conditional filtering, negative feature checks, Vite 6 vs. Vite 7, multi-paragraph footnotes, "See terms" links, Markdown, CSV, universal hosting search, and X-Ray ablation.</p><table><thead><tr><th>Case</th><th>Query</th><th>Status</th><th>Passed</th><th>Tokens</th></tr></thead><tbody>${ds.items.map(i=>`<tr><td>${esc(i.id)}</td><td>${esc(i.query)}</td><td>${esc(i.status)}</td><td>${i.passed?'✓ PASS':'× FAIL'}</td><td>${i.tokens}</td></tr>`).join('')}</tbody></table></article>
  <article class="scroll"><h2>Equal-budget baseline comparison (separated footnotes @ ${bc.budget} tokens)</h2><table><thead><tr><th>Plan</th><th>ClauseKeep tokens</th><th>ClauseKeep complete</th><th>Fixed-window nodes</th><th>Fixed-window complete</th><th>Cross-plan leak</th></tr></thead><tbody>${bc.rows.map(r=>`<tr><td>${esc(r.plan)}</td><td>${r.ckTokens}</td><td>${r.ckComplete?'✓ Yes':'× No'}</td><td>${r.fwNodes}</td><td>${r.fwHasNote?'✓ Yes':'× No'}</td><td>${r.fwLeaked?'⚠ Yes':'✓ None'}</td></tr>`).join('')}</tbody></table></article>
  <article class="scroll"><h2>Controlled regression explorer (${s.completeCorrect}/${s.completeTotal} decisions · ${s.refusalCorrect}/${s.refusalTotal} refusals)</h2><table><thead><tr>${['Search','Scenario','Expected','Returned','Top passage tokens','Packet tokens','Time'].map(k=>'<th>'+k+'</th>').join('')}</tr></thead><tbody>${rows.map(r=>'<tr>'+[r.query,r.scenario,r.expected,(r.correct?'✓ ':'× ')+r.actual,r.baselineTokens,r.returned??'—',r.ms+' ms'].map(c=>'<td>'+esc(c)+'</td>').join('')+'</tr>').join('')}</tbody></table></article>`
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

async function loadProduckIntel(){
 $('produckIntelOut').innerHTML='<article>Loading Produck telemetry…</article>'
 const d=await (await fetch('/api/v1/produck/intelligence')).json()
 const rt=d.runtime
 const apis=Object.entries(rt.apiUsage).map(([k,v])=>`<span class="tag">${esc(k)}: ${v}</span>`).join('')||'<span class="sub">No Produck runtime calls yet in this instance.</span>'
 $('produckIntelOut').innerHTML=`<article class="hero"><small>LIVE HOSTED PRODUCK MCP TELEMETRY</small><h2>Endpoint: ${esc(d.endpoint)} (${d.configured?'Configured':'Header key mode'})</h2>${metrics([['Total runs',rt.totalRuns],['Succeeded / Failed',rt.succeeded+' / '+rt.failed],['Retries recovered',rt.retriesRecovered]])}</article>
 <article><h2>APIs Executed via Produck</h2><div class="tags">${apis}</div><p class="sub" style="margin-top:10px">${esc(d.cliPluginStatus)}</p></article>
 <article class="scroll"><h2>Recent Produck Runtime Executions</h2><table><thead><tr><th>Time</th><th>OK</th><th>Status</th><th>APIs</th><th>Tokens</th><th>Latency</th></tr></thead><tbody>${rt.recentExecutions.map(e=>`<tr><td>${esc(e.ts)}</td><td>${e.ok?'✓':'×'}</td><td>${esc(e.status||e.code||'—')}</td><td>${esc((e.usedApis||[]).join(', '))}</td><td>${e.tokens??'—'}</td><td>${e.ms} ms</td></tr>`).join('')||'<tr><td colspan="6">Run a Produck MCP query in Search Studio to populate live execution telemetry.</td></tr>'}</tbody></table></article>
 <article><h2>Verified Test Suites &amp; Git History</h2><p>${d.verification.testSuites.map(s=>'<code>'+esc(s)+'</code>').join(' ')}</p><pre style="margin-top:10px">${esc(d.verification.gitHistory.join('\n')||'Unavailable inside container image')}</pre></article>`
}

$('sample').textContent="curl -X POST "+location.origin+"/api/v1/search -H 'Content-Type: application/json' -d '"+JSON.stringify({query:'Starter',mode:'fixture',billing:'monthly',limit:10,budget:512})+"'"
$('sampleLive').textContent="curl -X POST "+location.origin+"/api/v1/search -H 'Content-Type: application/json' -d '"+JSON.stringify({query:'Does Vite 6 support Node.js 18?',mode:'live',site:'Vite',runtimeVersion:'18.20.0',budget:512})+"'"
$('sampleProduck').textContent="curl -X POST "+location.origin+"/api/v1/search -H 'Content-Type: application/json' -d '"+JSON.stringify({query:'GitHub GITHUB_TOKEN rate limit per repository',mode:'produck',ownership:'enterprise',budget:512})+"'"
$('mcp').textContent=location.origin+'/mcp'
$('sampleMcp').textContent="curl -X POST "+location.origin+"/mcp -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -d '"+JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'search_evidence',arguments:{query:'Compare Starter and Studio monthly prices',budget:512}}})+"'"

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

const qp=new URLSearchParams(location.search)
if(qp.has('q')||qp.has('mode')){
 const m=qp.get('mode')
 restore({
  ...initial,
  mode:['fixture','live','produck'].includes(m)?m:'fixture',
  profile:qp.get('profile')||'general',
  query:qp.get('q')||initial.query,
  budget:Number(qp.get('budget'))||initial.budget,
  billing:qp.get('billing')||initial.billing,
  change:qp.get('change')||initial.change,
  limit:qp.has('limit')?Number(qp.get('limit')):initial.limit,
  site:qp.get('site')||'',
  ownership:qp.get('ownership')||'unknown',
  planTier:qp.get('planTier')||'unknown',
  runtimeVersion:qp.get('runtimeVersion')||''
 })
}else{
 run()
}
