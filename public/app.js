const $=id=>document.getElementById(id)
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const json=x=>esc(JSON.stringify(x,null,2))
const names=['Starter','Studio','Scale','Launch','Creator','Agency','Solo','Team']
$('plan').innerHTML=names.map(x=>'<option>'+x+'</option>').join('')

let mode='fixture',controller,recent=[],last,lastResult=null,activeTour=-1,excludedNodeIds=[],activeByoe=null,chExcludedIds=[],lastChallenge=null
const fields=['ownership','planTier','runtimeVersion','profile','billing','change','site','limit','budget','query','plan']
const views=['investigation','challenge','studio','simulator','byoe','xray','timeline','contradictions','arena','lab','dev','produckIntel','tourGuide']
let invDocs=[],invExcludedIds=[],invSelectedRow=-1,lastInv=null,devLang='curl',arenaConditionDoc=null

$('themeBtn').onclick=()=>{
 const dark=document.documentElement.dataset.theme==='dark'
 document.documentElement.dataset.theme=dark?'light':'dark'
 $('themeBtn').textContent=dark?'☾ Dark':'☀ Light'
}
$('fullscreenBtn').onclick=async()=>{
 try{
  if(!document.fullscreenElement){await document.documentElement.requestFullscreen();$('fullscreenBtn').textContent='✕ Exit Full'}
  else{await document.exitFullscreen();$('fullscreenBtn').textContent='⛶ Present'}
 }catch{}
}
document.addEventListener('fullscreenchange',()=>{$('fullscreenBtn').textContent=document.fullscreenElement?'✕ Exit Full':'⛶ Present'})
document.addEventListener('keydown',e=>{
 if(e.key==='/'&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)){
  e.preventDefault();showView('investigation');$('invQuery').focus()
 }
 if(e.key==='Escape'){
  if(document.fullscreenElement)$('fullscreenBtn').textContent='⛶ Present'
  if(activeFeatureIdx>=0){activeFeatureIdx=-1;clearTourSpotlight();$('tourDock').hidden=true}
 }
})

$('menuBtn').onclick=()=>{
 const open=$('navigation').classList.toggle('expanded')
 $('menuBtn').setAttribute('aria-expanded',String(open))
}
function showView(view,guided=false){
 $('navigation').classList.remove('expanded')
 $('menuBtn').setAttribute('aria-expanded','false')
 clearTourSpotlight()
 if(!guided){
  activeFeatureIdx=-1
  $('tourDock').hidden=true
 }
 for(const v of views){
  const el=$(v+'View')
  if(el)el.hidden=v!==view
 }
 document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('on',b.dataset.view===view))
 if(guided&&['lab','timeline','contradictions','arena','produckIntel'].includes(view))return
 if(view==='challenge'&&!guided&&!lastChallenge)runChallenge()
 if(['studio','simulator','xray'].includes(view)&&!lastResult&&!guided&&mode==='fixture'&&!activeByoe)run()
 if(view==='lab')lab()
 if(view==='simulator')renderSimulator()
 if(view==='xray')renderXray()
 if(view==='timeline')runTimeMachine()
 if(view==='contradictions')runContradictions()
 if(view==='arena')runArena()
 if(view==='produckIntel')loadProduckIntel()
 if(view==='tourGuide')renderTourGuide()
}

document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>showView(b.dataset.view))

fetch('/api/v1/produck/status').then(r=>r.ok?r.json():null).then(s=>{
 if(!s)return
 $('produckState').textContent=s.configured?'Server/shared presets active':'Paste key from agentic.tryproduck.com/quickstart'
}).catch(()=>{})

