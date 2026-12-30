import {load} from 'cheerio'
const words=s=>s.toLowerCase().match(/[\p{L}\d]+/gu)?.filter(w=>w.length>1&&!['the','for','of','what','how','is','an','does','can','to','it','with','and','my','in','per'].includes(w))||[]
export function parse(html){
 const $=load(html)
 $('script,style,noscript,template,nav,footer,form,svg,[hidden],[aria-hidden=true]').remove()
 const clean=e=>$(e).text().replace(/\s+/g,' ').trim()
 const root=$('main').first().length?$('main').first():$('body')
 const nodes=[],ids=new Map(),head=[]
 function add(e,kind,text,refs=[]){
  const id='s'+(nodes.length+1)
  const anchor=$(e).attr('id')
  if(anchor)ids.set(anchor,id)
  const node={id,kind,text,anchor,refs:[...new Set(refs.filter(Boolean))]}
  nodes.push(node)
  return node
 }
 root.find('h1,h2,h3,h4,h5,h6,p,li,th,td,aside,dd,dt').each((_,e)=>{
  if(nodes.length>=2500)return
  let tag=e.name,t=clean(e)
  if(!t||t.length>6000)return
  if(/^h\d/.test(tag)){
   head.length=+tag[1]-1
   head.push(add(e,'heading',t,head).id)
   return
  }
  if($(e).parents('td,th').length||(['aside','li'].includes(tag)&&$(e).find('p,li').length))return
  const links=$(e).find('a[href^="#"]').toArray().filter(a=>/^\s*[*†‡\d\[\]]+\s*$/.test(clean(a))||$(a).parents('sup').length).map(a=>$(a).attr('href'))
  let refs=[...head,...links]
  if(tag==='td'){
   let col=$(e).index(),table=$(e).closest('table')
   refs.push($(e).siblings('th').first().data('key'),table.find('tr').first().children('th').eq(col).data('key'))
  }
  const node=add(e,tag==='th'?'header':tag==='td'?'cell':tag==='aside'?'note':'passage',t,refs)
  $(e).data('key',node.id)
 })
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
