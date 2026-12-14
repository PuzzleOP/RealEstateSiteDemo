import {addGround} from './ground.js'
import {addCity} from './city.js'
import {horizon} from './horizon.js'
import {streetscape} from './avenue.js'
// Paragon LIC at Vernon Boulevard. Street geometry simplified from OpenStreetMap.
// © OpenStreetMap contributors https://www.openstreetmap.org/copyright
// Tower envelope, orientation and window bays interpreted from Paragon's public
// unit diagrams and marketing elevations. Floor and site coordinates in meters.
export function makeSite(T,dusk=document.querySelector('[data-key=dusk]')) {
const root=new T.Group(),group=new T.Group(),district=new T.Group()
group.name='Paragon LIC • Anable Basin'
const pi=Math.PI, right=pi/2, yaw=-2.22
root.rotation.y=yaw;root.add(group,district);district.position.set(6.95,0,24.65)
let state=127011
const rand=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296)
const pick=a=>a[Math.floor(rand()*a.length)]
const V=(...a)=>new T.Vector3(...a), up=V(0,1,0)
const boxGeo=new T.BoxGeometry(), leafGeo=new T.IcosahedronGeometry(1,1), cylGeo=new T.CylinderGeometry(1,1,1,14)
const batches=new Map(),palette=new Map()
function add(g,x,y,z,w,h,d,c,ry=0,rx=0,rz=0){
 if(!c.isMaterial){
  if(!palette.has(c)) palette.set(c,new T.MeshStandardMaterial({color:c,roughness:.78}))
  c=palette.get(c)
 }
 const key=g.uuid+c.uuid
 if(!batches.has(key))batches.set(key,{g,m:c,list:[]})
 batches.get(key).list.push(new T.Matrix4().makeRotationFromEuler(new T.Euler(rx,ry,rz,'YXZ')).scale(V(w,h,d)).setPosition(x,y,z))
}
const box=(...a)=>add(boxGeo,...a), tube=(...a)=>add(cylGeo,...a), leaf=(...a)=>add(leafGeo,...a)
function tex(w,h,paint,light=.2){
 const cv=document.createElement('canvas');cv.width=w;cv.height=h
 paint(cv.getContext('2d'),w,h)
 const map=new T.CanvasTexture(cv);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
 return new T.MeshStandardMaterial({map,emissiveMap:map,emissive:0xffffff,emissiveIntensity:light,roughness:.43})
}
function grad(ctx,h,colors){
 const g=ctx.createLinearGradient(0,0,0,h)
 colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c))
 ctx.fillStyle=g
}
const metal='#292b30',basalt='#494746',black='#181a20',sill='#5c4940',roofMat='#85817d'
const copper=new T.MeshStandardMaterial({color:'#d88d5e',metalness:.25,roughness:.31,emissive:'#7c3717',emissiveIntensity:.27})
const trim=new T.MeshStandardMaterial({color:'#ffd6a2',metalness:.14,roughness:.35,emissive:'#f1a367',emissiveIntensity:.52})
const brass='#91593d',lumen=new T.MeshBasicMaterial({color:0xffdeb0})
const rail=new T.MeshStandardMaterial({color:'#a1c2ce',transparent:true,opacity:.43,depthWrite:false,roughness:.12})
// Glazing carries cool reflections, interior lamplight and curtains at different depths.
function glazing(k){
 return tex(256,384,(c,w,h)=>{
 const lit=k>=7&&k<10
 grad(c,h,lit?['#7d665d','#d1a176','#9f7259','#403630']:k<3?['#68819c','#8da4b3','#887d79','#474959']:['#384a61','#576680','#635f67','#383744'])
 c.fillRect(0,0,w,h)
 c.fillStyle='#24242d70';c.fillRect(0,0,w,33)
 if(k<10){
 c.fillStyle='#171b2844';c.fillRect(23,55,112,287)
 c.fillStyle='#20263655';c.fillRect(34,68,86,274)
 }
 if(k%2===0&&k<10){
  c.fillStyle='#d8c8ad55';c.fillRect(151,20,105,364)
  for(let j=0;j<14;j++){c.fillStyle='rgba(30,27,32,'+rand()*.18+')';c.fillRect(151+8*j,20,4,364)}
 }
 if(lit){
  const glow=c.createRadialGradient(167,151,5,167,151,162)
  glow.addColorStop(0,'#ffcd80cc');glow.addColorStop(1,'#f0a14500')
  c.fillStyle=glow;c.fillRect(0,0,w,h)
  c.fillStyle='#42372f';c.fillRect(166,0,2,127)
  c.fillStyle='#fff4c4';c.fillRect(134,125,64,20)
  c.fillStyle='#574338';c.fillRect(53,270,190,34);c.fillRect(69,300,4,47);c.fillRect(222,300,4,47)
 }
 for(let j=0;j<13;j++){
  const ht=rand()*100+45
  c.fillStyle='#161a2830';c.fillRect(22*j,h-ht,21,ht)
 }
 c.fillStyle='#ffffff35';c.fillRect(1,0,3,h)
 },litFactor(k))
}
function litFactor(k){return k>=7&&k<10?.62:.28}
const glass=Array.from({length:10},(_,i)=>glazing(i))
const glassState=state, clearPane=glazing(11)
state=glassState
// x increases toward Vernon, z increases toward 46th Avenue.
// Each face uses u along its street and d outward, from the viewer's left to right.
function face(a,x,z){
 const co=Math.cos(a),si=Math.sin(a)
 const at=(u,y,d)=>[x+u*co+d*si,y,z-u*si+d*co]
 const b=(u,y,d,w,h,t,m,rx=0,rz=0)=>box(...at(u,y,d),w,h,t,m,a,rx,rz)
 return {at,b}
}
const floors=[0,4.98,8.76,12.54,16.32]
for(let i=5;i<=23;i++)floors.push(16.32+(i-4)*3.33)
const roof=floors[23],base=floors[4],crown=roof-9.99
const tower=[face(right,15.9,0),face(pi,0,-15),face(-right,-15.9,0),face(0,0,15)]
const treeColors=['#67784c','#597145','#40553b','#829256','#a3a95e']
function tree(x,z,h,y=0){
 tube(x,y+h*.28,z,h*.021,h*.56,h*.021,'#504238')
 let c=pick(treeColors)
 for(let i=0;i<10;i++){
  const a=i*2.4,r=i*.019*h,sz=h*(.112+.063*rand())
  leaf(x+r*Math.sin(a),y+h*(.83-i*.029+rand()*.085),z+r*Math.cos(a),sz,sz*1.24,sz,i%4?c:pick(treeColors),a,i)
 }
}
function planter(x,y,z,s){
 box(x,y+.215,z,s,.43,.51,sill)
 for(let i=0;i<6;i++)leaf(x+(rand()-.5)*s,y+.55+rand()*.2,z,.24,.2+rand()*.3,.26,pick(treeColors),i)
}
box(0,(base+crown)/2,0,31.62,crown-base,29.82,basalt)
for(let s=0;s<4;s++){
 const {at,b}=tower[s],width=s%2?31.8:30
 const gap=width/4,height=crown-base
 for(let i=0;i<4;i++){
  const u=gap*(i-1.5),w=gap-.65
  const balcony=(s%2===0&&i===3)||(s%2===1&&i===0)
  b(u,base+height/2,.01,w+.1,height,.25,black)
  for(let j=4;j<20;j++){
   const y=floors[j],pc=(j>15?.04:.15)+rand()*.17
   const mode=rand()<pc?7+Math.floor(rand()*3):Math.floor(rand()*7)
   const count=balcony?4:6
   for(let k=0;k<count;k++){
    const ax=u+(k+.5-count/2)*(w-.24)/count,cw=(w-.24)/count
    const pane=rand()<.66?mode:Math.floor(rand()*7)
    b(ax,y+1.69,.178,cw-.063,3.025,.09,pane<7&&(j+k+i)%3===1?clearPane:glass[pane])
    b(ax-cw/2,y+1.66,.222,.065,3.25,.13,metal)
    if(k%3===1)b(ax,y+1.11,.247,cw,.055,.127,black)
   }
   b(u,y+.105,.211,w,.225,.2,black)
   b(u,y+3.235,.216,w,.192,.2,metal)
   b(u,y+1.9,.229,w,.083,.136,metal)
   // North corner terraces line up with the F-line living rooms.
   const slab=balcony&&s===1?j%2===1:((j+i)%2===0||j===4)
   if(slab){
    const out=balcony?1.88:.84
    b(u,y+.02,out/2,w+.17,.34,out,copper)
    b(u,y-.11,out,w+.17,.06,.035,brass)
    b(u,y+.165,out,w+.17,.041,.035,trim)
    if(balcony){
     b(u,y+.72,out-.13,w-.18,1.03,.052,rail)
     b(u,y+1.236,out-.13,w-.11,.052,.081,metal)
     for(let t=1;t<5;t++)b(u+(t/5-.5)*w,y+.73,out-.13,.038,1.05,.048,sill)
     if(rand()>.28)planter(...at(u+(rand()-.5)*4.3,y+.18,1.16),1.03)
    }
   }
  }
  for(let sign of [-1,1]){
   const r=sign*w*.5,out=balcony?1.83:.81
   b(u+r,base+height/2,out/2,.189,height,out,copper)
   b(u+r,base+height/2,out,.186,height,.04,trim)
   b(u+r-sign*.104,base+height/2,.36,.05,height,.24,brass)
  }
  b(u,crown-.17,.4,w,.32,.84,copper)
 }
 b(0,crown,.31,width+1.72,.37,1.12,metal)
 b(0,crown+.19,.87,width+1.72,.061,.05,sill)
}
// Penthouse curtain wall and champagne fins.
box(0,(crown+roof)/2,0,28.8,roof-crown,27.1,'#87817a')
for(let s=0;s<4;s++){
 const {b}=tower[s],w=s%2?29:27.3,n=20
 for(let j=20;j<23;j++){
  const y=floors[j]
  for(let i=0;i<n;i++)b((i+.5-n/2)*w/n,y+1.67,-1.36,w/n-.06,3.17,.145,glass[Math.floor(rand()*5)])
  b(0,y,-1.27,w,.2,.16,sill)
 }
 for(let i=0;i<=n;i++){
  const u=(i-n/2)*w/n
  b(u,crown+5.22,-1.03,.137,10.14,.75,copper)
  b(u,crown+5.22,-.639,.131,10.14,.045,trim)
 }
 b(0,roof-.1,-1.27,w,.29,.25,basalt)
}
box(0,roof,0,28.9,.17,27.33,roofMat)
box(-2,roof+1.23,2,12,2.42,11.5,metal)
box(-2,roof+2.45,2,12.23,.13,11.8,roofMat)
for(let i=0;i<6;i++){
 const x=6.23+i%2*2.6,z=-5+Math.floor(i/2)*3
 box(x,roof+.8,z,2.32,1.44,2.72,basalt)
 tube(x,roof+1.55,z,.81,.12,.81,metal)
}

