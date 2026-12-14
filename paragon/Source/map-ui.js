import {streets} from './ground-data.js'
export function installMap(T,site){
 const wrap=document.createElement('div')
 wrap.id='basemap'
 document.querySelector('#stage').append(wrap)
 const compass=document.createElement('div')
 compass.id='north';compass.innerHTML='<b>N</b><svg width="18" height="24" viewBox="0 0 18 24"><path fill="#ffe1a5" stroke="none" d="M9 1 17 22 9 17 1 22Z"/></svg><span></span>'
 wrap.append(compass)
 const scale=compass.lastElementChild
 const byName=new Map()
 // Points come from street centerlines. Orient each label to the selected segment.
 const lines=streets.flatMap(({name,w,p})=>{
   if(w<7||!name)return []
   return p.slice(1).flatMap(([a,b],j)=>{
    const [x,z]=p[j],len=Math.hypot(a-x,b-z)
    if(len<31)return []
    let q=Math.atan2(b-z,a-x)+.248
    if(q>Math.PI/2)q-=Math.PI
    if(q<-Math.PI/2)q+=Math.PI
    return [{name,x:(a+x)/2,z:(b+z)/2,q,len,w}]
   })
 })
 lines.push({name:'Anable Basin',x:-111,z:-79,q:.248,len:138,w:37,water:true},
  {name:'East River',x:-494,z:-40,q:-1.125,len:550,w:140,water:true})
 const V=(x,z)=>new T.Vector3(x+6.95,0,z+24.65).applyAxisAngle(new T.Vector3(0,1,0),site.top.angle-.248)
 for(const l of lines){
  l.pos=V(l.x,l.z)
  if(!byName.has(l.name)){
   const el=document.createElement('span');el.textContent=l.name;el.className=l.water?'waterLabel':''
   el.hidden=true;wrap.append(el);byName.set(l.name,el)
  }
 }
 let show=true
 const toggle=()=>{show=!show;wrap.classList.toggle('muted',!show)}
 function position(cam,W,H,proj){
  const k=W/(cam.right-cam.left)
  const meters=[10,20,50,100,200,500].find(v=>v*k>43)||500
  scale.style.width=Math.round(k*meters)+'px';scale.textContent=meters+' m'
  if(!show)return
  const placed=[],visible=new Set()
  const [px,py]=proj(V(-6.95,-24.65))
  const avoid=(x,y,w,h)=>placed.some(([a,b,c,d])=>Math.abs(a-x)<w+c&&Math.abs(b-y)<h+d)
  placed.push([px,py,70,27],[W*.942,H*.185,52,53],[W*.943,W>650?H*.50:H*.76,40,88])
  let candidates=[]
  for(const l of lines){
   const [x,y]=proj(l.pos),width=6.25*l.name.length+17
   if(l.len*k<width*(l.name==='Vernon Boulevard'?.62:.89)||x<60||x>W-62||y<100||y>H-85||x<W*.35&&y>H*.595)continue
   let score=l.w*12-Math.hypot(x-W*.48,y-H*.45)*.21
   if(l.name==='Vernon Boulevard'||l.name==='46th Avenue')score+=110
   candidates.push({...l,x,y,width,score})
  }
  for(let {name,x,y,width,q} of candidates.sort((a,b)=>b.score-a.score)){
    const w=width*.5*Math.abs(Math.cos(q))+14,h=width*.5*Math.abs(Math.sin(q))+14
    if(visible.has(name)||avoid(x,y,w,h))continue
    const node=byName.get(name)
    node.hidden=false;node.style.transform='translate('+x+'px,'+y+'px) translate(-50%,-50%) rotate('+q+'rad)'
    placed.push([x,y,w,h]);visible.add(name)
  }
  for(const [k,el] of byName)if(!visible.has(k))el.hidden=true
 }
 return {position,toggle,get enabled(){return show}}
}