function input(){
 const a=Object.fromEntries(fields.map(id=>[id,$(id).value]))
 const out={...a,mode,budget:+a.budget,limit:+a.limit,excludedNodeIds:[...excludedNodeIds]}
 if(activeByoe){
  out.byoe=activeByoe
  delete out.limit
  delete out.billing
  out.change='normal'
 }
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

function restore(a,tourIdx=-1,autoRun=true){
 activeTour=tourIdx
 excludedNodeIds=[]
 if(!a.byoe)activeByoe=null
 document.querySelectorAll('#tour button').forEach((b,i)=>b.classList.toggle('on',i===activeTour))
 switchTo(a.mode||'fixture')
 fields.forEach(id=>{if(a[id]!==undefined)$(id).value=a[id]})
 updateByoeBanner()
 if(!autoRun){
  $('message').textContent='Press Search to run this Produck query using credits.'
  return
 }
 run()
}

const initial=input()
$('reset').onclick=$('demo').onclick=()=>{activeByoe=null;restore(initial)}
$('live').onclick=()=>{activeByoe=null;restore({...initial,mode:'live',site:'',ownership:'unknown',planTier:'unknown',runtimeVersion:'',query:'GitHub GITHUB_TOKEN rate limit per repository'})}
$('produckBtn').onclick=()=>{activeByoe=null;restore({...initial,mode:'produck',ownership:'unknown',planTier:'unknown',runtimeVersion:'',query:'GitHub GITHUB_TOKEN rate limit per repository'})}

const explorerSteps=[
 ['1. Headline trap ($9* vs $15)',{...initial}],
 ['2. Removed note / budget refusal',{...initial,change:'missing'}],
 ['3. Live Vite 6 vs 7 / Cloudflare',{...initial,mode:'live',site:'Cloudflare',planTier:'paid',query:'CPU time per HTTP request'}],
 ['4. Produck MCP (4 APIs + bundle)',{...initial,mode:'produck',ownership:'unknown',query:'GitHub GITHUB_TOKEN rate limit per repository'}]
]
$('tour').replaceChildren(
 Object.assign(document.createElement('small'),{textContent:'Guided demo:'}),
 ...explorerSteps.map(([label,cfg],i)=>{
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
 ['Paid annually @ $10',{...initial,billing:'annual',query:'Can I buy Starter for $10 per month paid annually?'}],
 ['Missing footnote',{...initial,change:'missing'}],
 ['Live: Vite 6 + Node 18',{...initial,mode:'live',site:'Vite',runtimeVersion:'18.20.0',query:'Does Vite 6 support Node.js 18?'}],
 ['Live: Vite 7 + Node 18',{...initial,mode:'live',site:'Vite',runtimeVersion:'18.20.0',query:'Does Vite 7 support Node.js 18?'}],
 ['Live: Cloudflare CPU',{...initial,mode:'live',site:'Cloudflare',planTier:'unknown',query:'CPU time per HTTP request'}],
 ['Produck: GitHub rate limit',{...initial,mode:'produck',ownership:'unknown',query:'GitHub GITHUB_TOKEN rate limit per repository'}],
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
 const query=$('query').value
 if(/\b(?:paid|billed) annually\b|annual billing/i.test(query))$('billing').value='annual'
 else if(/\bmonthly\b/i.test(query))$('billing').value='monthly'
 const amount=query.match(/(?:under|below|at most|for|within|less than)\s*\$(\d+(?:\.\d+)?)/i)
 if(amount)$('limit').value=amount[1]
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
 $('bannerClearByoe').onclick=()=>restore(initial)
}

async function run(){
 if(!$('search').reportValidity())return
 const a=input()
 const liveOrProd=mode==='live'||mode==='produck'||Boolean(activeByoe)
 $('ownerLabel').hidden=!liveOrProd||!/github_token/i.test(a.query)||!!(mode==='live'&&a.site&&a.site!=='GitHub')
 $('tierLabel').hidden=!liveOrProd||!/cpu/i.test(a.query)||!!(mode==='live'&&a.site&&a.site!=='Cloudflare')
 $('nodeLabel').hidden=!liveOrProd||!/node/i.test(a.query)||!!(mode==='live'&&a.site&&a.site!=='Vite')
 $('amount').textContent=a.budget
 if(!$('studioView').hidden&&!activeByoe)syncUrl(a)
 $('shareBtn').disabled=Boolean(activeByoe)
 controller?.abort()
 lastResult=null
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

function moneySym(cur){return {USD:'$',EUR:'€',GBP:'£',INR:'₹'}[cur]||'$'}
function renderMatrixCard(matrix){
 if(!matrix||!matrix.length)return ''
 return `<article class="scroll"><h2>Conditional Evaluation Matrix</h2><table><thead><tr><th>Offer</th><th>Price</th><th>Monthly</th><th>Decision</th><th>Reason</th></tr></thead><tbody>${matrix.map(m=>`<tr><td><strong>${esc(m.name)}</strong></td><td>${m.price!==null?esc(moneySym(m.currency))+m.price:'—'}</td><td>${m.hasMonthly?'✓':'✕'}</td><td><span class="pill ${m.decision==='ELIGIBLE'?'good':m.decision==='REJECTED'||m.decision==='OVER_BUDGET'?'bad':''}">${esc(m.decision)}</span></td><td>${esc(m.reason)}</td></tr>`).join('')}</tbody></table></article>`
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
$('byoeClear').onclick=()=>{showView('studio');restore(initial)}
$('byoeRun').onclick=()=>{
 const fmt=$('byoeFormat').value
 activeByoe=fmt==='url'?{format:'html',url:$('byoeUrl').value.trim()}:{format:fmt,content:$('byoeContent').value}
 switchTo('fixture')
 $('query').value=$('byoeQuery').value.trim()
 $('budget').value='1024';$('amount').textContent='1024'
 excludedNodeIds=[]
 updateByoeBanner()
 showView('studio')
 run()
}
$('byoePresetHosting').click()

// Time Machine 2.0
const TM_V1=`<main><section><h2>AlphaCloud</h2><p>AlphaCloud monthly billing costs $15/month with 30-day refund and no annual commitment.</p></section></main>`
const TM_V2=`<main><section><h2>AlphaCloud</h2><p>AlphaCloud monthly billing costs $19/month (<a href="#r1">*</a>) with 30-day refund.</p><aside id="r1">* Price increased $4/mo effective Jan 2027; annual plan $180/yr.</aside></section></main>`
$('tmDocV1').value=TM_V1
$('tmDocV2').value=TM_V2
let tmMode='custom'
$('tmModeCustom').onclick=()=>{tmMode='custom';$('tmModeCustom').classList.add('on');$('tmModeSim').classList.remove('on');$('tmCustomBox').hidden=false;$('tmSimBox').hidden=true;runTimeMachine()}
$('tmModeSim').onclick=()=>{tmMode='sim';$('tmModeSim').classList.add('on');$('tmModeCustom').classList.remove('on');$('tmCustomBox').hidden=true;$('tmSimBox').hidden=false;runTimeMachine()}

async function runTimeMachine(){
 $('timelineOut').innerHTML='<article>Analyzing document revisions…</article>'
 const body=tmMode==='custom'
  ?{query:$('tmCustomQuery').value,limit:+$('tmCustomLimit').value,billing:'monthly',docV1:{format:'html',content:$('tmDocV1').value},docV2:{format:'html',content:$('tmDocV2').value}}
  :{plan:$('tmPlan').value,limit:+$('tmLimit').value,priorFingerprint:$('tmFp').value.trim()||undefined}
 const resp=await fetch('/api/v1/time-machine',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
 const d=await resp.json()
 if(!resp.ok){$('timelineOut').innerHTML=`<article><p>${esc(d.error||'Failed to diff revisions')}</p></article>`;return}
 if(d.mode==='CUSTOM_VERSION_DIFF'){
  const vd=d.versionDiff
  $('timelineOut').innerHTML=`<article class="hero"><div class="row"><small>CUSTOM VERSION DIFF</small><span class="pill ${vd.decisionFlipped?'bad':'good'}">${vd.decisionFlipped?'DECISION FLIPPED':'DECISION STABLE'}</span></div>
   <h2>${esc(d.query)} (Limit $${d.limit}/mo)</h2>
   ${metrics([
    ['V1 Price',vd.priceV1!==null?'$'+vd.priceV1:'—'],
    ['V2 Price',vd.priceV2!==null?'$'+vd.priceV2:'—'],
    ['Delta',vd.priceDelta!==null?(vd.priceDelta>=0?'+$':'-$')+Math.abs(vd.priceDelta):'—'],
    ['Decision Shift',d.v1.decision+' → '+d.v2.decision],
    ['Packet Status',vd.packetInvalidated?'INVALIDATED':'STILL VALID']
   ])}</article>
   <article><div class="pair">
    <div><small>VERSION 1 · ${esc(d.v1.fingerprint)}</small><h3>${esc(d.v1.decision)}</h3><p>${esc(d.v1.reason)}</p></div>
    <div><small>VERSION 2 · ${esc(d.v2.fingerprint)}</small><h3>${esc(d.v2.decision)}</h3><p>${esc(d.v2.reason)}</p></div>
   </div>
   ${vd.addedConditions?.length?`<p style="margin-top:12px"><strong>Added / changed passages:</strong><br>${vd.addedConditions.map(x=>`<mark>+ ${esc(x)}</mark>`).join('<br>')}</p>`:''}
   ${vd.removedConditions?.length?`<p><strong>Removed passages:</strong><br>${vd.removedConditions.map(x=>`<span class="tag warn">− ${esc(x)}</span>`).join('<br>')}</p>`:''}
   </article>`
  return
 }
 const fpBanner=d.fingerprintCheck?`<article class="hero"><small>PRIOR FINGERPRINT CHECK</small><h2>${esc(d.fingerprintCheck.verdict)}</h2><p>Prior ${esc(d.fingerprintCheck.priorFingerprint)} vs. current ${esc(d.fingerprintCheck.currentFingerprint)}</p></article>`:''
 $('timelineOut').innerHTML=`<article class="hero"><small>SIMULATED NORTHSTAR REVISION TIMELINE (Dec 28–30)</small><h2>${esc(d.plan)} · Headline $${d.entries[0]?.price}/mo → Actual $${d.entries[2]?.price}/mo</h2></article>
 ${fpBanner}<div class="timeline-bar">${d.entries.map(e=>`<div class="timeline-card ${e.invalidatedFromPrior?'stale':''}">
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
 let claims
 try{claims=JSON.parse($('contraInput').value)}catch{
  $('contradictionsOut').textContent='Invalid JSON. Enter a list of claims or reset the example.'
  return
 }
 if(!Array.isArray(claims)||!claims.length||claims.length>12||claims.some(c=>typeof c?.text!=='string'||!c.text.trim())){
  $('contradictionsOut').textContent='Enter 1 to 12 claims, each with a text field.'
  return
 }
 try{
 const resp=await fetch('/api/v1/contradictions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({claims})})
 const d=await resp.json()
 if(!resp.ok)throw Error(d.error||'Unable to compare claims')
 $('contradictionsOut').innerHTML=`<article class="hero"><small>CONTRADICTION INTELLIGENCE</small><h2>${esc(d.summary)}</h2></article>
 <article class="scroll"><h2>Claims by Source Precedence</h2><table><thead><tr><th>Source</th><th>Type</th><th>Period</th><th>Amount</th><th>Claim</th></tr></thead><tbody>${d.claims.map(c=>`<tr><td><strong>${esc(c.source)}</strong></td><td>${esc(c.sourceType)}</td><td>${esc(c.period)}</td><td>${c.amount!==null?'$'+c.amount:'—'}</td><td>${esc(c.text)}</td></tr>`).join('')}</tbody></table></article>
 <article class="scroll"><h2>Detected Pairwise Relations</h2><table><thead><tr><th>From</th><th>To</th><th>Classification</th><th>Explanation</th></tr></thead><tbody>${d.relations.map(r=>`<tr><td>${esc(r.from)}</td><td>${esc(r.to)}</td><td><span class="tag ${r.type==='DIRECT_CONFLICT'?'warn':'safe'}">${esc(r.type)}</span></td><td>${esc(r.explanation)}</td></tr>`).join('')}</tbody></table></article>`
 }catch(e){$('contradictionsOut').textContent=e.message}
}
$('contraRun').onclick=runContradictions

// Battle Arena 2.0
$('arenaBudget').oninput=()=>$('arenaBudgetVal').textContent=$('arenaBudget').value
async function runArena(){
 try{
 $('arenaOut').innerHTML='<article>Running 4 independent retrieval strategies…</article>'
 const cond=$('arenaChange').value
 const body={
  query:$('arenaQuery').value,
  budget:+$('arenaBudget').value,
  limit:+$('arenaLimit').value,
  billing:$('arenaBilling').value
 }
 body.change=cond==='separated'?'normal':cond
 const resp=await fetch('/api/v1/arena',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
 const d=await resp.json()
 if(!resp.ok)throw Error(d.error||'Search Battle failed')
 $('arenaOut').innerHTML=`<article class="hero"><div class="row"><small>SEARCH BATTLE 2.0 · ${esc(cond.toUpperCase())}</small><span class="tag safe">${esc(d.uniformTokenMethod||'cl100k_base')}</span></div>
 <h2>${esc(d.query)} @ ${d.budget} tokens (Limit $${body.limit}, ${esc(body.billing)})</h2>
 <p class="sub">Zero shared timing or cross-derived answers — each retriever runs independently against identical documents and budgets.</p>
 <div class="scroll" style="margin-top:12px"><table><thead><tr><th>Strategy</th><th>Tokens</th><th>Spans</th><th>Qualification</th><th>Decision</th><th>Latency</th><th>Est. $/1k calls</th></tr></thead>
 <tbody>${d.strategies.map(s=>`<tr><td><strong>${esc(s.name)}</strong></td><td>${s.tokens}</td><td>${s.spansRecovered} / ${s.requiredSpans}</td><td>${s.qualificationPreserved?'✓ Preserved':'✕ Missed'}</td><td>${esc(s.decision)}<br><small class="sub">${esc(s.reason||'')}</small></td><td>${s.ms} ms</td><td>$${s.estCostPer1kUsd}</td></tr>`).join('')}</tbody></table></div></article>`
 }catch(e){$('arenaOut').textContent=e.message}
}
$('arenaRun').onclick=runArena

// Benchmarks + 104-case Independent Evaluation
let report
async function lab(){
 const size=$('size').value,split=$('evalSplit').value
 $('scores').textContent='Evaluating independent benchmark & evaluation suites…'
 $('download').disabled=true
 try{
  const [bResp,eResp]=await Promise.all([
   fetch('/api/v1/benchmark?budget='+size),
   fetch('/api/v1/evaluation?budget='+size+'&split='+split)
  ])
  if(!bResp.ok||!eResp.ok)throw Error()
  const [data,ev]=await Promise.all([bResp.json(),eResp.json()])
  if(size!==$('size').value||split!==$('evalSplit').value)return
  report={benchmark:data,evaluation:ev}
  const ck=ev.strategies.clauseKeep,rows=data.rows,s=data.summary,h=data.holdout,ds=data.diverseSuite,bs=data.blindSuite,bc=data.baselineComparison
  const stratList=[['BM25 Top-1',ev.strategies.bm25Top1],['Fixed Window',ev.strategies.fixedWindow],['Full Page',ev.strategies.fullPage],['ClauseKeep',ev.strategies.clauseKeep]]
  $('scores').innerHTML=`<article class="hero"><div class="row"><small>${ev.split==='frozen'?'FROZEN SUPPLEMENTAL SYNTHETIC SUITE':'INDEPENDENT EVALUATION'} · ${ev.totalCases} LABELED CASES (${ev.domains??ev.domainBreakdown?.length??0} DOMAINS) @ EXACT ${ev.budget} TOKENS</small><span class="tag safe">Silent budget increase: ${ev.silentBudgetIncrease?'Yes':'None (0)'}</span></div>
  ${metrics([
   ['CK Decision accuracy',ck.decisionAccuracy+'%'],
   ['Evidence Precision / Recall',ck.evidencePrecision+'% / '+ck.evidenceRecall+'%'],
   ['Evidence F1',ck.evidenceF1+'%'],
   ['Exception recall',(ck.exceptionRecall??'—')+'%'],
   ['False approval rate',ck.falseApprovalRate+'%'],
   ['Abstention accuracy',ck.abstentionAccuracy+'%'],
   ['Token reduction',ck.tokenReductionPct!==null?ck.tokenReductionPct+'%':'Refused'],
   ['P50 / P95 latency',ck.p50Ms+' / '+ck.p95Ms+' ms']
  ])}</article>
  <article class="scroll"><h2>Fair 4-Strategy Comparison @ Exact ${ev.budget} Tokens (Split: ${esc(ev.split)})</h2><table><thead><tr><th>Strategy</th><th>Decision Acc</th><th>Precision</th><th>Recall</th><th>F1</th><th>Exception Recall</th><th>False Approvals</th><th>Token Reduction</th><th>P95 ms</th></tr></thead><tbody>${stratList.map(([name,st])=>`<tr><td><strong>${esc(name)}</strong></td><td>${st.decisionAccuracy}%</td><td>${st.evidencePrecision}%</td><td>${st.evidenceRecall}%</td><td>${st.evidenceF1}%</td><td>${st.exceptionRecall??'—'}%</td><td>${st.falseApprovalRate}%</td><td>${st.tokenReductionPct!==null?st.tokenReductionPct+'%':'—'}</td><td>${st.p95Ms}</td></tr>`).join('')}</tbody></table></article>
  <article class="hero">${metrics([
   ['Regression suite',data.correct+' / '+s.total],
   ['Holdout suite',h.passed+' / '+h.total],
   ['Blind unseen suite',bs?(bs.passed+' / '+bs.total):'—'],
   ['Diverse suite',ds.passed+' / '+ds.total],
   ['Separated footnotes (CK vs FW)',bc.clauseKeepComplete+'/'+bc.cases+' vs '+bc.fixedWindowComplete+'/'+bc.cases],
   ['Controlled token savings',s.tokenSavingsPct===null?'Refused':s.tokenSavingsPct+'%']
  ])}</article>
  ${bs?`<article class="scroll"><h2>Independent Blind Evaluation — Unseen Documents (${bs.passed} / ${bs.total})</h2><p class="sub">Tests currencies (€), rowspan/colspan HIPAA tables, Markdown pipe tables, PDFs, open-vocabulary terms, strict boundary (&lt; $7 vs &lt; $15), separated annual footnotes, injection isolation, and multi-source conflict.</p><table><thead><tr><th>Case</th><th>Query</th><th>Status</th><th>Passed</th><th>Tokens</th></tr></thead><tbody>${bs.items.map(i=>`<tr><td>${esc(i.id)}</td><td>${esc(i.query)}</td><td>${esc(i.status)}</td><td>${i.passed?'✓ PASS':'× FAIL'}</td><td>${i.tokens}</td></tr>`).join('')}</tbody></table></article>`:''}
  <article class="scroll"><h2>Diverse Unseen-Layout Evaluation (${ds.passed} / ${ds.total})</h2><table><thead><tr><th>Case</th><th>Query</th><th>Status</th><th>Passed</th><th>Tokens</th></tr></thead><tbody>${ds.items.map(i=>`<tr><td>${esc(i.id)}</td><td>${esc(i.query)}</td><td>${esc(i.status)}</td><td>${i.passed?'✓ PASS':'× FAIL'}</td><td>${i.tokens}</td></tr>`).join('')}</tbody></table></article>
  <article class="scroll"><h2>Equal-budget baseline comparison (separated footnotes @ ${bc.budget} tokens)</h2><table><thead><tr><th>Plan</th><th>ClauseKeep tokens</th><th>ClauseKeep complete</th><th>Fixed-window nodes</th><th>Fixed-window complete</th><th>Cross-plan leak</th></tr></thead><tbody>${bc.rows.map(r=>`<tr><td>${esc(r.plan)}</td><td>${r.ckTokens}</td><td>${r.ckComplete?'✓ Yes':'× No'}</td><td>${r.fwNodes}</td><td>${r.fwHasNote?'✓ Yes':'× No'}</td><td>${r.fwLeaked?'⚠ Yes':'✓ None'}</td></tr>`).join('')}</tbody></table></article>
  <article class="scroll"><h2>Controlled regression explorer (${s.completeCorrect}/${s.completeTotal} decisions · ${s.refusalCorrect}/${s.refusalTotal} refusals)</h2><table><thead><tr>${['Search','Scenario','Expected','Returned','Top passage tokens','Packet tokens','Time'].map(k=>'<th>'+k+'</th>').join('')}</tr></thead><tbody>${rows.map(r=>'<tr>'+[r.query,r.scenario,r.expected,(r.correct?'✓ ':'× ')+r.actual,r.baselineTokens,r.returned??'—',r.ms+' ms'].map(c=>'<td>'+esc(c)+'</td>').join('')+'</tr>').join('')}</tbody></table></article>`
  $('download').disabled=false
 }catch{$('scores').textContent='Benchmark unavailable. Please retry.'}
}
$('size').onchange=lab
$('evalSplit').onchange=lab
$('download').onclick=()=>{
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}))
 link.download='clausekeep-'+report.evaluation.split+'-'+report.evaluation.budget+'.json'
 link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}

async function loadProduckIntel(){
 $('produckIntelOut').innerHTML='<article>Loading Produck telemetry…</article>'
 let d
 try{
  const response=await fetch('/api/v1/produck/intelligence')
  d=await response.json()
  if(!response.ok||!d.runtime)throw Error(d.error||'Telemetry unavailable')
 }catch(e){
  $('produckIntelOut').innerHTML='<article><p>'+esc(e.message)+'</p><button type="button" id="retryIntel">Retry telemetry</button></article>'
  $('retryIntel').onclick=loadProduckIntel
  return
 }
 const rt=d.runtime,proof=d.verifiedReplayProof,dev=d.developmentVerification,dh=dev?.diagnostics
 const apis=Object.entries(rt.apiUsage).map(([k,v])=>`<span class="tag">${esc(k)}: ${v}</span>`).join('')||'<span class="sub">No runtime Produck calls yet in this container instance — click Run Live Cold + Replay Check below.</span>'
 const qa=dh?.releaseQA,check=dev?.officialCheck,registry=dev?.registry
 const devHtml=`<article id="developmentVerification">
  <div class="row"><h2>Development workflow replay</h2><span class="tag ${registry?.status==='verified'?'safe':'warn'}">${registry?.status==='verified'?'Verified by Produck':registry?'Unverified':'Registry unavailable'}</span></div>
  ${registry?`<section id="workflowRegistry"><p><strong>${esc(registry.workflow)} · v${registry.version}</strong></p>
  ${metrics([['Registered successes',registry.successfulRuns],['Required successes',2],['Registry status',esc(registry.status)]])}
  <p class="sub">Snapshot from <code>produck journeys</code> · ${esc(registry.observedAt)}</p>
  <p>Produck requires two successful runs without rework on the same variant. Running <code>produck check</code> alone does not register a success.</p></section>`:''}
  ${dev?.currentHarness?`<h3>Current v${dev.currentHarness.version} harness checks</h3><p class="sub">Observed ${esc(dev.currentHarness.observedAt)}</p>${metrics([['Automated passes',dev.currentHarness.automatedPasses],['Automated failures',dev.currentHarness.automatedFailures],['Agent judgment stages',dev.currentHarness.stages.length]])}<p>${esc(dev.currentHarness.note)}</p><ul>${dev.currentHarness.stages.map(stage=>'<li>'+esc(stage.label)+' · exit '+stage.exitCode+' · ASK '+stage.agentJudgments+'</li>').join('')}</ul>`:''}
  ${dev?.reuseLift?`<h3>Development QA cold and replay comparison</h3><p class="sub">One paired experiment · ${esc(dev.reuseLift.observedAt)}</p><div class="scroll"><table><thead><tr><th>Run</th><th>Time (s)</th><th>Completed turns</th><th>Tool events</th><th>Failed commands</th><th>QA checks</th></tr></thead><tbody>${dev.reuseLift.runs.map(r=>'<tr><td>'+esc(r.mode)+'</td><td>'+r.elapsedSeconds+'</td><td>'+r.turns+'</td><td>'+r.toolEvents+'</td><td>'+r.failedCommands+'</td><td>'+r.checksPassed+'/'+r.checksTotal+'</td></tr>').join('')}</tbody></table></div><p>${esc(dev.reuseLift.limitations)}</p>`:''}
  <h3>Recorded release QA · agent reviewed</h3>
  ${check?`<p><strong>${esc(check.workflow)} · v${check.version}</strong> · <a href="https://github.com/devprashant19/ClauseKeep/commit/${esc(check.commit)}" target="_blank" rel="noopener">${esc(check.commit.slice(0,7))}</a> · ${esc(check.observedAt)}</p>
  <p>Both QA phases completed. Produck returned <code>ASK</code> for every criterion. The agent reviewed the command output. Produck recorded no automated verdict.</p>
  ${metrics([['Agent judgments',check.judgments.length],['Automated passes',check.stages.reduce((n,s)=>n+s.passed,0)]])}
  <details id="harnessEvidence"><summary>Review all ${check.judgments.length} checks and harness totals</summary>
   <ol>${check.judgments.map(j=>'<li>'+esc(j)+'</li>').join('')}</ol>
   ${check.stages.map(s=>`<p><strong>${esc(s.label)}</strong> <code>${esc(s.flag)}</code> · exit ${s.exitCode}<br>${s.passed} passed · ${s.failed} failed · ASK ${s.ask.map(i=>'check-'+i).join(', ')}</p>`).join('')}
   <p class="sub">Completion repeats the two phase judgments. Exit 2 means the harness deferred judgment. No automated pass rate or time savings are available.</p>
  </details>`:''}
  ${dh?`<h3>Local Produck diagnostics · v${esc(dh.version)}</h3>
   <p class="sub">Snapshot from <code>produck doctor</code> and workflow discovery · ${esc(dh.observedAt)}. These checks measure the installation.</p>
   ${metrics([
    ['Diagnostics passed',dh.checksPassed+' / '+dh.checksTotal],
    ['Warnings / failures',dh.warnings+' / '+dh.failures],
    ['Codex hooks',dh.hooksTrusted?'Trusted':'Check required'],
    ['Hosted judge',dh.hostedJudgeLinked?'Linked':'Check required'],
    ['Trace upload',dh.traceUploadOk?'Ready':'Check required'],
    ['Saved workflows',dh.personalWorkflowsCount],
    ['Matching network services',dh.networkServicesMatched]
   ])}
   <p class="sub">History mapping reported one error. Earlier task errors triggered a warning.</p>`:''}
 </article>`
 const qaHtml=qa?`<article id="releaseQa"><div class="row"><h2>Release QA</h2><span class="tag">Independent checks</span></div>
  <p class="sub">Tested <a href="https://github.com/devprashant19/ClauseKeep/commit/${esc(qa.commit)}" target="_blank" rel="noopener">${esc(qa.commit.slice(0,7))}</a> · ${esc(qa.observedAt)} · Excluded from Produck replay metrics</p>
  ${metrics([['Tests passed',qa.testsPassed+' / '+qa.testsTotal],['Known production vulnerabilities',qa.knownProductionVulnerabilities],['Live health','HTTP '+qa.health],['Live readiness','HTTP '+qa.ready]])}
 </article>`:''
 const proofHtml=proof?`<article>
  <div class="row"><h2>Recorded API replay (n=${proof.replaySampleCount||1} · ${esc(proof.gitCommit)})</h2><span class="tag safe">${esc(proof.replayStatus)} · ${proof.rpcCold} → ${proof.rpcReplay} RPC</span></div>
  ${metrics([
   ['Cold discovery latency',proof.coldMs+' ms'],
   ['Replay latency (avg of '+(proof.replaySampleCount||1)+')',(proof.avgReplayMs??proof.replayMs)+' ms'],
   ['Latency lift (avg)',proof.latencyLiftPct+'% faster'],
   ['Historical single run',proof.historicalSingleRun?(proof.historicalSingleRun.coldMs+' → '+proof.historicalSingleRun.replayMs+' ms ('+proof.historicalSingleRun.latencyLiftPct+'%)'):'—'],
   ['RPC reduction',proof.rpcReductionPct+'% ('+proof.rpcCold+'→'+proof.rpcReplay+')'],
   ['Fingerprint match',proof.fingerprintMatch?'✓ Verified':'✕']
  ])}
  ${proof.repeatedRuns?.length?`<table style="margin-top:12px"><thead><tr><th>Replay Run</th><th>Latency</th><th>RPCs</th><th>Status</th><th>Fingerprint Match</th></tr></thead><tbody>${proof.repeatedRuns.map(r=>`<tr><td>#${r.run}</td><td>${r.replayMs} ms</td><td>${r.rpcCount}</td><td>${esc(r.status)}</td><td>${r.fingerprintMatch?'✓':'✕'}</td></tr>`).join('')}</tbody></table>`:''}
 </article>`:''
 const liveReplayHtml=rt.recentReplays?.length?`<article class="scroll"><h2>Live Container Replay Log</h2><table><thead><tr><th>Time</th><th>Recipe</th><th>Cold</th><th>Replay</th><th>Lift</th><th>RPCs</th></tr></thead><tbody>${rt.recentReplays.map(r=>`<tr><td>${esc(r.ts)}</td><td>${esc(r.recipeId)}</td><td>${r.coldMs} ms</td><td>${r.replayMs} ms</td><td>${r.latencyLiftPct}%</td><td>${r.rpcCold}→${r.rpcReplay}</td></tr>`).join('')}</tbody></table></article>`:''
 $('produckIntelOut').innerHTML=`<article class="hero"><small>RUNTIME PRODUCK MCP ROUTER · ${esc(d.endpoint)}</small><h2>${d.configured?'Secret Manager / Demo Key Configured':'Bring-Your-Own Header Key Mode'}</h2>${metrics([['Total live runs',rt.totalRuns],['Succeeded / Failed',rt.succeeded+' / '+rt.failed],['Replay runs / RPCs saved',rt.replayRuns+' / '+rt.rpcSaved],['Runtime lift',rt.reuseLiftPct!==null?rt.reuseLiftPct+'%':'No live samples']])}<div class="row actions" style="margin-top:14px"><button type="button" id="runLiveReplayBtn" class="primary">Run Live Cold + Replay Check ↗</button><small id="liveReplayMsg" style="color:#c4d8cf"></small></div></article>
 ${devHtml}
 ${qaHtml}
 ${proofHtml}
 ${liveReplayHtml}
 <article><h2>APIs Executed via Produck</h2><div class="tags">${apis}</div></article>
 <article class="scroll"><h2>Recent Produck Runtime Executions</h2><table><thead><tr><th>Time</th><th>OK</th><th>Status</th><th>APIs</th><th>Tokens</th><th>Latency</th></tr></thead><tbody>${rt.recentExecutions.map(e=>`<tr><td>${esc(e.ts)}</td><td>${e.ok?'✓':'×'}</td><td>${esc(e.status||e.code||'—')}</td><td>${esc((e.usedApis||[]).join(', '))}</td><td>${e.tokens??'—'}</td><td>${e.ms} ms</td></tr>`).join('')||'<tr><td colspan="6">Run a Produck MCP query or click Run Live Cold + Replay Check above.</td></tr>'}</tbody></table></article>
 <article><h2>Verified Test Suites &amp; Git History</h2><p>${d.verification.testSuites.map(s=>'<code>'+esc(s)+'</code>').join(' ')}</p><pre style="margin-top:10px">${esc(d.verification.gitHistory.join('\n')||'Unavailable inside container image')}</pre></article>`
 $('runLiveReplayBtn').onclick=async()=>{
  const msg=$('liveReplayMsg'),button=$('runLiveReplayBtn')
  button.disabled=true
  msg.textContent='Running cold discovery + warm replay against Produck MCP…'
  try{
   const q='GitHub GITHUB_TOKEN rate limit per repository'
   const cold=await fetch('/api/v1/produck/workflow',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:q,ownership:'enterprise',budget:512})})
   if(!cold.ok)throw Error((await cold.json()).error||'Cold run failed. Replay skipped.')
   const rep=await fetch('/api/v1/produck/replay',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:q,ownership:'enterprise',budget:512})})
   if(!rep.ok)throw Error((await rep.json()).error||'Replay unavailable')
   const run=await rep.json()
   await loadProduckIntel()
   if($('liveReplayMsg'))$('liveReplayMsg').textContent=run.replayed?'Replay complete · '+run.result.status+' · '+run.rpcCount+' RPC':'Discovery ran again. No replay savings verified.'
  }catch(e){msg.textContent=e.message}finally{button.disabled=false}
 }
}