// Retained factory, the passage from 46th Avenue and the basin-facing promenade.
function factory(x,z,w,d){
 box(x,base/2,z,w,base,d,basalt)
 box(x,base,z,w+.11,.23,d+.11,roofMat)
 for(let s=0;s<4;s++){
  const span=s%2?w:d,n=Math.max(1,Math.round(span/8)),step=span/n
  const a=s===0?right:s===1?pi:s===2?-right:0
  const {b}=face(a,x+Math.sin(a)*w/2,z+Math.cos(a)*d/2)
  b(0,base+.41,0,span,.89,.53,basalt)
  b(0,base+.87,0,span+.2,.11,.59,metal)
  for(let i=0;i<n;i++){
   const u=step*(i+.5-n/2),ww=step-1.17
   b(u-step/2,base/2+.35,0,.96,base+.7,.67,basalt)
   for(let j=0;j<4;j++){
    const y=floors[j],h=j===0?3.36:2.25
    const mode=j===0?pick([4,7,8,9]):pick([0,2,3,5])
    b(u,y+1+h/2,.15,ww+.2,h+.22,.33,metal)
    for(let k=0;k<6;k++)b(u+ww*(k-2.5)/6,y+1+h/2,.33,ww/6-.091,h,.07,k%3===1&&mode<7?clearPane:glass[mode])
    b(u,y+1.07+h,.38,ww+.17,.11,.42,copper)
    b(u,y+.88,.22,ww+.17,.13,.4,metal)
    if(j===0)b(u,y+4.07,1.01,ww+.21,.13,2.03,copper,.167)
   }
  }
  b(span/2,base/2+.35,0,.96,base+.7,.67,basalt)
 }
}
factory(0,-.05,32.02,30.4)
factory(38.73,0,13.6,30.3)
factory(23.96,-9,16,13)
// Limestone steps along the north side of the factory.
for(let i=0;i<6;i++)box(38.68,.08*(i+1),-18.45+i*.32,5.85,.16*(i+1),.324,'#c1b4a6')
box(38.68,.48,-16.16,5.85,.96,1.07,'#b9afa2')
box(38.68,2.45,-16.64,3.2,3,.11,metal)
for(let sign of [-1,1]){
 box(38.68+sign*.776,2.45,-16.708,1.44,2.8,.04,glass[8])
 box(38.68+sign*.16,2.33,-16.772,.053,1.34,.055,trim)
 for(let i=0;i<3;i++)tube(38.68+sign*2.83,.5+i*.39,-18.49+i*.8,.026,1.02,.026,metal)
 box(38.68+sign*2.83,1.41,-17.69,.056,.056,1.92,metal,0,-.453)
}
for(let i=0;i<5;i++){
 box(29.44+i*2,base+.48,-6.8,1.8,.96,9.7,basalt)
 for(let j=0;j<3;j++)tube(29.44+i*2,base+.995,-10+j*3.2,.72,.1,.72,metal)
}
// Factory courtyard, gate and terrace, inside the corrected lot.
box(14.85,.001,-21.83,61.2,.048,12.95,'#bbb1a1')
for(let i=0;i<11;i++){
 const x=-14+i*5.43
 if(i===6)continue
 box(x,.28,-21.2,3.68,.56,1.57,brass)
 box(x,.46,-22.24,3.4,.16,.62,'#947050')
}
for(let j=0;j<5;j++)box(48.25,.084,-12.55+j*6,1.46,.17,1.85,metal)
for(const {m,g,list} of batches.values()){
 const mesh=new T.InstancedMesh(g,m,list.length)
 list.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix))
 mesh.castShadow=!m.isMeshBasicMaterial&&!m.transparent
 mesh.receiveShadow=!m.isMeshBasicMaterial
 group.add(mesh)
}
addGround(T,district)
addCity(T,district)
streetscape(T,district)
const {sky,skylineMesh}=horizon(T,district,dusk)
// The district keeps a single origin. Interior floors place it relative to each camera.
const world=a=>V(...a).applyAxisAngle(up,yaw).toArray()
function marker(side,floor,u,w,d){
 const {at}=tower[side]
 const y=(floors[floor-1]+floors[floor])/2
 return [[-1,1],[1,1],[1,-1],[-1,-1]].map(([a,b])=>world(at(u+a*w/2,y+b*1.21,d)))
}
const spots=[marker(1,3,-4.01,5.54,1.82),marker(0,10,3.75,6.22,.42),marker(1,10,3.97,6.35,.42),marker(1,12,-11.92,6.37,1.93),marker(0,16,3.75,6.22,.42)]
const rim=[[-15.9,roof,-15],[15.9,roof,-15],[15.9,roof,15],[-15.9,roof,15]].map(world)
let last=null
function setView(key){
 if(key===last)return
 last=key
 const inside=key>=0
 group.visible=!inside
 sky.visible=skylineMesh.visible=key!==-2
 root.rotation.y=inside?pi/2:yaw
 if(!inside){root.position.set(0,0,0);return}
 const [x,z,y]=[[4,-9.5,floors[2]],[11,-3.75,floors[9]],[-4,-9.3,floors[9]],[9,-10,floors[11]],[11,-3.75,floors[15]]][key]
 root.position.set(-z,-y,x)
}
return {group:root,setView,eye:[0,39.35,184],aim:[0,41.75,0],fov:34.75,spots,roof:rim,top:{aim:[0,0,0],width:455.11111,angle:yaw+.248,roof:rim}}
}




