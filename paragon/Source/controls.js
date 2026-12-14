const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
function timed(ms,fn){
 const start=performance.now()
 ensureMotion()
 return now=>fn(reduced?1:clamp((now-start)/ms))
}
function home(toLive=live){
 if(mode===3&&view.walker.offset.lengthSq()>.0025)return go(3,idx,point,false,twin,true)
 ensureMotion()
 settleNow(false);zoomAnim=null
 if(mode!==3)live=toLive
 let a=mode===1||mode===3?Math.atan2(Math.sin(t),Math.cos(t)):t,b=f,x=panX,y=panZ,z=zoom
 if(!(a||b||x||y||z!==1)||reduced){drift=null;reset();return}
 drift=timed(540+Math.min(420,Math.abs(a)*240),k=>{
 let u=1-ease(k);t=a*u;f=b*u;panX=x*u;panZ=y*u;zoom=lerp(1,z,u);dirty=true
 if(k===1){drift=null;reset()}
 })
}
function manipulate(){
 ensureMotion()
 drift=null
 moved=true
}
// Camera state and room preparation. Model and Plan use one orthographic camera.
let rail=null,zoomAnim=null,zoomGoal=1,prepared=null,workerOK=true,waiting=null,queuedNav=null
const film={focus:0,scale:1,shift:0,soft:0,moving:false}
const captionLayers=['#intro','#guide','#action','#caption','#roomnav','header .row','#tools']
const moveUI=captionLayers.map(s=>$(s)),markersUI=[$('#pins'),$('#target')]
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)}
const geometric=(a,b,x)=>a*Math.pow(b/a,x)
const wrapAngle=x=>Math.atan2(Math.sin(x),Math.cos(x))
const cleanFilm=()=>{rail=null;spin=push=approach=blend=film.shift=film.soft=0;film.scale=1;film.focus=0}
function warmRooms(){
 prepared=prepareRooms((k,r)=>{
   if(k<0){workerOK=false;if(waiting)resume(waiting);return}
   if(!cache[k]){r.group.visible=false;S.add(r.group);cache[k]=r;prepareInterior(r)}
   if(k===idx&&!anim&&!waiting&&mode===0)setTimeout(()=>{if(!anim&&!waiting&&mode===0)display.prime(r,site.group)},85)
   if(waiting?.k===k)resume(waiting)
 })
}
function resume(job){
 if(waiting!==job)return
 waiting=null;clearTimeout(job.timer);body.classList.remove('preparing')
 startFlight(...job.args)
}
function warmChoice(j){
 const k=!j&&twin?5:j
 if(!cache[k])prepared?.(k)
 if(images['c'+k].complete)display.preload(images['c'+k])
}
function go(dest,j=idx,n=0,siteMode=false,newBed=twin,force=false){
 if(document.querySelector('dialog[open]'))return
 const args=[dest,j,n,siteMode,newBed,force]
 if(anim){queuedNav=args;return}
 if(waiting){clearTimeout(waiting.timer);waiting=null;body.classList.remove('preparing')}
 if(!force&&mode===dest&&idx===j&&point===n&&siteMode===area&&twin===newBed){home();return}
 const k=newBed&&!j?5:j
 if(dest&&workerOK&&!cache[k]&&prepared){
   const job=waiting={k,args};body.classList.add('preparing')
   prepared(k);job.timer=setTimeout(()=>resume(job),2200)
   return
 }
 startFlight(...args)
}
function startFlight(dest,j,n,siteMode,newBed){
 stopWalking()
 settleNow(false);drift=zoomAnim=null
 const from=mode,srcRoom=idx,srcPoint=point,bedSwap=newBed!==twin
 const studio=k=>k===1||k===2
 const same=srcRoom===j&&!bedSwap
 const tilt=same&&studio(from)&&studio(dest)&&from!==dest
 const enter=same&&studio(from)&&dest===3,leave=same&&from===3&&studio(dest)
 const across=from===3&&dest===3&&same
 const inbound=!area&&from===0&&dest!==0
 const outbound=!siteMode&&from!==0&&dest===0
 const aerial=area||siteMode
 const travel=inbound||outbound
 const d=across?(n>srcPoint?1:-1):j>srcRoom?1:-1
 const a=wrapAngle(t),b=f,x=panX,y=panZ,z=zoom
 const savedMove=moved,focused=from===0?j:idx
 const duration=tilt?880:travel?1440:enter||leave?1140:across?740:aerial?1010:bedSwap?560:800
 const seam=tilt?.5:inbound?.435:enter?.405:outbound||leave?.235:bedSwap?.195:.27
 let swapped=false
 if(dest!==0){
   const k=!j&&newBed?5:j
   if(!cache[k]){const r=model(j,newBed);r.group.visible=false;S.add(r.group);cache[k]=r}
   if(enter)point=n
   if(dest!==3)display.preload(images['c'+k])
 }else display.preload(images[siteMode?'site':'front'])
 if(inbound)idx=focused
 body.classList.add('busy')
 function commit(){
   if(mode===3)view.walker.setOpen(false)
   mode=dest;area=siteMode;idx=j;point=n;twin=newBed
   if(mode!==0)useRoom()
   if(mode===3){
     view.full(true)
     view.walker??=createWalker(T,view)
     view.walker.setOpen(true);view.walker.reset(view.stops[n])
   }
   reset();cleanFilm()
   if(bedSwap){t=a;f=b;panX=x;panZ=y;zoom=z;moved=savedMove}
   ui();swapped=true
 }
 function finishMove(){
   cleanFilm();anim=null;film.moving=false;dirty=true
   body.classList.remove('busy')
   for(let el of [...moveUI,...markersUI]){el.style.removeProperty('opacity');el.style.removeProperty('translate')}
   let next=queuedNav;queuedNav=null
   if(next)setTimeout(()=>go(...next),0)
 }
 if(reduced){commit();finishMove();return}
 const timeline=timed(duration,k=>{
   let lead=1-smooth(k/Math.min(seam,.185)),tail=smooth((k-.676)/.324)
   let alpha=lead+tail
   for(let el of moveUI)el.style.opacity=alpha
   $('#intro').style.translate='0 '+((k<seam?-1:1)*(1-alpha)*8)+'px'
   for(let el of markersUI)el.style.opacity=1-smooth(k/.122)+smooth((k-.825)/.175)
   if(tilt){
     if(k>=seam&&!swapped)commit()
     let u=ease(k),p=from===2?1-u:u
     rail={p,yaw:lerp(from===2?0:.41+a,dest===2?0:.41,u),
       tilt:lerp(from===2?PI/2-.0001:clamp(1.078+b,.28,1.555),dest===2?PI/2-.0001:1.078,u)}
     zoom=geometric(z,1,u);panX=x*(1-u);panZ=y*(1-u)
   }else{
     if(!swapped){
       let p=Math.min(1,k/seam),u=p*p*(1.67-.67*p)
       if(inbound){approach=u;t=a*(1-smooth(p));f=b*(1-smooth(p));zoom=geometric(z,1,smooth(p))}
       else if(enter){push=u;panX=x*(1-u);panZ=y*(1-u);zoom=geometric(z,Math.max(z,1),u)}
       else if(!bedSwap){
         let goBack=leave||outbound
         zoom=z*Math.exp((goBack?-.105:.053)*u)
         if(from===1)spin=(goBack?.074:-.052*d)*u
         if(across)t=a+d*.021*u
       }
       if(k>=.999){commit()}
       else if(k>=seam){
         // The camera is still travelling when the lens moves into the next scene.
         draw();display.freeze();commit()
       }
     }
     if(swapped){
       const p=clamp((k-seam)/(1-seam)),rest=(1-p)**3,driftIn=(1-p)**2
       const mixTime=bedSwap?.94:travel?.54:enter||leave?.62:.79
       const q=clamp(p/mixTime)
       blend=1-smooth(q)
       film.scale=Math.exp((inbound?1.14:enter?.74:across?.075:bedSwap||outbound||leave?0:.11)*q)
       film.soft=(bedSwap?0:travel?4:enter||leave?3:1.3)*Math.sin(q*PI)
       film.focus=(inbound||enter)?1:outbound||leave?-1:0
       film.shift=(across?.034:0)*d*q
       if(inbound){
         if(dest===1)spin=-.245*driftIn
         zoom=Math.exp((dest===3?-.095:.173)*rest)
       }else if(outbound){approach=driftIn}
       else if(enter){zoom=Math.exp(-.103*driftIn)}
       else if(leave){point=srcPoint;push=driftIn;if(p===1)point=n}
       else if(across){t=-d*.043*driftIn;zoom=1+.036*driftIn}
       else if(!bedSwap){
         if(dest===1)spin=.08*d*driftIn
         zoom=1+(aerial?.145:.063)*driftIn
       }
     }
   }
   dirty=true
   if(k===1)finishMove()
 })
 film.moving=true;anim=timeline;timeline(performance.now())
}