const devSnippets={
 curl:()=>"curl -X POST "+location.origin+"/api/v1/investigate -H 'Content-Type: application/json' -d '"+JSON.stringify({query:'Find hosting under $30 with SSO and without annual commitment',documents:[{name:'pricing.html',format:'html',content:'<main><section><h2>CloudBox Pro</h2><p>Costs $19/month with monthly billing, SSO, MFA and a 30-day refund without annual commitment.</p></section></main>'}]})+"'",
 js:()=>`const resp = await fetch(${JSON.stringify(location.origin+'/api/v1/investigate')}, {\n  method: 'POST',\n  headers: { 'Content-Type': 'application/json' },\n  body: JSON.stringify({\n    query: 'Find hosting under $30 monthly with SSO, MFA, 30-day refund, and without annual commitment',\n    sortBy: 'cheapest_eligible',\n    documents: [{ name: 'pricing.html', format: 'html', content: '<main><section><h2>CloudBox Pro</h2><p>Costs $19/month with monthly billing, SSO, MFA and a 30-day refund without annual commitment.</p></section></main>' }]\n  })\n});\nconst packet = await resp.json();`,
 py:()=>`import requests\nr = requests.post(${JSON.stringify(location.origin+'/api/v1/investigate')}, json={\n  "query": "Find hosting under $30 monthly with SSO, MFA, 30-day refund, and without annual commitment",\n  "documents": [{"name": "pricing.html", "format": "html", "content": "<main><section><h2>CloudBox Pro</h2><p>Costs $19/month with monthly billing, SSO, MFA and a 30-day refund without annual commitment.</p></section></main>"}]\n})\nprint(r.json()["matrix"])`
}
function renderDevCode(){
 $('sample').textContent=devSnippets[devLang]()
 $('devLangCurl').classList.toggle('on',devLang==='curl')
 $('devLangJs').classList.toggle('on',devLang==='js')
 $('devLangPy').classList.toggle('on',devLang==='py')
}
$('devLangCurl').onclick=()=>{devLang='curl';renderDevCode()}
$('devLangJs').onclick=()=>{devLang='js';renderDevCode()}
$('devLangPy').onclick=()=>{devLang='py';renderDevCode()}
renderDevCode()
$('samplePacket').textContent=JSON.stringify({decision:'ELIGIBLE',candidate:'CloudBox Pro',verifiedConstraints:5,missingConstraints:[],conflicts:[],evidence:[{source:'pricing.html',section:'CloudBox Pro',text:'Costs $19/month with monthly billing, SSO, and 99.95% uptime.'},{source:'refunds.md',section:'CloudBox Professional',text:'Offers a 30-day money-back guarantee without annual commitment.'}],tokens:184},null,2)
$('sampleLive').textContent="curl -X POST "+location.origin+"/api/v1/search -H 'Content-Type: application/json' -d '"+JSON.stringify({query:'Does Vite 6 support Node.js 18?',mode:'live',site:'Vite',runtimeVersion:'18.20.0',budget:512})+"'"
$('sampleProduck').textContent="curl -X POST "+location.origin+"/api/v1/search -H 'Content-Type: application/json' -d '"+JSON.stringify({query:'GitHub GITHUB_TOKEN rate limit per repository',mode:'produck',ownership:'unknown',budget:512})+"'"
$('mcp').textContent=location.origin+'/mcp'
$('sampleMcp').textContent="curl -X POST "+location.origin+"/mcp -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -d '"+JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'investigate_documents',arguments:{query:'Compare Starter and Studio monthly prices',budget:512,documents:[{name:'pricing.html',format:'html',content:'<main><section><h2>Starter</h2><p>Costs $15/month with monthly billing.</p></section><section><h2>Studio</h2><p>Costs $24/month with monthly billing.</p></section></main>'}]}}})+"'"

