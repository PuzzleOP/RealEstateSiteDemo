import * as T from 'three'
import {applyRoomLight} from './roomlight.js'
import workerSource from './worker-source.js'

function unpack(msg,sources,geos){
 const {W,D,light,stops}=msg
 for(const {id,w,h,data} of msg.sources)sources[id]=new T.DataTexture(data,w,h)
 const textures=msg.textures.map(({src,props,repeat})=>{
   const t=sources[src].clone()
   Object.assign(t,props);t.repeat.fromArray(repeat);t.needsUpdate=true;return t
 })
 const materials=msg.materials.map(({standard,props,color,emissive,map,bump})=>{
   const m=standard?new T.MeshStandardMaterial(props):new T.MeshBasicMaterial(props)
   m.color.fromArray(color)
   if(emissive)m.emissive.fromArray(emissive)
   if(map!==null)m.map=textures[map]
   if(bump!==null)m.bumpMap=textures[bump]
   return m
 })
 const vector=a=>new T.Vector3().fromArray(a)
 for(const {id,attrs,index,center,radius} of msg.geos){
   const geo=geos[id]=new T.BufferGeometry()
   for(const [name,args] of Object.entries(attrs))geo.setAttribute(name,new T.BufferAttribute(...args))
   if(index)geo.setIndex(new T.BufferAttribute(index,1))
   geo.boundingSphere=new T.Sphere(vector(center),radius)
 }
 function node(n){
   const o=n.geo===undefined?new T.Group():new T.Mesh(geos[n.geo],materials[n.mat])
   o.name=n.name;o.userData=n.ud;o.visible=n.v
   o.position.fromArray(n.p);o.quaternion.fromArray(n.q);o.scale.fromArray(n.s)
   o.castShadow=!!n.cast;o.receiveShadow=!!n.recv
   for(const child of n.c)o.add(node(child))
   return o
 }
 const group=node(msg.root),base=group.children[0],[high,rim]=base.children
 const drapes=base.children.filter(c=>c.userData.drape)
 function full(on){high.visible=on;rim.visible=!on;for(const g of drapes)g.scale.y=on?1:.336}
 for(const s of stops){s.eye=vector(s.eye);s.point=vector(s.point);s.target=vector(s.target)}
 applyRoomLight(T,W,D,group,light)
 return {group,W,D,stops,full,irradiance:light}
}

export function prepareRooms(accept){
 const todo=[1,0,2,3,4],sources=[],geos=[]
 let worker,url,closed=false,watch
 function close(){
   closed=true;clearTimeout(watch);worker?.terminate()
   if(url)URL.revokeObjectURL(url)
   sources.length=geos.length=0
 }
 function fail(){
   if(closed)return
   close();queueMicrotask(()=>accept(-1,null))
 }
 function pump(){
   if(!todo.length)return close()
   watch=setTimeout(fail,15000)
   worker.postMessage(todo.shift())
 }
 function prioritize(k){
   const i=todo.indexOf(k)
   if(i>0)todo.unshift(todo.splice(i,1)[0])
 }
 try{
   if(typeof Worker==='undefined'||typeof OffscreenCanvas==='undefined'){fail();return prioritize}
   url=URL.createObjectURL(new Blob([workerSource],{type:'text/javascript'}))
   worker=new Worker(url)
   worker.onerror=ev=>{ev.preventDefault();fail()}
   worker.onmessageerror=fail
   worker.onmessage=({data})=>{
     if(closed)return
     clearTimeout(watch)
     if(data.error)return fail()
     let ready
     try{ready=unpack(data,sources,geos)}catch{fail();return}
     accept(data.k,ready)
     pump()
   }
   pump()
 }catch{fail()}
 return prioritize
}

