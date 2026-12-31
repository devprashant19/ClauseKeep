import {parse as read} from 'parse5'

const STOP=new Set(['the','for','of','what','how','is','an','does','can','to','it','with','and','my','in','per','on','are','at','by','or','as','be'])
export const words=s=>s.toLowerCase().match(/[\p{L}\d]+/gu)?.filter(w=>w.length>1&&!STOP.has(w))||[]

const PROFILE_TERMS={
 general:[],
 developer:['node','version','runtime','api','rate','limit','token','github','vite','sdk','endpoint','cpu','ms','timeout'],
 finance:['price','cost','billing','annual','monthly','upfront','usd','inr','eur','fee','discount','plan','limit'],
 operations:['cpu','memory','timeout','sla','uptime','availability','concurrent','limit','cron','worker','latency','rate'],
 research:['source','date','citation','published','version','study','evidence','comparison','footnote','note','conflict'],
 procurement:['annual','commitment','contract','enterprise','sso','support','sla','compliance','terms','billing','restriction']
}

const QUALIFYING_LINK_RE=/^(see\s+(?:full\s+)?(?:terms|details|notes?|conditions?|restrictions?|limits?|more|pricing|footnote)|learn\s+more|view\s+terms|terms(?:\s+apply)?|details|footnote|note|conditions?|exceptions?|restrictions?)$/i

const nodeCharOffsets=new WeakMap()
export function cloneNodeWithMeta(node,patch={}){
 const next={...node,...patch}
 const meta=nodeCharOffsets.get(node)
 if(meta)nodeCharOffsets.set(next,{...meta,...(patch._meta||{})})
 else if(patch._meta)nodeCharOffsets.set(next,patch._meta)
 delete next._meta
 return next
}