function bindCopy(btnId,srcId,label){
 $(btnId).onclick=async()=>{
  try{
   await navigator.clipboard.writeText($(srcId).textContent)
   $(btnId).textContent='Copied ✓'
   setTimeout(()=>{$(btnId).textContent=label},1800)
  }catch{$(btnId).textContent='Select command above'}
 }
}
bindCopy('copy','sample','Copy Code')
bindCopy('copyLive','sampleLive','Copy live curl')
bindCopy('copyProduck','sampleProduck','Copy Produck curl')
bindCopy('copyMcp','sampleMcp','Copy MCP request')

async function downloadAudit(payload,fmt='markdown'){
 if(!payload)return
 try{
 const resp=await fetch('/api/v1/report',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({challenge:payload,format:fmt})})
 if(!resp.ok)throw Error()
 const blob=await resp.blob()
 const link=document.createElement('a')
 link.href=URL.createObjectURL(blob)
 link.download=fmt==='json'?'clausekeep-audit.json':'clausekeep-audit.md'
 link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)
 }catch{window.alert('Audit export failed. Check your connection or retry in a minute.')}
}

$('studioExportMd').onclick=()=>{
 if(!lastResult){$('message').textContent='Run a successful search before exporting evidence.';return}
 const {r,a}=lastResult
 downloadAudit({query:a.query,source:r.source,budget:a.budget,fingerprint:r.fingerprint,clausekeep:{status:r.status,reason:r.reason,tokens:r.minimum,evidence:r.trace.evidence,missing:r.trace.missing,exceptions:r.trace.evidence.filter(n=>n.kind==='note').map(n=>n.text)},trustReport:r.trace.trustReport},'markdown')
}

// Live Agent Challenge controller
const CH_HOSTING=`<main><h1>Cloud Hosting Comparison 2026</h1>
<section><h2>Provider A</h2><p>Starts at $12/month with monthly billing, custom domains, and free SSL certificate.</p></section>
<section><h2>Provider B</h2><p>Starts at $9/month (<a href="#pb-terms">See terms</a>). Includes custom domain and free SSL certificate.</p><aside id="pb-terms"><p>Billed annually only.</p><p>No month-to-month plan is available.</p></aside></section>
<section><h2>Provider C</h2><p>Costs $18/month with monthly billing and free SSL certificate.</p></section>
<section><h2>Provider D</h2><p>Costs $25/month with monthly billing, custom domains, and free SSL certificate.</p></section>
</main>`
const CH_EUR=`<main><h1>EU Vault Storage</h1>
<section><h2>EuroNode</h2><p>Costs €14/month with monthly billing, BYOK encryption, and zero-downtime PITR.</p></section>
<section><h2>EuroLock</h2><p>Starts at €8/month (<a href="#el">See terms</a>). Includes BYOK encryption and zero-downtime PITR.</p><aside id="el"><p>Requires annual commitment billed upfront.</p><p>Setup fee applies to monthly trials.</p></aside></section>
</main>`
const CH_MDSLA=`# CloudQueue SLA & Pricing\n\n| Tier | Monthly | Features |\n|---|---|---|\n| Core | $9/mo | 99.95% uptime[^sla] |\n\n[^sla]: Excludes Sunday 02:00 UTC maintenance.\n  Requires annual commitment ($108 upfront); monthly costs $16.`

$('chFormat').onchange=()=>{
 const v=$('chFormat').value
 $('chUrlBox').hidden=v!=='url'
 $('chContentBox').hidden=v==='url'||v==='fixture'
}
$('chPreHosting').onclick=()=>{
 chExcludedIds=[]
 $('chFormat').value='html';$('chFormat').onchange()
 $('chContent').value=CH_HOSTING
 $('chQuery').value='Find a hosting provider under $20 monthly that supports custom domains, has a free SSL certificate and does not require annual billing'
 $('chBudget').value='1024'
 runChallenge()
}
$('chPreEur').onclick=()=>{
 chExcludedIds=[]
 $('chFormat').value='html';$('chFormat').onchange()
 $('chContent').value=CH_EUR
 $('chQuery').value='Find a provider under €18 monthly supporting BYOK encryption and zero-downtime PITR'
 $('chBudget').value='1024'
 runChallenge()
}
$('chPreStrict7').onclick=()=>{
 chExcludedIds=[]
 $('chFormat').value='fixture';$('chFormat').onchange()
 $('chQuery').value='Which plans cost under $7 monthly?'
 $('chBudget').value='512'
 runChallenge()
}
$('chPreMdSla').onclick=()=>{
 chExcludedIds=[]
 $('chFormat').value='markdown';$('chFormat').onchange()
 $('chContent').value=CH_MDSLA
 $('chQuery').value='Core monthly price'
 $('chLimit').value='10';$('chBilling').value='monthly';$('chBudget').value='256'
 runChallenge()
}
$('chFile').onchange=e=>{
 const f=e.target.files?.[0]
 if(!f)return
 const reader=new FileReader()
 if(/\.pdf$/i.test(f.name)){
  $('chFormat').value='pdf';$('chFormat').onchange()
  reader.onload=()=>{
   const b64=String(reader.result||'').split(',')[1]||''
   $('chContent').value=b64
  }
  reader.readAsDataURL(f)
 }else{
  $('chFormat').value=/\.csv$/i.test(f.name)?'csv':/\.md$/i.test(f.name)?'markdown':'html'
  $('chFormat').onchange()
  reader.onload=()=>{$('chContent').value=String(reader.result||'')}
  reader.readAsText(f)
 }
}
$('chRestoreBtn').onclick=()=>{chExcludedIds=[];runChallenge()}
$('chExportMd').onclick=()=>downloadAudit(lastChallenge,'markdown')
$('chExportJson').onclick=()=>downloadAudit(lastChallenge,'json')

let challengeRunId=0
async function runChallenge(){
 const id=++challengeRunId
 lastChallenge=null
 const fmt=$('chFormat').value
 const payload={
  query:$('chQuery').value.trim()||'Starter monthly price',
  budget:+$('chBudget').value,
  limit:+$('chLimit').value,
  billing:$('chBilling').value,
  excludedNodeIds:[...chExcludedIds]
 }
 if(fmt==='url')payload.byoe={format:'html',url:$('chUrl').value.trim()}
 else if(fmt!=='fixture')payload.byoe={format:fmt,content:$('chContent').value}
 $('chSteps').innerHTML='<div class="step-card active"><small>RUNNING</small>Evaluating both agents independently…</div>'
 try{
  const resp=await fetch('/api/v1/challenge',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})
  const d=await resp.json()
  if(id!==challengeRunId)return
  if(!resp.ok)throw Error(d.error||'Challenge evaluation failed')
  lastChallenge=d
  $('chRestoreBtn').hidden=!chExcludedIds.length
  $('chSteps').innerHTML=d.steps.map((s,i)=>`<div class="step-card ${i<=3||chExcludedIds.length?'active':''}"><small>STEP ${s.step}</small><b>${esc(s.title)}</b><div class="sub">${esc(s.detail)}</div></div>`).join('')
  const conv=d.conventional,ck=d.clausekeep,cmp=d.comparison
  const missedSet=new Set(cmp.missedClauses.map(m=>m.id))
  const edgesHtml=(d.lineage?.edges||[]).map(e=>`<span class="lineage-chip">${esc(e.from)} [${esc(e.fromKind)}] → <b>${esc(e.relation)}</b> → ${esc(e.to)} [${esc(e.toKind)}]</span>`).join('')
  const spansHtml=(d.sourceSpans||[]).map(sp=>{
   const cls=sp.excluded?'hl-removed':sp.isPrimary?'hl-primary':(sp.kind==='note'&&sp.inEvidence)?'hl-note':''
   const missedBadge=missedSet.has(sp.id)?'<span class="tag warn">MISSED BY CONVENTIONAL</span>':''
   const btn=sp.excluded?`<button type="button" class="ch-restore-one" data-id="${esc(sp.id)}">Restore</button>`
    :sp.inEvidence?`<button type="button" class="ch-remove-one" data-id="${esc(sp.id)}">Remove ✕</button>`:''
   return `<div class="span-row ${cls}"><div><small>${esc(sp.id)} · ${esc(sp.kind)}${sp.anchor?' · #'+esc(sp.anchor):''}</small> ${missedBadge}<div>${esc(sp.text)}</div></div><div>${btn}</div></div>`
  }).join('')
  $('chOut').innerHTML=`<article class="hero"><div class="row"><small>LIVE CHALLENGE · ${esc(d.source)}</small><span class="pill ${cmp.decisionsDiverged?'':'good'}">${cmp.decisionsDiverged?'DECISIONS DIVERGED':'AGENTS AGREED'}</span></div>
   <h2>${esc(d.query)}</h2>
   <p class="sub">${esc(d.coverageMethod)} · Coverage measures recovered source spans. Other relevant evidence may exist.</p>
   ${metrics([
    ['Conventional coverage',conv.completenessPct+'%'],
    ['ClauseKeep coverage',ck.completenessPct+'%'],
    ['Uniform tokens (Conv vs CK)',conv.tokens+' vs '+ck.tokens],
    ['Latency (Conv vs CK)',conv.latencyMs+' vs '+ck.latencyMs+' ms'],
    ['Missed clauses',cmp.missedClauses.length],
    ['Exceptions found',ck.exceptions.length]
   ])}</article>
   <article><div class="pair">
    <div>
     <small>AGENT 1 · CONVENTIONAL RETRIEVER (${conv.tokens} TOKENS · ${conv.latencyMs} MS)</small>
     <h3>${esc(conv.decision)}</h3>
     <p>${esc(conv.reason)}</p>
     <p><strong>Coverage:</strong> ${conv.spansRecovered} / ${conv.totalRequired} (${conv.completenessPct}%)</p>
     ${cmp.missedClauses.length?`<p><strong>Missed governing clauses:</strong><br>${cmp.missedClauses.map(m=>`<mark>${esc(m.id)}: ${esc(m.text)}</mark>`).join('<br>')}</p>`:''}
    </div>
    <div>
     <small>AGENT 2 · CLAUSEKEEP (${ck.tokens} TOKENS · ${ck.latencyMs} MS)</small>
     <h3>${esc(ck.status)}</h3>
     <p>${esc(ck.reason)}</p>
     <p><strong>Coverage:</strong> ${ck.spansRecovered} / ${ck.totalRequired} (${ck.completenessPct}%)${ck.missing.length?` · <span class="tag warn">Missing: ${esc(ck.missing.join(', '))}</span>`:''}</p>
     ${ck.exceptions.length?`<p><strong>Discovered conditions / exceptions:</strong><br>${ck.exceptions.map(x=>`<span class="tag">${esc(x)}</span>`).join(' ')}</p>`:''}
    </div>
   </div></article>
   ${renderMatrixCard(ck.matrix)}
   <article><h2>Exact Source Highlighting, Lineage &amp; Interactive Ablation</h2>
   <p class="sub">Green = primary match; amber = linked governing footnote/exception; red = removed via ablation. Click <strong>Remove ✕</strong> on any governing clause to watch ClauseKeep detect the blind spot immediately.</p>
   <div class="lineage-list">${edgesHtml||'<span class="sub">Single-span lookup (no multi-hop reference edges).</span>'}</div>
   <div style="margin-top:12px">${spansHtml}</div></article>`
  document.querySelectorAll('.ch-remove-one').forEach(b=>b.onclick=()=>{
   const id=b.dataset.id
   if(!chExcludedIds.includes(id))chExcludedIds.push(id)
   runChallenge()
  })
  document.querySelectorAll('.ch-restore-one').forEach(b=>b.onclick=()=>{
   chExcludedIds=chExcludedIds.filter(x=>x!==b.dataset.id)
   runChallenge()
  })
 }catch(e){
  if(id!==challengeRunId)return
  $('chSteps').innerHTML=''
  $('chOut').innerHTML=`<article><p>${esc(e.message)}</p></article>`
 }
}
$('chRun').onclick=()=>{chExcludedIds=[];runChallenge()}
$('chContent').value=CH_HOSTING

