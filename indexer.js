import {parse as read} from 'parse5'
const words=s=>s.toLowerCase().match(/[\p{L}\d]+/gu)?.filter(w=>w.length>1&&!['the','for','of','what','how','is','an','does','can','to','it','with','and','my','in','per'].includes(w))||[]
export function parse(html){
 const root=read(html),head=[],nodes=[],ids=new Map()
 const skip=new Set('script style nav footer form svg template noscript'.split(' '))
 const attr=(e,key)=>e.attrs?.find(a=>a.name===key)?.value
 const children=e=>(e.childNodes||[]).filter(c=>!skip.has(c.tagName)&&attr(c,'hidden')===undefined&&attr(c,'aria-hidden')!=='true')
 function find(e,tag,d=0){if(d>70)return; if(e.tagName===tag)return e; for(const c of children(e)){const x=find(c,tag,d+1);if(x)return x}}
 function walk(e,depth,table){
  if(depth>70||nodes.length>=2500)return
  const tag=e.tagName||'',kids=children(e)
  if(tag==='table')table={cols:[]}
  if(tag==='tr'&&table){table.row=null;table.i=0;table.n=(table.n||0)+1}
  if(!/^(h[1-6]|p|li|th|td|aside|dd|dt)$/.test(tag)||(['aside','li'].includes(tag)&&kids.some(c=>['p','ul','ol'].includes(c.tagName)))){
   for(const child of kids)walk(child,depth+1,table)
   return
  }
  const links=[]
  function collect(n,d){
   if(d>70)return ''
   if(n.nodeName==='#text')return n.value
   const s=children(n).map(c=>collect(c,d+1)).join('')
   const href=attr(n,'href')
   if(n.tagName==='a'&&href?.startsWith('#')&&(/^[*†‡\d\[\]]+$/.test(s.trim())||n.parentNode.tagName==='sup'))links.push(href)
   return s
  }
  const text=collect(e,0).replace(/\s+/g,' ').trim()
  if(!text||text.length>6000)return
  const id='s'+(nodes.length+1),anchor=attr(e,'id')
  if(anchor)ids.set(anchor,id)
  const heading=/^h[1-6]$/.test(tag)
  if(heading)head.length=+tag[1]-1
  if(table&&['th','td'].includes(tag)){
   const col=table.i++
   if(tag==='td')links.push(table.row,table.cols[col])
   else if(table.n===1)table.cols[col]=id
   else table.row=id
  }
  nodes.push({id,kind:heading?'heading':tag==='th'?'header':tag==='td'?'cell':tag==='aside'?'note':'passage',text,anchor,refs:[...new Set([...head,...links].filter(Boolean))]})
  if(heading)head.push(id)
 }
 walk(find(root,'main')||root,0)
 for(const node of nodes)node.refs=node.refs.map(r=>r.startsWith('#')?ids.get(r.slice(1))||r:r)
 return nodes
}
export function expand(nodes,start){
 const map=new Map(nodes.map(n=>[n.id,n])),seen=new Set(),missing=[],bundle=[]
 function visit(id){
  if(seen.has(id))return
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
 const rows=nodes.filter(n=>['passage','cell'].includes(n.kind)).map(n=>({n,w:words(n.text)}))
 const avg=rows.reduce((a,r)=>a+r.w.length,0)/(rows.length||1)||1
 const weights=terms.map(t=>Math.log((rows.length+1)/(rows.filter(r=>r.w.includes(t)).length+.5)))
 return rows.map(({n,w})=>{
  const score=terms.reduce((s,t,i)=>{
   const f=w.filter(x=>x===t).length
   return s+weights[i]*f*2.2/(f+1.2*(.25+.75*w.length/avg))
  },0)
  return {...n,score}
 }).filter(n=>n.score>0).sort((a,b)=>b.score-a.score)
}


