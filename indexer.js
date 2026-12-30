import {parse as read} from 'parse5'

const STOP=new Set(['the','for','of','what','how','is','an','does','can','to','it','with','and','my','in','per','on','are','at','by','or','as','be'])
const words=s=>s.toLowerCase().match(/[\p{L}\d]+/gu)?.filter(w=>w.length>1&&!STOP.has(w))||[]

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

 function walk(e,depth,table,dl,pendingAnchors=[]){
  if(depth>70||nodes.length>=2500)return
  const tag=e.tagName||'',kids=children(e),anchor=attr(e,'id')
  const anchors=anchor?[...pendingAnchors,anchor]:pendingAnchors
  if(tag==='table')table={cols:[],n:0,row:null,i:0,cells:[],rowKeyTd:false}
  if(tag==='dl')dl={term:null}
  if(tag==='tr'&&table){
   table.row=null;table.i=0;table.n=(table.n||0)+1;table.cells=[];table.rowKeyTd=false
  }
  const isContainer=['aside','li','blockquote'].includes(tag)&&kids.some(c=>['p','ul','ol','blockquote'].includes(c.tagName))
  if(!/^(h[1-6]|p|li|th|td|aside|dd|dt|blockquote)$/.test(tag)||isContainer){
   let carry=anchors
   for(const child of kids){
    const before=nodes.length
    walk(child,depth+1,table,dl,carry)
    if(nodes.length>before)carry=[]
   }
   if(tag==='tr'&&table&&table.rowKeyTd&&table.row&&table.cells.length>1&&table.cells.length<=6){
    const rowNode=nodes.find(n=>n.id===table.row)
    if(rowNode){
     const peers=table.cells.filter(id=>id!==table.row)
     rowNode.refs=[...new Set([...rowNode.refs,...peers])]
    }
   }
   return
  }

  const col=table&&['th','td'].includes(tag)?table.i:0
  const span=table&&['th','td'].includes(tag)?Math.min(16,Math.max(1,parseInt(attr(e,'colspan')||'1',10)||1)):1
  if(table&&['th','td'].includes(tag))table.i+=span

  const links=[]
  function collect(n,d){
   if(d>70)return ''
   if(n.nodeName==='#text')return n.value
   const s=children(n).map(c=>collect(c,d+1)).join('')
   const href=attr(n,'href')
   if(n.tagName==='a'&&href?.startsWith('#')&&(/^[*†‡\d\[\]]+$/.test(s.trim())||n.parentNode?.tagName==='sup'))links.push(href)
   return s
  }
  const text=collect(e,0).replace(/\s+/g,' ').trim()
  if(!text||text.length>6000)return

  const id='s'+(nodes.length+1)
  for(const a of anchors)if(!ids.has(a))ids.set(a,id)
  const heading=/^h[1-6]$/.test(tag)
  if(heading)head.length=+tag[1]-1
  if(tag==='dt'&&dl)dl.term=id
  if(tag==='dd'&&dl?.term)links.push(dl.term)
  if(table&&['th','td'].includes(tag)){
   if(tag==='th'){
    const scope=attr(e,'scope')
    if(table.n===1||scope==='col'){
     for(let k=0;k<span;k++)table.cols[col+k]=id
    }else{
     table.row=id
    }
   }else{
    if(col===0&&!table.row){
     table.row=id
     table.rowKeyTd=true
     links.push(table.cols[col])
    }else{
     links.push(table.row,table.cols[col])
    }
    table.cells.push(id)
   }
  }
  nodes.push({id,kind:heading?'heading':tag==='th'?'header':tag==='td'?'cell':tag==='aside'?'note':'passage',text,anchor:anchors[0],refs:[...new Set([...head,...links].filter(Boolean))]})
  if(heading)head.push(id)
 }

 walk(find(root,'main')||root,0,null,null)
 for(const node of nodes)node.refs=node.refs.map(r=>r.startsWith('#')?ids.get(r.slice(1))||r:r)
 return nodes
}

export function expand(nodes,start){
 if(!start)return {bundle:[],missing:[]}
 const map=new Map(nodes.map(n=>[n.id,n])),seen=new Set(),missing=[],bundle=[]
 function visit(id){
  if(!id||seen.has(id))return
  seen.add(id)
  const n=map.get(id)
  if(!n){missing.push(id);return}
  bundle.push(n)
  n.refs.forEach(visit)
 }
 visit(start)
 return {bundle,missing}
}

export function rank(nodes,query){
 const terms=[...new Set(words(query))]
 if(!terms.length)return []
 const bigrams=[]
 for(let i=0;i<terms.length-1;i++)bigrams.push(terms[i]+' '+terms[i+1])
 const exactTokens=(query.match(/[A-Za-z0-9_.-]{3,}/g)||[]).filter(t=>/[_.]/.test(t)||/[A-Z]{2,}/.test(t)).map(t=>t.toLowerCase())
 const map=new Map(nodes.map(n=>[n.id,n]))
 const rows=nodes.filter(n=>['passage','cell'].includes(n.kind)).map(n=>{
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
   if(n.text.length<90&&(/:\s*$/.test(n.text)||/^(for more information|see\s)/i.test(n.text)))score*=0.55
  }
  return {...n,score}
 }).filter(n=>n.score>0).sort((a,b)=>b.score-a.score)
}