// Flagship: Multi-Document Agent Investigation
const INV_PDF_MINI='%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /MediaBox [0 0 612 792] /Contents 5 0 R >> endobj\n4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n5 0 obj << /Length 96 >> stream\nBT /F1 12 Tf 72 720 Td (CloudBox Pro supports custom domain and MFA.) Tj ET\nendstream endobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000229 00000 n \n0000000297 00000 n \ntrailer << /Size 6 /Root 1 0 R >>\nstartxref\n443\n%%EOF'
const INV_PRESET=[
 {name:'pricing.html',format:'html',content:`<main><section><h2>CloudBox Pro</h2><p>Costs $19/month with monthly billing, SSO, and 99.95% uptime.</p></section><section><h2>BetaHost</h2><p>Starts at $12/month (<a href="#b1">*</a>) with SSO.</p><aside id="b1">* Requires 12-month annual commitment only.</aside></section><section><h2>NovaStack</h2><p>Costs $24/month with monthly billing and 30-day refund.</p></section><section><h2>OrbitCloud</h2><p>Costs $35/month with monthly billing, SSO, and 60-day refund.</p></section></main>`},
 {name:'refunds.md',format:'markdown',content:'# Refund & Terms Addendum\n\n## CloudBox Professional\nCloudBox Professional offers a 30-day money-back guarantee without annual commitment.\n\n## BetaHost\nBetaHost refunds: No refunds on annual promo.\n'},
 {name:'terms.pdf',format:'pdf',content:btoa(INV_PDF_MINI)}
]

function renderInvDocCards(indexedDocs){
 const cards=indexedDocs?.length?indexedDocs:invDocs.map(d=>({name:d.name,format:d.format,extractionStatus:'queued',passageCount:'—'}))
 $('invDocCards').innerHTML=cards.map((d,idx)=>`<div class="doc-card"><div class="row"><strong>${esc(d.name)}</strong><span class="tag safe">${esc((d.format||'doc').toUpperCase())}</span></div><small>${esc(d.extractionStatus||'indexed')}${d.totalPages?' · '+d.totalPages+'p':''} · ${d.passageCount??'—'} spans${d.fingerprint?' · '+esc(d.fingerprint):''}</small>${d.warnings?.length?`<small class="tag warn">${esc(d.warnings.join('; '))}</small>`:''}<button type="button" class="inv-rm-doc" data-idx="${idx}" style="margin-top:6px;padding:3px 8px;font-size:.75rem">Remove doc</button></div>`).join('')
 document.querySelectorAll('.inv-rm-doc').forEach(b=>b.onclick=()=>{
  invDocs.splice(+b.dataset.idx,1);invExcludedIds=[];lastInv=null;invRunId++
  if(invDocs.length)runInvestigation()
  else{renderInvDocCards([]);$('invOut').innerHTML='<article><p>Upload a document or click Load 3-Doc SaaS Demo above.</p></article>'}
 })
}

function renderDepSvg(graph,evidence,excludedIds){
 if(!graph?.nodes?.length)return '<p class="sub">No dependency nodes extracted yet.</p>'
 const recNode=graph.nodes.find(n=>n.kind==='recommendation'||n.kind==='decision')||graph.nodes[0]
 const sourceIds=new Set(evidence.map(n=>n.id))
 const leaves=graph.nodes.filter(n=>sourceIds.has(n.id)&&!excludedIds.includes(n.id)).slice(0,12)
 const w=Math.max(760,leaves.length*145),h=240
 const leafEls=leaves.map((n,i)=>{
  const x=75+i*Math.floor((w-150)/Math.max(1,leaves.length-1)),y=168
  const fill=n.kind==='note'?'#f5c542':n.kind==='conflict'||n.kind==='missing'?'#ef4444':'#00d484'
  const shortTxt=String(n.label||'').replace(/^\[[^\]]*\]\s*/,'').slice(0,18)
  return `<line x1="${Math.floor(w/2)}" y1="48" x2="${x}" y2="${y-22}" stroke="var(--line)" stroke-width="1.5"/>
   <g class="svg-node" role="button" tabindex="0" aria-label="Remove evidence: ${esc(n.label)}" data-id="${esc(n.id)}" style="cursor:pointer"><title>${esc(n.label)}</title><rect x="${x-62}" y="${y-22}" width="124" height="44" rx="10" fill="var(--bg)" stroke="${fill}" stroke-width="2"/><text x="${x}" y="${y-4}" text-anchor="middle" fill="var(--muted)" font-size="10">${esc((n.docName||n.id)+' · '+n.kind).slice(0,22)}</text><text x="${x}" y="${y+12}" text-anchor="middle" fill="var(--ink)" font-size="11">${esc(shortTxt)}</text></g>`
 }).join('')
 return `<div class="scroll"><svg class="dep-svg" style="min-width:${w}px" viewBox="0 0 ${w} ${h}" role="group" aria-label="Evidence dependency graph">
  <rect x="${Math.floor(w/2)-110}" y="14" width="220" height="36" rx="10" fill="#102a22" stroke="#00d484" stroke-width="2"/>
  <text x="${Math.floor(w/2)}" y="37" text-anchor="middle" fill="#ecf3f0" font-size="12" font-weight="700">${esc((recNode.label||'Decision').slice(0,30))}</text>
  ${leafEls}
 </svg></div>`
}

function renderInvestigation(d){
 lastInv=d
 $('invExportMd').disabled=!d.trustIndicators
 $('invRestoreNodes').hidden=!invExcludedIds.length
 renderInvDocCards(d.documents)
 const m=d.metrics||{},t=d.trustIndicators||{},ex=d.explanations||{}
 if(!d.trustIndicators){
  $('invOut').innerHTML='<article><h2>'+esc(d.status)+'</h2><p>'+esc(d.reason||'Review the query and uploaded documents.')+'</p></article>'
  return
 }
 const selectedEvIds=new Set((d.matrix?.[invSelectedRow]?.evidenceIds)||[])
 $('invOut').innerHTML=`<article class="hero"><div class="row"><small>MULTI-DOCUMENT INVESTIGATION · ${d.documents.length} DOCS</small><span class="pill ${['MATCH','SUPPORTED','ELIGIBLE'].includes(d.status)||d.decisionState==='ELIGIBLE'?'good':'bad'}">${esc(d.decisionState||d.status)}</span></div>
  <h2>${esc(d.reason)}</h2>
  ${metrics([
   ['Documents indexed',m.documentsIndexed??d.documents.length],
   ['Passages indexed',m.passagesIndexed??'—'],
   ['Packet / Full tokens',(m.packetTokens??'—')+' / '+(m.fullDocTokens??'—')],
   ['Token savings',m.tokenSavingsPct==null?'—':m.tokenSavingsPct+'%'],
   ['Resolved aliases',d.entityResolution?.entities?.length??0],
   ['Latency',(m.latencyMs??'—')+' ms']
  ])}</article>
  <article><h2>Agent Execution Timeline (Live Execution Events)</h2><div class="timeline-bar">${(d.timeline||[]).map(ev=>`<div class="timeline-card"><small>${ev.ms} ms</small><strong>✓ ${esc(ev.label)}</strong><div class="sub">${esc(ev.detail)}</div></div>`).join('')}</div></article>
  <article class="scroll"><h2>Cross-Document Candidate Matrix (Click any row to inspect supporting source passages)</h2>
  <table><thead><tr><th>Candidate</th><th>Effective / mo</th><th>Annual</th><th>SSO</th><th>MFA</th><th>Refund</th><th>Annual Lock-In</th><th>Decision</th><th>Reason / Remediation</th></tr></thead>
  <tbody>${(d.matrix||[]).map((row,idx)=>{const remTxt=Array.isArray(row.remediation)?row.remediation.filter(Boolean).join('; '):(row.remediation||'');return `<tr class="inv-matrix-row ${idx===invSelectedRow?'active-row':''}" data-row="${idx}" style="cursor:pointer;${idx===invSelectedRow?'background:var(--accent-bg)':''}">
   <td><strong>${esc(row.provider)}</strong></td>
   <td>${row.price!=null?esc(moneySym(row.currency))+row.price:'—'}</td>
   <td>${row.annual!==null?esc(moneySym(row.currency))+row.annual:'—'}</td>
   <td>${row.sso===true?'✓':row.sso===false?'✕':'?'}</td>
   <td>${row.mfa===true?'✓':row.mfa===false?'✕':'?'}</td>
   <td>${row.refundDays?row.refundDays+'d':'—'}</td>
   <td>${row.annualLockIn===true?'Yes':row.annualLockIn===false?'No':'?'}</td>
   <td><span class="pill ${row.decision==='ELIGIBLE'?'good':row.decision==='NEEDS_EVIDENCE'?'':'bad'}">${esc(row.decision)}</span></td>
   <td>${esc(row.reason)}${remTxt?`<br><small class="sub">Fix: ${esc(remTxt)}</small>`:''}</td>
  </tr>`}).join('')}</tbody></table></article>
  <article><div class="pair">
   <div><small>EXPLAIN WHY &amp; COUNTERFACTUAL REMEDIATION</small><h3>${esc(ex.selectedCandidate||'No eligible winner')}</h3><p>${esc(ex.whySelected||'')}</p>${(ex.alternatives||[]).slice(0,4).map(a=>`<p><strong>${esc(a.candidate)}</strong> (${esc(a.decision)}): ${esc(a.violatingCondition||a.missingEvidence||'')}${a.remediation?' — <em>'+esc(a.remediation)+'</em>':''}</p>`).join('')}</div>
   <div><small>MEASURABLE TRUST INDICATORS</small><div class="trust-grid" style="margin-top:8px">
    <div class="trust-item"><small>VERIFIED CONDITIONS</small><b>${esc(t.requiredConditionsVerified)}</b></div>
    <div class="trust-item"><small>RESOLVED REFS</small><b>${esc(t.referencesResolved)}</b></div>
    <div class="trust-item"><small>MISSING EVIDENCE</small><b>${t.missingEvidence?.length??0}</b></div>
    <div class="trust-item"><small>CONFLICT CLAIMS</small><b>${t.conflictingClaims??0}</b></div>
    <div class="trust-item"><small>SAFETY STATUS</small><b>${esc(t.safetyStatus)}</b></div>
   </div></div>
  </div></article>
  <article id="candidateSources" tabindex="-1"><h2>${esc(d.matrix?.[invSelectedRow]?.provider||"Source")} · Evidence review</h2><p>${(d.matrix?.[invSelectedRow]?.conditionChecks||[]).map(c=>esc((c.met?"✓ ":"Unverified · ")+c.label)).join(" &nbsp; ")}</p><p class="sub">Select a candidate to inspect its sources. Only passages marked “In packet” are sent in the evidence packet.</p></article>
  <article><h2>Recommendation graph &amp; selected candidate passages</h2><p class="sub">Click any graph node or passage <strong>Remove ✕</strong> button below to simulate missing evidence and watch recommendations recalculate.</p>
  ${renderDepSvg(d.dependencyGraph,d.auditEvidence||d.evidence,invExcludedIds)}
  <div style="margin-top:12px">${(d.auditEvidence||d.evidence||[]).filter(n=>!selectedEvIds.size||selectedEvIds.has(n.id)).map(n=>`<div class="span-row ${selectedEvIds.has(n.id)?'hl-primary':n.kind==='note'?'hl-note':''}"><div><small>${esc(n.id)} · ${esc(n.docName||n.kind)} · ${d.packet?.evidence?.some(e=>(Array.isArray(e)?e[0]:e.id)===n.id)?"In packet":"Audit only"}${n.pageNumber?' · p.'+n.pageNumber:''}${n.section?' · '+esc(n.section):''}</small><div>${esc(n.text)}</div></div><button type="button" class="inv-rm-ev" data-id="${esc(n.id)}">Remove ✕</button></div>`).join('')}</div></article>`

 document.querySelectorAll('.inv-matrix-row td').forEach(td=>td.dataset.label=td.closest('table').tHead.rows[0].cells[td.cellIndex].textContent)
 document.querySelectorAll('.inv-matrix-row').forEach(tr=>tr.onclick=()=>{invSelectedRow=+tr.dataset.row;renderInvestigation(lastInv);$("candidateSources").focus();$("candidateSources").scrollIntoView({block:"start"})})
 document.querySelectorAll('.svg-node,.inv-matrix-row').forEach(el=>{
  el.tabIndex=0
  el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();el.dispatchEvent(new MouseEvent('click',{bubbles:true}))}}
 })
 document.querySelectorAll('.inv-rm-ev,.svg-node').forEach(b=>b.onclick=()=>{
  const id=b.dataset.id
  if(id&&!invExcludedIds.includes(id)){invExcludedIds.push(id);runInvestigation()}
 })
}