function step(dir){
 if(area)return go(0)
 if(mode===0){if(dir>0)go(1);else $('#picker').showModal()}
 else if(mode===1||mode===2)go(dir>0?3:0)
 else if(point+dir<0)go(2)
 else if(point+dir>=view.stops.length)go(1,(idx+1)%rooms.length)
 else go(3,idx,point+dir)
}
nav.forEach((id,k)=>$('#'+id).onclick=()=>go(k))
$('#action').onclick=()=>step(1);$('#prev').onclick=()=>step(-1);$('#next').onclick=()=>step(1)
$('#choose').onclick=()=>$('#picker').showModal()
$('#info').onclick=()=>$('#about').showModal()
$('#location').onclick=()=>go(0,idx,0,!area)
$('#switch').onclick=()=>{if(!anim){
 if(mode===3)body.classList.add('immersive')
 else home(!live&&!moved)
}}
$('#exitClean').onclick=()=>body.classList.remove('immersive')
$('#full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()
if(!document.fullscreenEnabled)$('#full').hidden=true
$('#reset').onclick=()=>{if(!anim)home()}
function magnify(delta,immediate=false){
 if(anim)return
 manipulate()
 const start=zoom
 zoomGoal=clamp((zoomAnim&&!immediate?zoomGoal:zoom)*delta,area?.347:.7,mode===0&&!area?1.87:mode===3?1.87:area?5.4:3.1)
 if(immediate||reduced){zoom=zoomGoal;zoomAnim=null;dirty=true;return}
 zoomAnim=timed(210,k=>{zoom=geometric(start,zoomGoal,1-(1-k)**3);dirty=true;if(k>=1)zoomAnim=null})
}
$('#plus').onclick=()=>magnify(1.16);$('#minus').onclick=()=>magnify(1/1.16)
let wheelTime=-2000,lastWheel=-2000
window.addEventListener('wheel',e=>{
 if(document.querySelector('dialog[open]'))return
 e.preventDefault();let now=performance.now(),quiet=now-lastWheel;lastWheel=now;if(anim||waiting)return
 if(area||mode===2||mode===3||e.ctrlKey||e.shiftKey)return magnify(Math.exp(-e.deltaY*.0027))
 if(Math.abs(e.deltaY)>5&&quiet>146&&now-wheelTime>530){wheelTime=performance.now();step(Math.sign(e.deltaY))}
},{passive:false})
window.addEventListener('keydown',e=>{
 if(album.open){if(e.key==='ArrowRight')nextPhoto(1);if(e.key==='ArrowLeft')nextPhoto(-1);return}
 if(document.querySelector('dialog[open]'))return
 if(anim&&e.key!=='Escape'&&!/^[1-5]$/.test(e.key))return
 if(walkKey(e))return
 if(e.key==='Escape'&&body.classList.contains('immersive')){body.classList.remove('immersive');return}
 if(mode===3&&e.code==='KeyH'&&!e.repeat&&!e.ctrlKey&&!e.metaKey){body.classList.toggle('immersive');return}
 if(e.key==='Escape')go(0)
 if(['ArrowLeft','ArrowUp'].includes(e.key))step(-1)
 if(['ArrowRight','ArrowDown'].includes(e.key))step(1)
 if(e.key==='+'||e.key==='=')magnify(1.16)
 if(e.key==='-')magnify(1/1.16)
 if(e.key>='1'&&e.key<='5'&&e.key.length===1)go(1,Number(e.key)-1)
})
let queued=0,turnX=0,turnY=0,lastTurn=0
function turn(dx,dy){
 t-=dx*.005;f+=dy*.004
 if(mode===0){t=wrapAngle(t);f=clamp(f,-.024,1.2)}
 else f=clamp(f,mode===3?-1.46:-.8,mode===3?1.37:.47)
 dirty=true
}
function settleNow(flush=true){
 if(flush&&queued)turn(turnX,turnY)
 turnX=turnY=lastTurn=queued=0
}
function follow(stamp){
 if(!queued)return
 let k=reduced?1:1-Math.exp(-(lastTurn?Math.min(96,stamp-lastTurn):16)/45)
 lastTurn=stamp
 if(Math.abs(turnX)+Math.abs(turnY)<.12||k===1)return settleNow()
 turn(turnX*k,turnY*k);turnX*=1-k;turnY*=1-k
}
const pointers=new Map()
let distance=0
canvas.onpointerdown=e=>{if(anim)return;canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY])}
canvas.onpointermove=e=>{
 if(anim||!pointers.has(e.pointerId))return
 const [x,y]=pointers.get(e.pointerId),dx=e.clientX-x,dy=e.clientY-y
 if(!dx&&!dy)return
 pointers.set(e.pointerId,[e.clientX,e.clientY]);manipulate()
 if(pointers.size===2){
 let [a,b]=pointers.values(),d=Math.hypot(a[0]-b[0],a[1]-b[1]);if(distance&&d>8)magnify(d/distance,true);distance=d
 }else if(area||mode===2){
 let scale=(ortho.top-ortho.bottom)/H,bound=area?580:12
 panX=clamp(panX-dx*scale,-bound,bound);panZ=clamp(panZ-dy*scale,-bound,bound)
 }else{
 turnX+=dx;turnY+=dy;queued=1;ensureMotion()
 }
 dirty=true
}
canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>{pointers.delete(e.pointerId);distance=0;dirty=true;ensureMotion()}
// The joystick and keys feed the same collision-aware eye in world space.
const pad=$('#walkpad'),stick=$('#walkpad i'),held=new Map()
let stepping=false,lastWalk=0,padID=null,side=0,ahead=0,pulse=null
const directions={KeyW:[0,1],KeyS:[0,-1],KeyD:[1,0],KeyA:[-1,0]}
function nearestRoom(){
 let best=Infinity,k=point
 const pos=view.walker.eye
 for(const [j,s] of view.stops.entries()){
   const d=pos.distanceToSquared(s.eye)*.48+pos.distanceToSquared(s.point)*.52
   if(d<best){best=d;k=j}
 }
 return k
}
function beginWalk(){
 if(!stepping)lastWalk=performance.now()-16
 stepping=true;manipulate()
}
function walkKey(e){
 if(mode!==3||e.metaKey||e.ctrlKey||e.altKey||!directions[e.code])return false
 e.preventDefault()
 if(!held.has(e.code)){held.set(e.code,performance.now());beginWalk()}
 return true
}
function tap(x,z,elapsed){
 if(elapsed<125&&Math.hypot(x,z)>.05)pulse={x,z,until:performance.now()+135-elapsed}
}
window.addEventListener('keyup',e=>{
 if(!held.has(e.code))return
 tap(...directions[e.code],performance.now()-held.get(e.code));held.delete(e.code)
})
function centerPad(){
 padID=null;side=ahead=0;stick.style.transform=''
}
function stopWalking(){
 held.clear();centerPad();pulse=null
 if(stepping)dirty=true
 stepping=false
}
window.addEventListener('blur',stopWalking)
document.addEventListener('visibilitychange',stopWalking)
let padStart=0
function steer(e){
 const b=pad.getBoundingClientRect(),x=e.clientX-b.left-b.width/2,z=b.top+b.height/2-e.clientY
 const r=Math.max(b.width*.32,Math.hypot(x,z))
 side=x/r;ahead=z/r
 stick.style.transform='translate('+side*22+'px,'+(-ahead*22)+'px)'
}
pad.onpointerdown=e=>{
 if(anim||padID!==null)return
 e.preventDefault();padID=e.pointerId;padStart=performance.now()
 pad.setPointerCapture(padID);steer(e);beginWalk()
}
pad.onpointermove=e=>{if(e.pointerId===padID)steer(e)}
pad.onpointerup=e=>{
 if(e.pointerId!==padID)return
 tap(side,ahead,performance.now()-padStart);centerPad()
}
pad.onpointercancel=pad.onlostpointercapture=e=>{if(e.pointerId===padID)centerPad()}
function advanceWalk(now){
 if(!stepping)return
 if(anim||mode!==3||document.querySelector('dialog[open]'))return stopWalking()
 let x=side,z=ahead
 if(pulse&&now>=pulse.until)pulse=null
 if(pulse){x+=pulse.x;z+=pulse.z}
 for(const key of held.keys()){const [dx,dz]=directions[key];x+=dx;z+=dz}
 const q=view.stops[point],yaw=Math.atan2(q.target.x-q.eye.x,q.target.z-q.eye.z)-t
 const changed=view.walker.move(x,z,yaw,(now-lastWalk)/1000)
 lastWalk=now
 if(changed)dirty=true
 else if(!held.size&&padID===null&&!pulse){stepping=false;dirty=true}
}
// Keep one clock for the camera and overlay. A short-lived timer advances
// only an active transition when a webview delays the next animation frame.
let timer=0,lastPaint=-1,lastRequest=-1000
function advance(now){
 if(now-lastPaint<4)return
 lastPaint=now
 follow(now);if(anim)anim(now);if(drift)drift(now);if(zoomAnim)zoomAnim(now)
 advanceWalk(now)
 if(dirty)draw()
}
function ensureMotion(){
 if(timer)return
 timer=setInterval(()=>{
   if(!(anim||drift||stepping||zoomAnim||queued||dirty)){clearInterval(timer);timer=0;return}
   const now=performance.now()
   if(now-lastRequest>24&&now-lastPaint>12)advance(now)
 },16)
}
function tick(){lastRequest=performance.now();advance(lastRequest);requestAnimationFrame(tick)}
function mapTour(){
 if(anim||!area)return
 if(zoom<.72)return home()
 const x=panX,y=panZ,z=zoom;zoomAnim=null
 drift=timed(940,k=>{
  let u=ease(k)
  panX=lerp(x,-181,u);panZ=lerp(y,-43,u)
  zoom=geometric(z,W<H?.354:.485,u);dirty=true
  if(k===1)drift=null
 })
}
ui();tick()
for(let img of Object.values(images))img.addEventListener('load',()=>{if(img===active)dirty=true})
const loaded=()=>{$('#loading').style.opacity=0;setTimeout(()=>$('#loading')?.remove(),560)}
Promise.allSettled([images.front.decode(),images.dusk.decode(),images.roomsheet.decode()]).then(()=>{warmRooms();renderer.shadowMap.needsUpdate=true;dirty=true;requestAnimationFrame(loaded)})


