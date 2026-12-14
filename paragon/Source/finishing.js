import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js'
import {frameCorners} from 'three/examples/jsm/utils/CameraUtils.js'
import {makeFinishes} from './materials.js'

// Install finishes after either a local build or the worker hand-off. One set
// of generated finishes and one light probe serve all five units.
let library
function surfaces(T,img,renderer){
 const room=new RoomEnvironment(),pm=new T.PMREMGenerator(renderer)
 const probe=pm.fromScene(room,.035,.1,60,{size:128}).texture
 room.dispose();pm.dispose()
 return {probe,...makeFinishes(T,renderer)}
}
export function dress(T,view,img,renderer){
 if(view.reflect)return
 const lib=library??=surfaces(T,img,renderer)
 const used=new Set(),mirrors=[],lights=[],windows=[]
 view.group.updateMatrixWorld(true)
 view.group.traverse(o=>{
   if(o.name==='recessed-source')lights.push(o.getWorldPosition(new T.Vector3()))
   if(o.name==='window-pane')windows.push(o.getWorldPosition(new T.Vector3()))
   const m=o.material
   if(!m?.isMeshStandardMaterial)return
   if(m.name==='specular-mirror'&&o.parent.name==='Vanity and mirror')mirrors.push(o)
   if(used.has(m))return
   used.add(m)
   const assign=(tex,roughness,bump)=>{
     m.map=tex;m.roughness=roughness
     m.bumpMap=bump?tex:null;m.bumpScale=bump||0
   }
   if(m.name==='boards'){
     const map=lib.boards.clone()
     map.repeat.copy(m.map.repeat).multiply(new T.Vector2(1.76,1.16));map.needsUpdate=true
     assign(map,.41,.003);m.color.setRGB(.79,.85,.91)
   }else if(m.name==='walnut'){
     const dark=m.color.r<.47
     if(dark){assign(lib.walnut,.43,.0017);m.color.setRGB(1.11,1.08,1.03)}
     else{assign(lib.walnut,.49,.001);m.color.setRGB(1.58,1.93,2.56)}
   }else if(m.name==='stone'){
     assign(lib.stone,.27,.00055)
   }else if(m.name==='tile'){
     const map=lib.grout.clone();map.repeat.copy(m.map.repeat);map.needsUpdate=true
     assign(map,.36,.002)
   }else if(m.name==='slab'){
     assign(lib.slab,.43,.0012);m.color.setRGB(.92,.995,1.085)
   }else if(m.name==='limewash'){
     m.map=null;m.color.set(0xf1eee9)
   }else if(m.name==='canvas-river'||m.name==='canvas-clay'){
     assign(m.name==='canvas-river'?lib.river:lib.clay,.84,.0016)
   }
   if(m.roughness<=.61||m.metalness>.1){
     m.envMap=lib.probe
     m.envMapIntensity=m.metalness>.12?.72:m.transparent?.15:.26
   }
   m.needsUpdate=true
 })
 // A planar mirror seen from one point has a fixed off-axis frustum for
 // every yaw, pitch and zoom. Reuse the result until the eye changes.
 const high=view.group.children[0].children[0]
 const windowLight=new T.PointLight(0xc2dcff,0,5.6,1.55)
 high.add(windowLight)
 // A bounded set of luminaires keeps shader cost constant across all sizes.
 const spots=Array.from({length:3},()=>{
   const l=new T.SpotLight(0xffe1bf,0,4.45,1.06,.91,1.72)
   high.add(l,l.target)
   return l
 })
 function relight(){
   // Crossfade the influence of nearby luminaires as the eye walks past.
   const focus=eye
   const sort=(a,b)=>a.distanceToSquared(focus)-b.distanceToSquared(focus)
   lights.sort(sort);windows.sort(sort)
   if(windows.length){
     windowLight.position.copy(high.worldToLocal(windows[0].clone()))
     const d=windows[0].distanceTo(focus)
     const gap=windows[1]?windows[1].distanceTo(focus)-d:1
     windowLight.intensity=2.36*(1-T.MathUtils.smoothstep(d,3.6,5.2))*T.MathUtils.smoothstep(gap,0,.68)
   }
   spots.forEach((l,k)=>{
     const source=lights[k]
     if(!source){l.intensity=0;return}
     const d=source.distanceTo(focus),gap=lights[3]?lights[3].distanceTo(focus)-d:1
     l.position.copy(high.worldToLocal(source.clone()))
     l.position.y-=.071
     l.target.position.copy(l.position);l.target.position.y=.32
     l.intensity=3.23*(1-T.MathUtils.smoothstep(d,3.54,4.76))*T.MathUtils.smoothstep(gap,0,.56)
   })
 }
 let last=null,target=null
 const camera=new T.PerspectiveCamera(),eye=new T.Vector3()
 const material=new T.ShaderMaterial({
   uniforms:{image:{value:null},plane:{value:new T.Vector4()}},
   vertexShader:'varying vec2 coord;uniform vec4 plane;void main(){coord=(position.xy-plane.xy)/plane.zw;coord.x=1.-coord.x;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
   fragmentShader:`varying vec2 coord;uniform sampler2D image;
    void main(){
      vec2 b=min(coord,1.-coord);
      float edge=smoothstep(.0,.005,min(b.x,b.y));
      vec3 col=texture2D(image,coord).rgb*vec3(.875,.91,.93)+vec3(.016,.018,.019);
      gl_FragColor=vec4(mix(vec3(.35,.32,.28),col,edge),1.);
      #include <colorspace_fragment>
    }`
 })
 view.reflect=(r,scene,cam)=>{
   if(eye.equals(cam.position))return
   eye.copy(cam.position)
   relight()
   if(last){last.material=last.userData.finish;last=null}
   let dist=2.95,selected=null
   for(const o of mirrors){
     if(!o.geometry.boundingBox)o.geometry.computeBoundingBox()
     const box=o.geometry.boundingBox,local=o.worldToLocal(eye.clone())
     const delta=local.distanceTo(box.getCenter(new T.Vector3()))
     if(local.z>box.max.z+.15&&delta<dist){selected=o;dist=delta}
   }
   if(!selected)return
   const o=selected,{min,max}=o.geometry.boundingBox
   const at=(x,y)=>o.localToWorld(new T.Vector3(x,y,max.z))
   const pe=o.worldToLocal(eye.clone()),depth=pe.z-max.z
   pe.z=max.z-depth
   camera.position.copy(o.localToWorld(pe));camera.near=depth+.004;camera.far=7300
   frameCorners(camera,at(max.x,min.y),at(min.x,min.y),at(max.x,max.y))
   camera.updateMatrixWorld()
   target??=new T.WebGLRenderTarget(512,640,{colorSpace:T.SRGBColorSpace})
   const old=r.getRenderTarget()
   o.visible=false
   try{r.setRenderTarget(target);r.render(scene,camera)}
   finally{r.setRenderTarget(old);o.visible=true}
   material.uniforms.image.value=target.texture
   material.uniforms.plane.value.set(min.x,min.y,max.x-min.x,max.y-min.y)
   o.userData.finish=o.material;o.material=material;last=o
 }
}

// Shift the lens down for eye-level architectural photos. Blend back to
// ordinary perspective when looking up or down and at the finish reference.
export function verticals(T,cam,pitch,photoMix){
 const dir=cam.getWorldDirection(new T.Vector3())
 const shift=Math.asin(-dir.y)*(1-photoMix)*(1-T.MathUtils.smoothstep(Math.abs(pitch),0,.39))
 if(!shift)return
 cam.rotateX(shift)
 cam.projectionMatrix.elements[9]-=Math.tan(shift)*cam.projectionMatrix.elements[5]
 cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert()
 cam.updateMatrixWorld()
}