let invRunId=0
async function runInvestigation(){
 const id=++invRunId
 lastInv=null
 if(!invDocs.length){renderInvDocCards([]);$('invOut').textContent='Add a document or load the demo to investigate.';return}
 $('invOut').innerHTML='<article>Indexing documents, resolving aliases, and evaluating constraints…</article>'
 try{
  const resp=await fetch('/api/v1/investigate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({

   query:$('invQuery').value.trim()||'Find hosting under $30',
   documents:invDocs,
   sortBy:$('invSort').value,
   budget:+$('invBudget').value,
   excludedNodeIds:[...invExcludedIds]
  })})
  const d=await resp.json()
  if(id!==invRunId)return
  if(!resp.ok)throw Error(d.error||'Investigation failed')
  invSelectedRow=Math.max(0,d.matrix?.findIndex(row=>row.decision==="ELIGIBLE")??0)
  renderInvestigation(d)
 }catch(e){if(id!==invRunId)return;$('invOut').innerHTML=`<article><p>${esc(e.message)}</p></article>`}
}
$('invLoadPreset').onclick=()=>{invDocs=INV_PRESET.map(x=>({...x}));invExcludedIds=[];runInvestigation()}
$('invReset').onclick=()=>{$('invSort').selectedIndex=0;$('invBudget').value=$('invBudget').defaultValue||'1024';invDocs=INV_PRESET.map(x=>({...x}));invExcludedIds=[];$('invQuery').value='Find hosting under $30 monthly with SSO, MFA, 30-day refund, and without annual commitment';runInvestigation()}
$('invRun').onclick=runInvestigation
$('invSort').onchange=runInvestigation
$('invBudget').onchange=runInvestigation
$('invRestoreNodes').onclick=()=>{invExcludedIds=[];runInvestigation()}
$('invChips').querySelectorAll('[data-chip]').forEach(b=>b.onclick=()=>{
 const chip=b.dataset.chip,cur=$('invQuery').value.trim()
 const idx=cur.toLowerCase().indexOf(chip.toLowerCase())
 let next=idx>=0?cur.slice(0,idx)+cur.slice(idx+chip.length):cur
 if(idx<0){
  if(chip.startsWith('between')||chip.startsWith('under'))next=next.replace(/under \$30\b|between \$15 and \$35\b/ig,'')
  if(chip==='with either SSO or MFA')next=next.replace(/with SSO, MFA,?/i,'')
  next+=' '+chip
 }
 $('invQuery').value=next.replace(/\s+,/g,',').replace(/,\s*,/g,',').replace(/,?\s+and\s*$/i,'').replace(/\s+/g,' ').trim()
 runInvestigation()
})
const upload=$('invFiles').closest('label')
upload.ondragover=e=>e.preventDefault()
upload.ondrop=e=>{e.preventDefault();addInvestigationFiles([...e.dataTransfer.files])}
$('invFiles').onchange=e=>{addInvestigationFiles([...e.target.files]);e.target.value=''}
async function addInvestigationFiles(files){
 if(!files.length)return
 if(invDocs.length+files.length>12||files.some(f=>f.size>(/\.pdf$/i.test(f.name)?300000:400000)||!(/\.(?:html?|md|txt|pdf|csv)$/i.test(f.name)))){
  $('invOut').textContent='Use up to 12 HTML, Markdown, CSV, text or PDF files. Maximum 300 KB per PDF or 400 KB per text file.'
  return
 }
 invExcludedIds=[]
 for(const f of files){
  const isPdf=/\.pdf$/i.test(f.name)
  const content=await new Promise(res=>{
   const r=new FileReader()
   if(isPdf){r.onload=()=>res(String(r.result||'').split(',')[1]||'');r.readAsDataURL(f)}
   else{r.onload=()=>res(String(r.result||''));r.readAsText(f)}
  })
  const format=isPdf?'pdf':/\.csv$/i.test(f.name)?'csv':/\.md$/i.test(f.name)?'markdown':/\.txt$/i.test(f.name)?'text':'html'
  invDocs.push({name:f.name,format,content})
 }
 runInvestigation()
}
$('invAddUrl').onclick=()=>{
 const u=$('invUrlInput').value.trim()
 if(!u)return
 invDocs.push({name:u,format:'url',url:u})
 $('invUrlInput').value=''
 runInvestigation()
}
$('invExportJson').onclick=()=>{
 if(!lastInv)return
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([JSON.stringify(lastInv,null,2)],{type:'application/json'}))
 a.download='clausekeep-investigation.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
$('invExportMd').onclick=()=>{
 if(!lastInv?.trustIndicators)return
 downloadAudit({query:lastInv.query,source:lastInv.documents.map(x=>x.name).join(', '),budget:lastInv.budget,fingerprint:lastInv.documents[0]?.fingerprint||'multi-doc',clausekeep:{status:lastInv.decisionState||lastInv.status,reason:lastInv.reason,tokens:lastInv.metrics?.packetTokens||0,evidence:lastInv.evidence,missing:lastInv.missing,exceptions:lastInv.matrix?.flatMap(m=>m.exceptions||[])||[]},trustReport:{conditionsSatisfied:{met:+lastInv.trustIndicators.requiredConditionsVerified.split('/')[0],total:+lastInv.trustIndicators.requiredConditionsVerified.split('/')[1]},resolvedReferences:{resolved:+lastInv.trustIndicators.referencesResolved.split('/')[0],total:+lastInv.trustIndicators.referencesResolved.split('/')[1]},unresolvedConflicts:lastInv.trustIndicators?.conflictingClaims??0,safetyStatus:lastInv.trustIndicators?.safetyStatus||'0 warnings'}},'markdown')
}