export function parse(html){
 const root=read(html),head=[],nodes=[],ids=new Map()
 const skip=new Set('script style nav footer form svg template noscript'.split(' '))
 const attr=(e,key)=>e.attrs?.find(a=>a.name===key)?.value
 const children=e=>(e.childNodes||[]).filter(c=>!skip.has(c.tagName)&&attr(c,'hidden')===undefined&&attr(c,'aria-hidden')!=='true')

 function find(e,tag,d=0){
  if(d>70)return
  if(e.tagName===tag)return e
  for(const c of children(e)){const x=find(c,tag,d+1);if(x)return x}
 }

 function addAnchorId(anchor,id){
  if(!anchor)return
  const arr=ids.get(anchor)||[]
  if(!arr.includes(id))arr.push(id)
  ids.set(anchor,arr)
 }

 function walk(e,depth,table,dl,inheritedAnchors=[],inNote=false){
  if(depth>70||nodes.length>=2500)return
  const tag=e.tagName||'',kids=children(e),anchor=attr(e,'id')
  const anchors=anchor?[...new Set([...inheritedAnchors,anchor])]:inheritedAnchors
  const noteCtx=inNote||tag==='aside'||attr(e,'role')==='note'
  if(tag==='table')table={cols:[],headerCols:[],n:0,row:null,i:0,cells:[],rowKeyTd:false,spans:[]}
  if(tag==='dl')dl={term:null}
  if(tag==='tr'&&table){
   table.row=null;table.i=0;table.n=(table.n||0)+1;table.cells=[];table.rowKeyTd=false;table.isHeaderRow=true
   for(let k=0;k<table.spans.length;k++){
    if(table.spans[k]){
     table.spans[k].rem--
     if(table.spans[k].rem<=0)table.spans[k]=null
    }
   }
  }
  const isContainer=['aside','li','blockquote','details','div','section','article'].includes(tag)&&
   (!/^(h[1-6]|p|li|th|td|aside|dd|dt|blockquote)$/.test(tag)||kids.some(c=>/^(p|ul|ol|blockquote|h[1-6]|table|dl|aside|div)$/.test(c.tagName)))
  if(!/^(h[1-6]|p|li|th|td|aside|dd|dt|blockquote|summary)$/.test(tag)||isContainer){
   // Keep container anchor across ALL children of an anchored note/aside/details/div, not only the first child.
   const keepForAll=['aside','details','blockquote','dd','li'].includes(tag)&&anchors.length>0
   let carry=anchors
   for(const child of kids){
    const before=nodes.length
    walk(child,depth+1,table,dl,carry,noteCtx)
    if(!keepForAll&&nodes.length>before)carry=[]
   }
   if(tag==='tr'&&table&&table.rowKeyTd&&table.row&&table.cells.length>1&&table.cells.length<=12){
    const rowNode=nodes.find(n=>n.id===table.row)
    if(rowNode){
     const peers=table.cells.filter(id=>id!==table.row)
     rowNode.refs=[...new Set([...rowNode.refs,...peers])]
    }
   }
   return
  }

  if(table&&['th','td'].includes(tag)){
   while(table.spans[table.i]){
    const occ=table.spans[table.i]
    if(occ.isRow&&!table.row)table.row=occ.id
    table.i++
   }
  }
  const col=table&&['th','td'].includes(tag)?table.i:0
  const span=table&&['th','td'].includes(tag)?Math.min(16,Math.max(1,parseInt(attr(e,'colspan')||'1',10)||1)):1
  const rspan=table&&['th','td'].includes(tag)?Math.min(32,Math.max(1,parseInt(attr(e,'rowspan')||'1',10)||1)):1
  if(table&&['th','td'].includes(tag)){
   if(tag==='td')table.isHeaderRow=false
   table.i+=span
  }

  const links=[]
  const describedBy=attr(e,'aria-describedby')
  if(describedBy){
   for(const dId of describedBy.split(/\s+/).filter(Boolean))links.push('#'+dId)
  }

  function collect(n,d){
   if(d>70)return ''
   if(n.nodeName==='#text')return n.value
   const db=attr(n,'aria-describedby')
   if(db)for(const dId of db.split(/\s+/).filter(Boolean))links.push('#'+dId)
   const s=children(n).map(c=>collect(c,d+1)).join('')
   const href=attr(n,'href')
   if(n.tagName==='a'&&href?.startsWith('#')){
    const label=s.trim()
    const isRef=/^[*†‡§¶\d\[\]()]+$|^\[[a-z0-9_-]{1,24}\]$/i.test(label)||n.parentNode?.tagName==='sup'||attr(n,'role')==='doc-noteref'||QUALIFYING_LINK_RE.test(label)
    if(isRef)links.push(href)
   }
   return s
  }

  const text=collect(e,0).replace(/\s+/g,' ').trim()
  if(!text||text.length>6000)return

  const id='s'+(nodes.length+1)
  for(const a of anchors)addAnchorId(a,id)
  const heading=/^h[1-6]$/.test(tag)
  if(heading)head.length=+tag[1]-1
  if(tag==='dt'&&dl)dl.term=id
  if(tag==='dd'&&dl?.term)links.push(dl.term)
  if(table&&['th','td'].includes(tag)){
   if(tag==='th'){
    const scope=attr(e,'scope')
    const allThHeaderRow=scope==='col'||table.n===1||(scope!=='row'&&col>0&&!table.row)
    if(allThHeaderRow){
     for(let k=0;k<span;k++){
      const prev=table.cols[col+k]||[]
      const next=table.n===1?[id]:[...prev,id]
      table.cols[col+k]=next
     }
    }else{
     table.row=id
     if(rspan>1){
      for(let k=0;k<span;k++)table.spans[col+k]={rem:rspan,id,isRow:true}
     }
    }
   }else{
    if(col===0&&!table.row){
     table.row=id
     table.rowKeyTd=true
     for(const ch of (table.cols[col]||[]))links.push(ch)
     if(rspan>1)table.spans[col]={rem:rspan,id,isRow:true}
    }else{
     links.push(table.row)
     for(const ch of (table.cols[col]||[]))links.push(ch)
    }
    table.cells.push(id)
   }
  }
  const kind=heading?'heading':tag==='th'?'header':tag==='td'?'cell':noteCtx?'note':'passage'
  const pageAttr=attr(e,'data-page')
  const pageNum=pageAttr?Number(pageAttr):null
  const obj={id,kind,text,anchor:anchors[0],refs:[...new Set([...head,...links].filter(Boolean))]}
  if(pageNum!==null)obj._pageNumber=pageNum
  nodes.push(obj)
  if(heading)head.push(id)
 }

 // Track page numbers cleanly on parent sections
 function walkWithPage(e,depth,table,dl,inheritedAnchors=[],inNote=false,page=null){
  const pAttr=attr(e,'data-page')
  const curPage=pAttr?Number(pAttr):page
  const beforeLen=nodes.length
  if(!['main','section','div','article'].includes(e.tagName||'')){
   walk(e,depth,table,dl,inheritedAnchors,inNote)
   for(let k=beforeLen;k<nodes.length;k++)if(curPage!==null&&nodes[k]._pageNumber===undefined)nodes[k]._pageNumber=curPage
   return
  }
  const kids=children(e)
  for(const child of kids)walkWithPage(child,depth+1,table,dl,inheritedAnchors,inNote,curPage)
 }

 const mainRoot=find(root,'main')||root
 const hasPages=(children(mainRoot)||[]).some(c=>attr(c,'data-page'))
 if(hasPages)walkWithPage(mainRoot,0,null,null)
 else walk(mainRoot,0,null,null)
 let charCursor=0
 for(const node of nodes){
  const resolved=[]
  for(const r of node.refs){
   if(r.startsWith('#')){
    const targets=ids.get(r.slice(1))
    if(targets&&targets.length)resolved.push(...targets)
    else resolved.push(r)
   }else{
    resolved.push(r)
   }
  }
  node.refs=[...new Set(resolved)]
  const start=charCursor
  charCursor+=node.text.length+1
  nodeCharOffsets.set(node,{start,end:charCursor-1,pageNumber:node._pageNumber??null})
  delete node._pageNumber
 }
 return nodes
}

