import {model} from './all.js'

// The original builders only need document.createElement to obtain 2D canvases.
self.document={createElement(name){
 if(name!=='canvas')throw Error('Unexpected room resource')
 return new OffscreenCanvas(1,1)
}}
const sourceIds=new WeakMap(),geoIds=new WeakMap()
let nextSource=0,nextGeo=0
function pack(k){
 const room=model(k===5?0:k,k===5)
 const transfer=[],sources=[],textures=[],materials=[],geos=[]
 const maps=new Map(),mats=new Map()
 function tex(t){
   if(!t)return null
   if(maps.has(t))return maps.get(t)
   const cv=t.image
   if(!sourceIds.has(cv)){
     // RGBA bytes keep source orientation and unpremultiplied alpha identical
     // to CanvasTexture even on browsers that ignore ImageBitmap.flipY.
     const data=cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data
     sources.push({id:nextSource,w:cv.width,h:cv.height,data:new Uint8Array(data.buffer)})
     sourceIds.set(cv,nextSource++);transfer.push(data.buffer)
   }
   const id=textures.length
   textures.push({src:sourceIds.get(cv),repeat:t.repeat.toArray(),props:{
     flipY:t.flipY,wrapS:t.wrapS,wrapT:t.wrapT,magFilter:t.magFilter,minFilter:t.minFilter,
     generateMipmaps:t.generateMipmaps,anisotropy:t.anisotropy,colorSpace:t.colorSpace
   }})
   maps.set(t,id);return id
 }
 function mat(m){
   if(mats.has(m))return mats.get(m)
   const id=materials.length,props={}
   for(const p of ['name','transparent','opacity','depthTest','depthWrite','side','alphaTest','blending','toneMapped','metalness','roughness','emissiveIntensity','bumpScale','polygonOffset','polygonOffsetFactor','polygonOffsetUnits']){
     if(p in m)props[p]=m[p]
   }
   materials.push({standard:!!m.isMeshStandardMaterial,props,color:m.color.toArray(),emissive:m.emissive?.toArray(),map:tex(m.map),bump:tex(m.bumpMap)})
   mats.set(m,id);return id
 }
 function geo(g){
   if(geoIds.has(g))return geoIds.get(g)
   const id=nextGeo++,attrs={}
   geoIds.set(g,id)
   g.computeBoundingSphere()
   for(const [name,a] of Object.entries(g.attributes)){
     attrs[name]=[a.array,a.itemSize,a.normalized]
     transfer.push(a.array.buffer)
   }
   if(g.index)transfer.push(g.index.array.buffer)
   geos.push({id,attrs,index:g.index?.array,center:g.boundingSphere.center.toArray(),radius:g.boundingSphere.radius})
   return id
 }
 function node(o){
   const n={p:o.position.toArray(),q:o.quaternion.toArray(),s:o.scale.toArray(),v:o.visible,name:o.name,ud:o.userData,c:o.children.map(node)}
   if(o.isMesh)Object.assign(n,{geo:geo(o.geometry),mat:mat(o.material),cast:o.castShadow,recv:o.receiveShadow})
   return n
 }
 const root=node(room.group),light=room.irradiance.transferToImageBitmap()
 const stops=room.stops.map(s=>({...s,eye:s.eye.toArray(),point:s.point.toArray(),target:s.target.toArray()}))
 transfer.push(light)
 self.postMessage({k,root,sources,textures,materials,geos,light,stops,W:room.W,D:room.D},[...new Set(transfer)])
}
self.onmessage=e=>{
 try{pack(e.data)}catch(err){self.postMessage({error:String(err)})}
}