// Full In-Depth Interactive Tour Guide (16 Features with Auto-Navigate + Element Highlight)
const TOUR_FEATURES=[
 {
  id:'multi-doc',cat:'core',view:'investigation',target:'#invDocCards',
  badge:'FLAGSHIP · MULTI-DOC SOLVER',
  title:'1. Multi-Document Agent Investigation',
  summary:'Upload up to 12 heterogeneous files (HTML, Markdown, CSV, text, PDFs, public HTTPS URLs) into an isolated session workspace.',
  solves:'Prevents single-page tunnel vision when pricing, refund guarantees, and technical exceptions live across three separate documents.',
  how:'investigator.js runs parse5/Markdown/CSV/unpdf extraction with conservative entity alias merging (CloudBox Pro ⇄ CloudBox Professional) and WeakMap lineage.',
  tryIt:'Click any candidate row inside the comparison matrix below to highlight its exact supporting source passages.',
  setup:()=>{if(!invDocs.length){invDocs=INV_PRESET.map(x=>({...x}))}invExcludedIds=[];runInvestigation()}
 },
 {
  id:'constraints',cat:'core',view:'investigation',target:'#invChips',
  badge:'ENGINE · CONSTRAINTS & LOGIC',
  title:'2. Numerical Bounds & Kleene Boolean Constraint Engine',
  summary:'Interprets strict/inclusive numerical bounds (<, <=, >, >=, between, above..below, ± %), multi-currency ($/€/£/₹), seats, intro vs renewal, and OR/NOT logic.',
  solves:'Fixes classic agent bugs where "$7/mo" falsely passes "under $7" or missing features trigger false negative rejections.',
  how:'constraints.js builds a typed AST using Kleene 3-valued logic (unknown != false), flags conflicting bounds as INVALID_QUERY, and detects AMBIGUOUS prompts.',
  tryIt:'Toggle constraint chips (< $30, $15–$35, SSO or MFA, 30d Refund, No Annual) to watch the matrix re-score live.',
  setup:()=>{if(!invDocs.length){invDocs=INV_PRESET.map(x=>({...x}))}$('invQuery').value='Find hosting between $15 and $35 monthly with either SSO or MFA and without annual commitment';runInvestigation()}
 },
 {
  id:'pdf-lineage',cat:'core',view:'investigation',target:'#invOut .dep-svg',
  badge:'EXTRACTION · PDF + SVG GRAPH',
  title:'3. Production PDF Extraction, Table Understanding & Dependency SVG',
  summary:'Multi-page Unicode PDF text extraction (unpdf) with OCR warnings, rowspan/colspan table inheritance, and an interactive SVG dependency tree.',
  solves:'Stops agents from losing multi-column PDF clauses, table headers, or footnotes when serializing evidence.',
  how:'live.js extracts page-numbered text via unpdf; indexer.js binds row/col/footnote WeakMap lineage without bloating cl100k_base token counts.',
  tryIt:'Click any leaf box on the SVG graph or passage Remove ✕ button to simulate missing evidence and see the recommendation downgrade.',
  setup:()=>{if(!invDocs.length||!lastInv){invDocs=INV_PRESET.map(x=>({...x}));runInvestigation()}}
 },
 {
  id:'explain-why',cat:'core',view:'investigation',target:'#invSort',
  badge:'RANKING · COUNTERFACTUALS',
  title:'4. 5-Mode Candidate Ranking & Counterfactual Explain-Why',
  summary:'Sort eligible options by cheapest monthly price, evidence coverage, lowest upfront lock-in, optional features, or lowest renewal cost.',
  solves:'Explains not just what won, but why cheaper alternatives were rejected and what constraint change would unlock them.',
  how:'investigator.js rankCandidates() + buildExplainWhy() computes dollar deltas, violating clauses, and remediation guidance per alternative.',
  tryIt:'Switch Sort Ranking between Cheapest Eligible Option and Lowest Upfront Commitment.',
  setup:()=>{$('invSort').value='cheapest_eligible';if(invDocs.length)runInvestigation()}
 },
 {
  id:'live-challenge',cat:'verify',view:'challenge',target:'#chOut',
  badge:'DUAL AGENT · SIDE-BY-SIDE',
  title:'5. Live Agent Challenge (Conventional vs. ClauseKeep)',
  summary:'Step-by-step live duel running Conventional Top-K Retrieval vs. ClauseKeep independently against identical unfamiliar documents.',
  solves:'Visibly proves why standard RAG approves $9 annual-only traps while ClauseKeep recovers the governing footnote and refuses or switches price.',
  how:'bench.js runAgentChallenge() measures uniform cl100k_base tokens, latency, missed governing spans, and inline Remove/Restore span ablation.',
  tryIt:'Click Blind 1–4 preset buttons or Remove ✕ on any highlighted amber footnote span.',
  setup:()=>{chExcludedIds=[];$('chPreHosting').click()}
 },
 {
  id:'evidence-explorer',cat:'verify',view:'studio',target:'#results',
  badge:'DEEP VERIFIER · NDJSON STREAM',
  title:'6. Evidence Explorer, Live Docs & Multi-Agent Search Profiles',
  summary:'Single-document deep verifier supporting Northstar controlled fixtures, allowlisted GitHub/Cloudflare/Vite 6 vs 7/GitLab live docs, and 6 agent roles.',
  solves:'Ranks and prioritizes evidence by role (Developer, Finance, Operations, Research, Procurement) and prevents cross-version Vite 6 vs Vite 7 hallucinations.',
  how:'POST /api/v1/search/stream emits real-time 8-stage NDJSON trace events alongside Trust Indicators and top-passage vs complete-packet diffs.',
  tryIt:'Switch Profile (Developer vs Finance) or Live docs (Vite 6 vs Vite 7 on Node 18.20.0).',
  setup:()=>{activeByoe=null;restore({...initial,mode:'live',site:'Vite',runtimeVersion:'18.20.0',query:'Does Vite 6 support Node.js 18?'})}
 },
 {
  id:'budget-safety',cat:'verify',view:'studio',target:'#trustCard',
  badge:'SAFETY · TOKEN REFUSALS',
  title:'7. Token-Budget Compression & Prompt-Injection Isolation',
  summary:'Strict cl100k_base token cap (32–2048 tokens) with clean BUDGET_TOO_SMALL / INSUFFICIENT_EVIDENCE refusals and untrusted directive tagging.',
  solves:'Guarantees an agent never acts on a half-truncated context packet or obeys malicious instructions embedded inside external pricing notes.',
  how:'engine.js meters exact js-tiktoken counts, detects login/empty HTML shells, and flags injection patterns in trace.safetyWarnings.',
  tryIt:'Drag the Budget slider down below the minimum packet size or select Snapshot: Note removed.',
  setup:()=>{activeByoe=null;restore({...initial,change:'missing',budget:256})}
 },
 {
  id:'decision-sim',cat:'verify',view:'simulator',target:'#simulatorOut',
  badge:'CONSEQUENCE VIEW · POLICY',
  title:'8. Agent Decision Simulator',
  summary:'Deterministic split-screen comparing how a standard snippet-reading purchase agent acts vs. ClauseKeep using real retrieved spans.',
  solves:'Translates token-level dependency gaps into plain business impact (wrong approval vs. safe refusal) for stakeholders.',
  how:'server.js / engine.js projects Standard Retrieval vs. ClauseKeep outcomes from the active Evidence Explorer run without synthetic mock answers.',
  tryIt:'Adjust Limit $ or Billing cycle in Evidence Explorer and return here to see both agents re-decide.',
  setup:()=>restore(initial)
 },
 {
  id:'byoe',cat:'verify',view:'byoe',target:'#byoeContentBox',
  badge:'UNSEEN DOCS · SSRF GUARDED',
  title:'9. Bring Your Own Evidence (HTML, Markdown, CSV, Public HTTPS)',
  summary:'Paste any unseen document or fetch a public HTTPS URL (redirect-blocked, private/loopback IPv4/IPv6 blocked) for zero-hardcoding testing.',
  solves:'Answers the judge question "Does this work on websites you never programmed for?" on the spot.',
  how:'live.js resolveByoeDoc() validates public DNS/IP ranges, enforces byte/time limits, converts Markdown/CSV to AST HTML, and hands off to engine.js.',
  tryIt:'Load Markdown Footnote Example or paste your own pricing snippet and click Evaluate My Document.',
  setup:()=>{$('byoePresetHosting').click()}
 },
 {
  id:'xray',cat:'verify',view:'xray',target:'#xrayOut',
  badge:'LIVE ABLATION · CAUSALITY',
  title:'10. Evidence Dependency X-Ray',
  summary:'Inspect every governing span and reference ID, surgically delete any single clause, and verify completeness & decision state update instantly.',
  solves:'Makes dependency necessity falsifiable rather than hand-wavy: deleting a critical note forces immediate abstention.',
  how:'indexer.js expand(nodes, startId, excludedIds) records unresolved broken edges in trace.missing so engine.js refuses unsafe decisions.',
  tryIt:'Click Remove span ✕ on the footnote node, confirm INSUFFICIENT_EVIDENCE, then click Restore all removed spans.',
  setup:()=>restore(initial)
 },
 {
  id:'contradictions',cat:'verify',view:'contradictions',target:'#contradictionsOut',
  badge:'SOURCE PRECEDENCE · CONFLICT',
  title:'11. Contradiction Intelligence & Source Precedence',
  summary:'Distinguishes compatible billing periods ($9 annual vs $15 monthly), expired blog promos ($7), unverified 3rd-party tables, and direct conflicts.',
  solves:'Prevents agents from falsely flagging annual vs monthly prices as contradictory, while catching genuine same-period official disagreements.',
  how:'contradictions.js scores source authority hierarchy, normalizes periods/units, and outputs typed pairwise relations.',
  tryIt:'Edit prices inside Claims JSON to create a same-period conflict and click Analyze Multi-Source Claims.',
  setup:()=>{$('contraReset').click()}
 },
 {
  id:'battle-arena',cat:'eval',view:'arena',target:'#arenaOut',
  badge:'BENCHMARK · 4 STRATEGIES',
  title:'12. Search Battle 2.0 (Uniform-Tokenizer Strategy Arena)',
  summary:'Interactive head-to-head across BM25 Top-1, Fixed Window, Full Page, and ClauseKeep under identical queries, budgets, and cost estimates.',
  solves:'Eliminates unfair comparisons by metering all 4 strategies with identical cl100k_base tokenization and independent failure evaluation.',
  how:'bench.js runBattleArena() executes each strategy separately and supports live swaps for missing footnotes or conflicting claims.',
  tryIt:'Slide Token Budget down to 128 or toggle Condition: Remove Footnote and re-run Battle 2.0.',
  setup:()=>{runArena()}
 },
 {
  id:'independent-eval',cat:'eval',view:'lab',target:'#scores',
  badge:'104 CASES · 10 DOMAINS',
  title:'13. 104-Case Independent Benchmarks (64–2048 Exact Tokens)',
  summary:'Measures Decision Accuracy, Precision, Recall, F1, Exception Recall, False Approval Rate, Abstention Accuracy & P50/P95 latency across 6 exact budgets.',
  solves:'Compare observed false approvals and budget refusals across the selected labeled cases.',
  how:'evaluation/runner.js tests Regression (45), Challenge (31), and Holdout (28) splits plus 30/10/12/10 regression/holdout/diverse/blind suites.',
  tryIt:'Switch Exact Token Budget (64 vs 256 vs 512) and Eval Split to inspect precision, recall, and latency per domain.',
  setup:()=>{$('size').value='512';$('evalSplit').value='all';lab()}
 },
 {
  id:'time-machine',cat:'eval',view:'timeline',target:'#timelineOut',
  badge:'REVISION DIFF · FINGERPRINTS',
  title:'14. Evidence Time Machine 2.0 (V1 vs. V2 + SHA-256 Validation)',
  summary:'Compare two arbitrary HTML/Markdown revisions side-by-side or inspect Dec 28–30 historical snapshots and prior SHA-256 evidence fingerprints.',
  solves:'Detects stealth price hikes ($15 → $19), newly added annual clauses, and invalidates stale cached agent recommendations.',
  how:'POST /api/v1/time-machine diffs evaluated prices, added/removed conditions & exceptions, decision flips, and cryptographic packet hashes.',
  tryIt:'Edit Document V1/V2 rates or click Simulated Timeline (Dec 28–30) and Compare Revisions.',
  setup:()=>{$('tmModeCustom').click()}
 },
 {
  id:'produck-intel',cat:'platform',view:'produckIntel',target:'#produckIntelOut',
  badge:'PRODUCK MCP · DEV VS RUNTIME',
  title:'15. Produck Workflow & Reuse Intelligence',
  summary:'Inspect local setup diagnostics, official workflow verification status and separate hosted API replay measurements.',
  solves:'Shows which checks ran locally and which measurements came from executing hosted APIs.',
  how:'produck.js runs search({ code }) + execute({ code }) on cold runs and warm execute-only replay in POST /api/v1/produck/replay.',
  tryIt:'Open the development replay details, then compare cold and replay API timings.',
  setup:()=>{loadProduckIntel()}
 },
 {
  id:'dev-api',cat:'platform',view:'dev',target:'#devView article',
  badge:'OPENAPI 3.1.0 · 6-TOOL MCP',
  title:'16. Developer API Playground & Stateless MCP Server (/mcp)',
  summary:'Interactive cURL, JavaScript, and Python code generators, OpenAPI 3.1.0 schema, Agent Evidence Packet JSON, error catalog, and Streamable HTTP /mcp.',
  solves:'Lets external AI agents integrate multi-doc verification via 6 typed MCP tools (search_evidence, investigate_documents, explain_decision, etc.).',
  how:'GET /api/v1/openapi.json documents REST routes; POST /mcp connects via @modelcontextprotocol/sdk StreamableHTTPServerTransport.',
  tryIt:'Switch cURL / JavaScript / Python tabs or copy the live MCP investigate_documents JSON-RPC payload.',
  setup:()=>{renderDevCode()}
 }
]

let tourDelay=null,tourObserver=null
let tourCat='all',activeFeatureIdx=-1,tourRo=null

function updateTourBackdrop(){
 const bd=$('tourBackdrop'),el=document.querySelector('.tour-spotlight')
 if(!bd||!el||activeFeatureIdx<0){if(bd)bd.hidden=true;return}
 const r=el.getBoundingClientRect()
 if(r.bottom<0||r.top>innerHeight||r.width<=0||r.height<=0){bd.hidden=true;return}
 const pad=10,vw=window.innerWidth,vh=window.innerHeight
 const x1=Math.max(0,Math.round(r.left-pad)),y1=Math.max(0,Math.round(r.top-pad))
 const x2=Math.min(vw,Math.round(r.right+pad)),y2=Math.min(vh,Math.round(r.bottom+pad))
 bd.hidden=false
 bd.style.clipPath=`polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${x1}px ${y1}px, ${x1}px ${y2}px, ${x2}px ${y2}px, ${x2}px ${y1}px, ${x1}px ${y1}px)`
}
window.addEventListener('scroll',updateTourBackdrop,{passive:true})
window.addEventListener('resize',updateTourBackdrop,{passive:true})

function clearTourSpotlight(){
 clearTimeout(tourDelay)
 tourObserver?.disconnect()
 tourObserver=null
 document.body.classList.remove('tour-running')
 document.querySelectorAll('.tour-spotlight').forEach(el=>el.classList.remove('tour-spotlight'))
 const bd=$('tourBackdrop')
 if(bd){bd.hidden=true;bd.style.clipPath=''}

 if(tourRo){tourRo.disconnect();tourRo=null}
}