export function expand(nodes,start,excludedIds=[]){
 if(!start)return {bundle:[],missing:[]}
 const excluded=new Set(excludedIds)
 const map=new Map(nodes.map(n=>[n.id,n])),seen=new Set(),missing=[],bundle=[]
 function visit(id){
  if(!id||seen.has(id))return
  seen.add(id)
  if(excluded.has(id)){
   missing.push(id+' (removed)')
   return
  }
  const n=map.get(id)
  if(!n){missing.push(id);return}
  bundle.push(n)
  n.refs.forEach(visit)
 }
 visit(start)
 return {bundle,missing}
}

export function buildLineage(evidence,docMeta={}){
 const byId=new Map(evidence.map(n=>[n.id,n]))
 const edges=[]
 for(const n of evidence){
  for(const refId of n.refs||[]){
   const target=byId.get(refId)
   if(target){
    const relation=target.kind==='note'?'qualifies':target.kind==='header'?'column_header':target.kind==='cell'?'row_context':'parent_section'
    edges.push({from:n.id,to:target.id,relation,fromKind:n.kind,toKind:target.kind})
   }
  }
 }
 const spans=evidence.map(n=>{
  const refNodes=(n.refs||[]).map(id=>byId.get(id)).filter(Boolean)
  const sections=refNodes.filter(r=>r.kind==='heading').map(r=>r.text)
  const hdr=refNodes.find(r=>r.kind==='header')?.text
  const row=refNodes.find(r=>r.kind==='cell')?.text
  const meta=nodeCharOffsets.get(n)||n._meta||{}
  return {
   id:n.id,
   docId:n.docId||meta.docId||docMeta.docId||'doc-1',
   docName:n.docName||meta.docName||docMeta.docName||'primary',
   pageNumber:n.pageNumber??meta.pageNumber??null,
   section:sections.join(' > ')||null,
   tableRowCol:n.kind==='cell'&&hdr?(row?`${row} × ${hdr}`:hdr):null,
   passage:n.text,
   charOffsets:meta.start!==undefined?{start:meta.start,end:meta.end}:null,
   kind:n.kind,
   anchor:n.anchor||null,
   text:n.text,
   refs:n.refs||[],
   extractionMethod:n.extractionMethod||meta.extractionMethod||docMeta.extractionMethod||'parse5-dom',
   fingerprint:n.docFingerprint||meta.docFingerprint||docMeta.fingerprint||null
  }
 })
 return {edges,spans}
}

export function rank(nodes,query,{profile='general'}={}){
 const terms=[...new Set(words(query))]
 if(!terms.length)return []
 const profileTerms=new Set(PROFILE_TERMS[profile]||[])
 const bigrams=[]
 for(let i=0;i<terms.length-1;i++)bigrams.push(terms[i]+' '+terms[i+1])
 const exactTokens=(query.match(/[A-Za-z0-9_.-]{3,}/g)||[]).filter(t=>/[_.]/.test(t)||/[A-Z]{2,}/.test(t)).map(t=>t.toLowerCase())
 const map=new Map(nodes.map(n=>[n.id,n]))
 const rows=nodes.filter(n=>['passage','cell','note'].includes(n.kind)).map(n=>{
  const direct=words(n.text)
  const context=n.refs.flatMap(id=>{
   const ref=map.get(id)
   return ref&&['heading','header','cell'].includes(ref.kind)?words(ref.text):[]
  })
  return {n,direct,context,lower:n.text.toLowerCase()}
 })
 const avg=rows.reduce((a,r)=>a+r.direct.length+r.context.length*0.4,0)/(rows.length||1)||1
 const weights=terms.map(t=>Math.log((rows.length+1)/(rows.filter(r=>r.direct.includes(t)||r.context.includes(t)).length+0.5)))
 return rows.map(({n,direct,context,lower})=>{
  const len=direct.length+context.length*0.4
  let score=terms.reduce((s,t,i)=>{
   const f=direct.filter(x=>x===t).length+context.filter(x=>x===t).length*0.4
   return s+weights[i]*f*2.2/(f+1.2*(0.25+0.75*len/avg))
  },0)
  if(score>0){
   const matched=terms.filter(t=>direct.includes(t)||context.includes(t)).length
   score+=matched/terms.length*1.5
   const joined=direct.join(' ')
   for(const bg of bigrams)if(joined.includes(bg))score+=1.1
   for(const ex of exactTokens)if(lower.includes(ex))score+=1.5
   if(profileTerms.size){
    const pHits=direct.filter(w=>profileTerms.has(w)).length
    score+=Math.min(1.2,pHits*0.25)
   }
   if(n.text.length<90&&(/:\s*$/.test(n.text)||/^(for more information|see\s)/i.test(n.text)))score*=0.55
  }
  return {...n,score}
 }).filter(n=>n.score>0).sort((a,b)=>b.score-a.score)
}
