import {setupRealSky} from './realSky.js'
import {installMap} from './map-ui.js'
import {prepareRooms} from './prefetch.js'
import {finish,baseScale} from './project.js'
import * as T from 'three'
import {rooms,model} from './all.js'
import {makeSite} from './site.js'
import {dress,verticals} from './finishing.js'
import {enhanceMaterials} from './materials.js'
import {enhanceGeometry} from './geometry.js'
import {createWalker} from './walk.js'
const $=s=>document.querySelector(s),body=document.body,canvas=$('#view'),stage=$('#stage'),V=(...a)=>new T.Vector3(...a)
const PI=Math.PI,clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),lerp=(a,b,t)=>a+(b-a)*t,ease=x=>(1-Math.cos(clamp(x)*PI))/2,num=i=>String(i+1).padStart(2,'0')
const S=new T.Scene(),persp=new T.PerspectiveCamera(34,1,.05,1000),ortho=new T.OrthographicCamera(-1,1,1,-1,.05,1000)
const renderer=new T.WebGLRenderer({canvas,alpha:false,antialias:false,powerPreference:'high-performance'})
renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.type=T.PCFSoftShadowMap
const sun=new T.DirectionalLight(0xffead2,1.97),hemi=new T.HemisphereLight(0xfffdf9,0xecdac6,1.74)
sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.015;sun.shadow.bias=-.00014
const floor=new T.Mesh(new T.PlaneGeometry(80,80),new T.MeshBasicMaterial({color:0xeae5df}));floor.rotation.x=-PI/2;floor.position.y=-.255;floor.receiveShadow=true
S.add(sun,sun.target,hemi,floor)
const site=makeSite(T),useRealSky=setupRealSky(T,site);S.add(site.group);const mapUI=installMap(T,site)
const cache=[],nav=['ext','apt','plan','tour'],album=$('#gallery'),photos=JSON.parse($('#photoData').textContent)
let idx=1,twin=false,mode=0,point=0,area=false,view=null,live=false,moved=false,t=0,f=0,panX=0,panZ=0,zoom=1,dirty=true,anim=null,first=true,spin=0,approach=0,push=0,angle=0,sceneKey='',cam=persp,W=0,H=0,aspect=1,active=null,albumKey=0,photoIndex=0
const category=()=>twin&&!idx?5:idx, short=()=>rooms[idx][1],source=()=>albumSections[albumKey]
function prepareInterior(room){
 if(room.detailed)return
 dress(T,room,null,renderer)
 enhanceGeometry(T,room)
 enhanceMaterials(T,room,images,renderer)
 room.detailed=true
}
function useRoom(){
 const k=category()
 if(!cache[k]){cache[k]=model(idx,twin);S.add(cache[k].group)}
 view=cache[k]
 prepareInterior(view)
}
const gl=renderer.getContext()
const maxSide=Math.min(renderer.capabilities.maxTextureSize,gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),...gl.getParameter(gl.MAX_VIEWPORT_DIMS))
const fit=()=>{
 W=Math.max(1,innerWidth);H=Math.max(1,innerHeight);aspect=W/H
 // Keep pointer coordinates in CSS pixels. Size the GPU buffers independently.
 const budget=matchMedia("(pointer:coarse)").matches?2800000:4400000
 const limit=Math.min(maxSide/Math.max(W,H),Math.sqrt(budget/(W*H)))
 const scale=Math.min(limit,Math.max(baseScale(W,H),Math.min(devicePixelRatio||1,2)))
 renderer.setSize(Math.max(1,Math.round(W*scale)),Math.max(1,Math.round(H*scale)),false)
 dirty=true
}
fit();addEventListener('resize',fit)
function reset(){t=f=panX=panZ=0;zoom=1;moved=false;dirty=true}
const imageKey=()=> mode===0?area?'site':'front':mode===1?'c'+category():mode===2?null:view.stops[point].pic
const light=(key)=>{
 if(key===sceneKey)return;sceneKey=key
 let ext=mode===0,inside=mode===3
 let a=ext?area?272:158:14
 sun.position.set(...(ext?area?[-148,338,114]:[-111,178,154]:[-5,8,-3]))
 sun.target.position.set(0,ext&&!area?32:0,0)
 sun.intensity=inside?.79:ext?!area?1.15:2.13:1.92
 hemi.intensity=inside?1.63:ext?area?1.62:1.42:1.77
 hemi.color.set(ext&&!area?0xb7cef8:0xfff9f2)
 hemi.groundColor.set(ext&&!area?0xd6b6b3:0xefdaca)
 Object.assign(sun.shadow.camera,{near:.04,far:ext?720:45,left:-a,right:a,top:a,bottom:-a});sun.shadow.camera.updateProjectionMatrix()
 renderer.shadowMap.needsUpdate=true
}
const still=$('#plates'),pins=$('#pins'),svg=$('#target')
let markers=[]
function marker(label,n,click,type=''){
 const b=document.createElement('button');b.className='pin '+type;b.textContent=n;b.onclick=click;b.setAttribute('aria-label',label);pins.append(b)
 let path
 if(mode===0){path=document.createElementNS('http://www.w3.org/2000/svg','path');path.onclick=click;svg.append(path);for(let el of [b,path]){
 el.onmouseenter=()=>{path.classList.add('hot');if(!anim&&!area){let j=rooms.findIndex(r=>r[1]===n);if(j>=0){describe(j);$('#action span').textContent='Explore '+rooms[j][1];warmChoice(j)}}}
 el.onmouseleave=()=>{path.classList.remove('hot');if(!anim&&!area){describe(idx);$('#action span').textContent='Explore '+short()}}
 }}
 markers.push({b,path})
}
const gallery=$('#gallery')
function showPhoto(){
 const key=source(),list=photos[key],obj=list[photoIndex]
 $('#fullPhoto').src=images[obj.filename].src;$('#fullPhoto').alt=obj.title
 $('#album').textContent=key
 $('#photoTitle').textContent=obj.title;$('#credits').textContent=num(photoIndex)+' / '+list.length+'   ·   Paragon LIC  ·  Project gallery'
 Array.from($('#sections').children).forEach((el,j)=>el.classList.toggle('selected',albumKey===j))
}
function openAlbum(k){
 albumKey=k;photoIndex=0
 if(mode===3&&k===1)photoIndex=Math.max(0,photos[source()].findIndex(p=>p.filename===imageKey()))
 showPhoto();album.showModal()
}
function nextPhoto(dir){let n=photos[source()].length;photoIndex=(photoIndex+n+dir)%n;showPhoto()}
$('#nextPhoto').onclick=()=>nextPhoto(1);$('#backPhoto').onclick=()=>nextPhoto(-1)
function little(label,fn,pressed){
 let el=document.createElement('button');el.textContent=label;el.onclick=fn;if(pressed!==undefined)el.setAttribute('aria-pressed',pressed)
 $('#little').append(el)
}
const price=j=>'$'+rooms[j][6].toLocaleString('en-US')
function stats(j){
 const [name,unit,size,type,baths,exposure]=rooms[j]
 $('#stats').innerHTML=type+' &nbsp;·&nbsp; '+baths+' &nbsp;·&nbsp; '+size.toLocaleString('en-US')+' ft²<small>'+price(j)+' &nbsp;·&nbsp; '+exposure+' exposure'+(j===3?' &nbsp;·&nbsp; Balcony':'')+'</small>'
}
function describe(j){
 $('#eyebrow').textContent='Floor '+parseInt(rooms[j][1])+'  /  Long Island City'
 $('h1').textContent=rooms[j][0]
 stats(j)
}
function showPlan(){
 const modal=$('#blueprint')
 $('#sheet').src=images[short()+'.png'].src
 $('#sheet').alt='Published plan for '+short()
 $('#planTitle').textContent='Residence '+short()+'  /  Original plan'
 modal.classList.remove('magnified');modal.showModal();$('#planBody').scrollTo(0,0)
}
$('#sheet').onclick=()=>$('#blueprint').classList.toggle('magnified')
const images=Object.fromEntries([...still.children].map(img=>[img.dataset.key,img]))
const albumSections=['Building','Interiors','Amenities','Neighborhood']
albumSections.forEach((n,j)=>{
 const el=document.createElement('button');el.textContent=n;el.onclick=()=>{albumKey=j;photoIndex=0;showPhoto()};$('#sections').append(el)
})
rooms.forEach((r,j)=>{
 let el=document.createElement('button'),src='c'+j
 el.innerHTML='<img alt=""><div><strong>'+r[0]+'</strong><small>'+r[3]+' · '+r[2].toLocaleString('en-US')+' ft²</small></div><span>'+price(j)+'</span>'
 el.onmouseenter=()=>warmChoice(j);el.firstChild.src=images[src].src;el.onclick=()=>{$('#picker').close();go(1,j)}
 $('#choices').append(el)
})
function ui(){
 const [name,,size,guests,beds,slug]=rooms[idx],ext=mode===0,inside=mode===3,plan=mode===2,studio=mode===1||plan
 body.classList.toggle('room',inside);body.classList.toggle('paper',studio);body.classList.toggle('site',area)
 $('#shade').style.opacity=studio?0:1;$('#location').hidden=!ext;$('#location').textContent=area?'Building':'Site'
 $('#location').setAttribute('aria-pressed',area)
 $('#guide').style.visibility=area?'hidden':''
 $('#caption').hidden=inside
 $('#caption').textContent=ext?area?'Drag to pan  ·  Scroll to zoom':'Concept · Approximate windows':'Illustrative layout'
 $('#hint').textContent=ext?'Select a numbered window':plan?'Select a number to step inside':inside?'Drag to look around':'Drag to rotate  ·  Scroll to enter'
 body.classList.toggle('walking',inside);if(!inside)body.classList.remove('immersive')
 $('#little').replaceChildren();svg.replaceChildren();pins.hidden=false;pins.replaceChildren();markers=[]
 if(ext){
 if(area){
 $('#eyebrow').textContent='North up  /  Queens, NY';$('h1').textContent='Paragon LIC';$('#stats').textContent='5-45 46th Avenue  ·  Long Island City'
 little('Waterfront',()=>mapTour())
 little('Street names',e=>{mapUI.toggle();e.currentTarget.setAttribute('aria-pressed',mapUI.enabled)},mapUI.enabled)
 marker('Return to the building','Paragon LIC ↗',()=>go(0),'roof')
 }else{
 describe(idx)
 rooms.forEach((r,j)=>marker(r[0],r[1],()=>go(1,j),'homepin'))
 }
 }else{
 $('#eyebrow').textContent=inside?name+' · '+num(point)+' / '+String(view.stops.length).padStart(2,'0'):'Floor '+parseInt(short())+'  /  '+(plan?'Floor plan':'3D model')
 $('h1').textContent=inside?view.stops[point].title:name
 if(!inside)stats(idx)
 if(plan)view.stops.forEach((s,j)=>marker(s.title,num(j),()=>go(3,idx,j)))
 if(!inside)little('Original plan',showPlan)
 }
 if(!area)little('Gallery',()=>openAlbum(ext?0:1))
 if(ext&&!area)little('Residences  ⌄',()=>$('#picker').showModal())
 $('#choose').hidden=ext&&!area
 $('#action span').textContent=ext?area?'View building':'Explore '+short():studio?'Step inside':point===view.stops.length-1?'Next home':'Next view'
 nav.forEach((id,j)=>{$('#'+id).classList.toggle('on',mode===j);$('#'+id).setAttribute('aria-pressed',j===mode);$('#choices').children[j]?.classList.toggle('current',j===idx)})
 ;[...$('#choices').children].forEach((b,i)=>b.classList.toggle('current',i===idx))
 dirty=true
}
function frame(){
 const tall=aspect<1.17
 let s=Math.min(W*(tall?.96:.636),H*(tall?.565:.92))
 const cx=W*(tall?.5:.615),cy=H*(tall?.377:.474)
 return [cx-s/2,cy-s/2,s,s]
}
function imageRect(img){
 if(mode===1)return frame()
 let r=img.naturalWidth/img.naturalHeight||1.777
 let w=Math.max(W,H*r)
 if(area)w=Math.max(W,H*r*.88)
 let h=w/r
 let x=(W-w)/2,y=(H-h)/2
 if(mode===0&&!area){
 if(aspect<.85){w=Math.max(W,H*r*.774);h=w/r;y=0;x=(W-w)*.491}
 else if(aspect>1.78){h=Math.min(H*1.106,w/r);w=h*r;y=(H-h)*.4;x=(W-w)/2}
 }else if(area&&h<H)y=(H-h)*.4
 return [x,y,w,h]
}
const display=finish(renderer,S)
let blend=0,drift=null
const aimCamera=(camera,center,yaw,pitch,dist)=>{
 camera.position.copy(center).add(V(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(dist));camera.lookAt(center)
}
function txt(el,s){if(el.textContent!==s)el.textContent=s}
const distCam=cam=>Math.hypot(cam.position.x,cam.position.z)
function draw(){
 dirty=false
 const ext=mode===0,inside=mode===3,studio=mode===1||mode===2,plan=mode===2
 const key=rail?'c'+category():imageKey(),photo=!!key&&!inside&&!live&&!moved,img=inside?null:images[key],rect=img?imageRect(img):null
 let sw=$('#switch')
 sw.hidden=!inside&&(!key||plan||area)
 txt(sw,inside?'Clean view':photo?'View 3D':'View render')
 if(inside){
   const near=view.walker.offset.lengthSq()>.45?nearestRoom():point
   txt($('h1'),view.stops[near].title)
   txt($('#eyebrow'),'Residence '+short()+'  /  '+num(near)+' of '+num(view.stops.length-1))
   txt($('#stats'),matchMedia('(pointer:coarse)').matches?'Use the pad to walk  ·  Drag to look':'WASD to walk  ·  Drag to look')
 }
 if(mode===1)txt($('#hint'),photo?'Drag to rotate  ·  Scroll to enter':'Live 3D  ·  Drag to rotate')
 if(ext&&!area)txt($('#hint'),photo?'Select a numbered window':'Live 3D  ·  Drag to orbit')
 if(mode===1||ext){
 const label=!photo&&!moved&&!area?(ext?'Drag to orbit':'Drag to rotate'):''
 txt($('#caption'),label||(ext?area?'Drag to pan  ·  Scroll to zoom':'Concept · Approximate windows':'Illustrative layout'))
 }
 active=img
 useRealSky(inside);site.group.visible=ext||inside;if(ext||inside)site.setView(inside?idx:area?-2:-1);floor.visible=studio
 for(let obj of cache)if(obj)obj.group.visible=!ext&&obj===view
 if(!ext)view.full(inside)
 light(ext?'site'+area:(inside?'in':'cut')+category())
 S.background=studio?new T.Color(0xeae5df):ext?null:new T.Color(0xeedac2)
 S.fog=(ext&&!area||inside)?new T.Fog(0xac9eaa,100,5150):null
 cam=studio||area?ortho:persp;cam.near=ext&&!area?.72:.05;cam.far=cam===persp?7300:1300;cam.clearViewOffset();cam.up.set(0,1,0);cam.zoom=1
 let ref=null,strength=0,reveal=0
 if(ext&&!area){
 const [x,y,w,h]=rect,aim=V(...site.aim),dist=V(...site.eye).distanceTo(aim)
 ref=new T.PerspectiveCamera(site.fov,w/h,.72,7300)
 aimCamera(ref,aim,0,-.013,dist)
 aimCamera(cam,aim,t,clamp(f-.013,-.039,1.19),dist)
 let extent=1
 if(approach>0){
 let corners=site.spots[idx],to=V(...corners[0]).lerp(V(...corners[2]),.5)
 let targetProgress=1-(1-approach)**2
 aim.lerp(to,targetProgress)
 let distance=geometric(dist,8.7,approach)
 aimCamera(cam,aim,t,clamp(f-.013,-.14,1.19)*(1-targetProgress),distance)
 extent=1-targetProgress
 }
 cam.fov=site.fov;cam.zoom=zoom;cam.setViewOffset(w,h,(w-W)/2+((W-w)/2-x)*extent,(h-H)/2+((H-h)/2-y)*extent,W,H)
 const deviation=Math.hypot(wrapAngle(t),f,approach*.27)
 strength=1-ease(deviation/.71)
 reveal=ease(deviation/.226)
 }else if(area){
 let a=site.top.angle
 const maxPan=1000-site.top.width/(2*zoom)
 panX=clamp(panX,-maxPan,maxPan);panZ=clamp(panZ,-maxPan,maxPan)
 let to=V(...site.top.aim).add(V(panX*Math.cos(a)+panZ*Math.sin(a),0,-panX*Math.sin(a)+panZ*Math.cos(a)))
 cam.up.set(-Math.sin(a),0,-Math.cos(a));cam.position.copy(to).add(V(0,345,0));cam.lookAt(to)
 let k=site.top.width/Math.max(W,H*1.44)/zoom,cx=W/2,cy=H*(aspect<.85?.419:.468)
 Object.assign(cam,{left:-cx*k,right:(W-cx)*k,top:cy*k,bottom:-(H-cy)*k})
 ref=new T.OrthographicCamera(-site.top.width/2,site.top.width/2,128,-128,.05,1300);ref.up.copy(cam.up);ref.position.set(0,345,0);ref.lookAt(0,0,0);strength=.90*smooth((zoom-.46)/.47);reveal=1
 }else if(inside){
 let q=view.stops[point],s=new T.Spherical().setFromVector3(q.target.clone().sub(q.eye))
 s.theta-=t;s.phi=clamp(s.phi-f,.11,3.02)
 cam.position.copy(view.walker.eye)
 cam.lookAt(cam.position.clone().add(V().setFromSpherical(s)))
 cam.aspect=aspect;cam.fov=clamp(360/PI*Math.atan(Math.tan((q.fov+Math.max(0,1-aspect)*28)*PI/360)/zoom),38,108)
 }else{
 let [x,y,s]=frame(),cx=x+s/2,cy=y+s/2,{W:w,D:d}=view
 let A=plan?0:.41+t+spin,P=plan?PI/2-.0001:clamp(1.078+f,.28,1.555)
 let edge=Math.max(w*.917+d*.399,(w*.399+d*.917)*.88+.8)*1.146
 let planar=Math.max(w/(aspect<1.17?W*.854:W*.57),d/(H*(aspect<1.17?.51:.767)))*H*1.09
 let size=plan?planar:edge*H/s
 if(rail){A=rail.yaw;P=rail.tilt;size=geometric(edge*H/s,planar,rail.p)}
 if(spin&&mode===1){let pack=smooth(Math.abs(spin)/.245);cx=lerp(cx,W*.5,pack);cy=lerp(cy,H*.5,pack)}
 size*=Math.pow(.305,push);size/=zoom
 let to=V(panX,.48,panZ)
 if(push){const anchor=1-(1-push)**2;to.lerp(view.stops[point].point,anchor);cx=lerp(cx,W*.5,anchor);cy=lerp(cy,H*.5,anchor)}
 aimCamera(cam,to,A,P,35)
 Object.assign(cam,{left:-size*cx/H,right:size*(W-cx)/H,top:size*cy/H,bottom:-size*(H-cy)/H})
 if(!plan||rail){
 ref=new T.OrthographicCamera(-edge*.5,edge*.5,edge*.5,-edge*.5,.05,1000)
 aimCamera(ref,V(0,.48,0),.41,1.078,35)
 let delta=Math.acos(clamp(cam.getWorldDirection(V()).dot(ref.getWorldDirection(V())),-1,1))
 // Orthographic projection remains valid on the floor even at large yaw.
 let turn=Math.abs(Math.atan2(Math.sin(A-.41),Math.cos(A-.41)))
 strength=1-.61*ease(delta/.97)-.30*ease(turn/1.69)-.09*ease(turn/2.9)
 reveal=ease(delta/.115);if(rail)strength*=1-smooth(rail.p)
 }
 }
 cam.updateProjectionMatrix();cam.updateMatrixWorld()
 if(inside)verticals(T,cam,f,0)
 const proj=p=>{let o=p.clone().project(cam);return [(o.x+1)*W/2,(1-o.y)*H/2]}
 if(area){
  mapUI.position(cam,W,H,proj)
  txt($('#little button'),zoom<.72?'Recenter':'Waterfront')
 }
 markers.forEach(({b,path},j)=>{
 let x,y
 if(plan)[x,y]=proj(view.stops[j].point)
 else{
 let pts=(area?site.roof:site.spots[j]).map(a=>proj(V(...a)))
 path.setAttribute('d','M'+pts.join('L')+'Z')
 x=(pts[0][0]+pts[2][0])/2;y=(pts[0][1]+pts[2][1])/2
 }
 if(ext&&!area){
  const side=j===1||j===4
  const visible=side?Math.sin(t+2.22)*distCam(cam)>16.4:-Math.cos(t+2.22)*distCam(cam)>16.3
  b.hidden=!visible
  path.style.display=visible?'':'none'
 }
 b.classList.toggle('flip',x>W*.56);b.style.left=x+'px';b.style.top=y+'px'
 })
 film.dynamic=!!(film.moving||queued||drift||zoomAnim||pointers.size||stepping)
 film.glow=studio?images['glow'+idx]:null
 if(inside)view.reflect(renderer,S,cam)
 display.paint(cam,ref,img,key,area?4:rail?1:mode,strength,reveal,view,blend,film)
}