function highlightTourTarget(selector){
 clearTourSpotlight()
 if(activeFeatureIdx<0||$('tourDock').hidden)return
 document.body.classList.add('tour-running')
 const place=()=>{
  const el=document.querySelector(selector)
  if(!el||!el.getClientRects().length)return
  const prior=document.querySelector('.tour-spotlight')
  prior?.classList.remove('tour-spotlight')
  el.classList.add('tour-spotlight')
  const r=el.getBoundingClientRect()
  const free=$('tourDock').getBoundingClientRect().top-24
  const y=Math.max(20,(free-r.height)/2)
  window.scrollBy({top:r.top-y,behavior:'instant'})
  updateTourBackdrop()
  tourRo?.disconnect()
  tourRo=new ResizeObserver(updateTourBackdrop)
  tourRo.observe(el)
 }
 place()
 tourObserver=new MutationObserver(()=>{
  clearTimeout(tourDelay)
  tourDelay=setTimeout(place,90)
 })
 tourObserver.observe($(tourSteps[activeFeatureIdx].view+'View'),{childList:true,subtree:true})
}

function renderTourDock(){
 const dock=$('tourDock')
 if(activeFeatureIdx<0||activeFeatureIdx>=tourSteps.length){dock.hidden=true;return}
 const f=tourSteps[activeFeatureIdx]
 dock.hidden=false
 dock.innerHTML=`<div class="dock-head">
   <span class="tag safe">${tourSteps===TOUR_FEATURES?'FEATURE':'DEMO'} ${activeFeatureIdx+1} OF ${tourSteps.length} · ${esc(f.badge)}</span>
   <button type="button" id="dockClose" style="padding:3px 9px;font-size:12px">✕ Close</button>
  </div>
  <h3>${esc(f.title)}</h3>
  <p><strong>Why it matters:</strong> ${esc(f.solves)}<br><strong>Try here:</strong> ${esc(f.tryIt)}</p>
  <div class="row actions">
   <button type="button" id="dockPrev" ${activeFeatureIdx===0?'disabled':''}>← Prev</button>
   <button type="button" id="dockFocus">✦ Highlight Target</button>
   <button type="button" id="dockList">☰ All ${TOUR_FEATURES.length}</button>
   <button type="button" id="dockNext" class="primary">${activeFeatureIdx===tourSteps.length-1?'Finish Tour ✓':'Next →'}</button>
  </div>`
 $('dockClose').onclick=()=>{activeFeatureIdx=-1;clearTourSpotlight();dock.hidden=true}
 $('dockPrev').onclick=()=>{if(activeFeatureIdx>0)launchTourFeature(activeFeatureIdx-1,tourSteps)}
 $('dockNext').onclick=()=>{
  if(activeFeatureIdx<tourSteps.length-1)launchTourFeature(activeFeatureIdx+1,tourSteps)
  else{showView('tourGuide');$('tourGuideView').scrollIntoView()}
 }
 $('dockFocus').onclick=()=>highlightTourTarget(f.target)
 $('dockList').onclick=()=>{showView('tourGuide');$('tourGuideOut').scrollIntoView()}
}

let tourSteps=TOUR_FEATURES
function judgeChallenge(){
 chExcludedIds=[]
 $('chFormat').value='fixture'
 $('chFormat').onchange()
 $('chQuery').value='Starter monthly price'
 $('chLimit').value='10'
 $('chBilling').value='monthly'
 $('chBudget').value='256'
 runChallenge()
}
const judgeSteps=[
 {view:'challenge',target:'#chOut .pair > div:first-child',badge:'THE TRAP',title:'Would you approve $9?',solves:'A $10 monthly cap looks easy to meet when only the headline is retrieved.',tryIt:'Read the missed clause, then compare the second decision.',setup:judgeChallenge},
 {view:'challenge',target:'#chOut .pair > div:nth-child(2)',badge:'THE DECISION',title:'Check the billing period',solves:'The discounted rate requires annual billing. Monthly service costs $15.',tryIt:'Compare the verdicts under the same 256-token budget.'},
 {view:'challenge',target:'#chOut .lineage-list',badge:'THE PROOF',title:'Follow the footnote',solves:'The price depends on another passage.',tryIt:'Remove the governing note below to test what happens without it.'},
 {...TOUR_FEATURES[13],title:'Check for stale evidence',solves:'A changed price can invalidate an earlier decision.'},
 {...TOUR_FEATURES[12],title:'Measure false approvals',solves:'The labeled test suite makes failures visible. It does not guarantee performance on new documents.'}
]
$('judgeDemo').onclick=()=>launchTourFeature(0,judgeSteps)
function launchTourFeature(idx,steps=TOUR_FEATURES){
 tourSteps=steps
 const f=steps[idx]
 if(!f)return
 activeFeatureIdx=idx
 showView(f.view,true)
 try{f.setup?.()}catch{}
 renderTourDock()
 highlightTourTarget(f.target)
 $('dockNext').focus({preventScroll:true})
}

function renderTourGuide(){
 const list=tourCat==='all'?TOUR_FEATURES:TOUR_FEATURES.filter(f=>f.cat===tourCat)
 $('tourGuideOut').innerHTML=`<div class="tour-grid">${list.map(f=>{
  const idx=TOUR_FEATURES.indexOf(f)
  return `<article class="tour-card ${idx===activeFeatureIdx?'active':''}" data-idx="${idx}" tabindex="0" role="button" aria-label="Open and highlight ${esc(f.title)}">
   <div>
    <div class="row"><small>${esc(f.badge)}</small><span class="tag">${esc(f.view)}</span></div>
    <h2 style="margin-top:6px">${esc(f.title)}</h2>
    <p class="sub">${esc(f.summary)}</p>
    <dl>
     <dt>Problem solved</dt><dd>${esc(f.solves)}</dd>
     <dt>Under the hood</dt><dd>${esc(f.how)}</dd>
     <dt>Interactive action</dt><dd>${esc(f.tryIt)}</dd>
    </dl>
   </div>
   <div class="row actions" style="margin-top:6px">
    <button type="button" class="primary tour-jump" data-idx="${idx}">Go to Feature &amp; Highlight ↗</button>
   </div>
  </article>`
 }).join('')}</div>`
 document.querySelectorAll('.tour-card').forEach(card=>{
  card.onclick=()=>launchTourFeature(+card.dataset.idx)
  card.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();launchTourFeature(+card.dataset.idx)}}
 })
}
$('tourFilters').querySelectorAll('button[data-cat]').forEach(b=>b.onclick=()=>{
 tourCat=b.dataset.cat
 $('tourFilters').querySelectorAll('button[data-cat]').forEach(x=>x.classList.toggle('on',x===b))
 renderTourGuide()
})
$('tourStartAll').onclick=()=>launchTourFeature(0)
$('tourLaunchBtn').onclick=()=>{showView('tourGuide');$('tourGuideView').scrollIntoView()}

const qp=new URLSearchParams(location.search)
if(qp.has('q')||qp.has('mode')){
 const m=qp.get('mode')
 showView('studio',true)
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
 },-1,m!=='produck')
}else if(qp.get('tour')==='judge'||qp.get('view')==='proof'){
 invDocs=INV_PRESET.map(x=>({...x}))
 runInvestigation()
 if(qp.get('tour')==='judge')$('judgeDemo').click()
 else showView('produckIntel')
}else{
 showView('investigation')
 invDocs=INV_PRESET.map(x=>({...x}))
 runInvestigation()
}

let healthRun=0
async function refreshHealth(){
 const run=++healthRun
 let label='Offline'
 if(navigator.onLine){
  try{
   const res=await fetch('/ready',{cache:'no-store',signal:AbortSignal.timeout(5000)})
   label=res.ok&&(await res.json()).ok?'Online':'Unavailable'
  }catch{label='Unavailable'}
 }
 if(run!==healthRun)return
 const badge=$('serviceHealth')
 badge.textContent='● '+label
 badge.style.color=label==='Online'?'':'#ffc48b'
}
window.addEventListener('online',refreshHealth)
window.addEventListener('offline',refreshHealth)
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshHealth()})
setInterval(()=>{if(!document.hidden)refreshHealth()},60000)
refreshHealth()

function workspaceSnapshot(){
 if(!invDocs.length)throw Error('Add a document first.')
 return {version:1,documents:structuredClone(invDocs),query:$('invQuery').value,budget:+$('invBudget').value,sortBy:$('invSort').value,excludedNodeIds:[...invExcludedIds]}
}
function stageWorkspace(w){
 const ok=w?.version===1&&Array.isArray(w.documents)&&w.documents.length>0&&w.documents.length<=12&&
  w.documents.every(d=>typeof d?.name==='string'&&d.name.length<=120&&(['html','pdf','text','csv','markdown'].includes(d.format)?typeof d.content==='string'&&d.content.length<=400000:d.format==='url'&&typeof d.url==='string'&&/^https:\/\//i.test(d.url)&&d.url.length<=500))&&
  typeof w.query==='string'&&w.query.length<=240&&[64,128,256,512,1024,2048].includes(w.budget)&&
  [...$('invSort').options].some(o=>o.value===w.sortBy)&&Array.isArray(w.excludedNodeIds)&&w.excludedNodeIds.length<=60&&w.excludedNodeIds.every(id=>typeof id==='string'&&id.length<=48)
 if(!ok)throw Error('Invalid workspace file. The current workspace is unchanged.')
 invRunId++
 invDocs=w.documents.map(d=>({name:d.name,format:d.format,...(d.format==='url'?{url:d.url}:{content:d.content})}))
 invExcludedIds=w.excludedNodeIds
 lastInv=null
 $('invQuery').value=w.query
 $('invBudget').value=w.budget
 $('invSort').value=w.sortBy
 $('invRestoreNodes').hidden=!invExcludedIds.length
 renderInvDocCards([])
 $('invOut').textContent='Workspace restored. Review the sources above and select Investigate to refresh the evidence.'
}
async function workspaceStore(action,value){
 const db=await new Promise((resolve,reject)=>{
  const req=indexedDB.open('clausekeep-workspaces',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('copies',{autoIncrement:true})
  req.onerror=()=>reject(req.error)
  req.onsuccess=()=>resolve(req.result)
 })
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction('copies',['add','delete'].includes(action)?'readwrite':'readonly')
  const store=tx.objectStore('copies')
  const req=action==='getAllKeys'?store.getAllKeys():store[action](value)
  tx.oncomplete=()=>resolve(req.result)
  tx.onabort=()=>reject(tx.error)
 })}finally{db.close()}
}
async function listCopies(){
 const ids=await workspaceStore('getAllKeys')
 $('wsList').replaceChildren(...ids.reverse().map(id=>new Option('Workspace #'+id,id)))
 $('wsOpen').disabled=$('wsDelete').disabled=!ids.length
}
function workspaceAction(fn){
 return async()=>{try{$('wsMessage').textContent=await fn()}catch(e){$('wsMessage').textContent=e.name==='Error'?e.message:'Unable to complete this action. Check the file or browser storage permissions.'}}
}
$('workspacePanel').ontoggle=workspaceAction(async()=>{if($('workspacePanel').open)await listCopies();return ''})
$('wsSave').onclick=workspaceAction(async()=>{
 const id=await workspaceStore('add',workspaceSnapshot())
 await listCopies()
 return 'Saved workspace #'+id+' in this browser.'
})
$('wsOpen').onclick=workspaceAction(async()=>{
 stageWorkspace(await workspaceStore('get',+$('wsList').value))
 return 'Restored locally. Review the documents before investigating.'
})
$('wsDelete').onclick=workspaceAction(async()=>{
 const id=+$('wsList').value
 if(!confirm('Delete saved workspace #'+id+' from this browser?'))return 'Kept saved copy.'
 await workspaceStore('delete',id)
 await listCopies()
 return 'Deleted saved copy. Active documents are unchanged.'
})
$('wsBackup').onclick=workspaceAction(async()=>{
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([JSON.stringify(workspaceSnapshot())],{type:'application/json'}))
 a.download='clausekeep-workspace.json'
 a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),5000)
 return 'Backup prepared. Keep this file private.'
})
$('wsImport').onchange=workspaceAction(async()=>{
 const f=$('wsImport').files[0]
 $('wsImport').value=''
 if(!f||f.size>20000000)throw Error('Select a workspace backup under 20 MB.')
 stageWorkspace(JSON.parse(await f.text()))
 return 'Imported locally. Review the documents before investigating.'
})
