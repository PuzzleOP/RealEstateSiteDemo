// Long Island City • offline street, open-space and waterfront surfaces.
// Geographic data © OpenStreetMap contributors, ODbL 1.0, openstreetmap.org/copyright.
// Additional tree locations from NYC Parks' 2015 Street Tree Census (uvpi-gqnh).
// Coordinates are in the site frame, before tower centering and camera rotation.
export {treeSites, streets} from './ground-data.js'
import {layers,edges,elevated} from './ground-mesh.js'

const decode=(src,Type=Int16Array)=>{
 const str=atob(src), bytes=new Uint8Array(str.length)
 for(let i=0;i<bytes.length;i++)bytes[i]=str.charCodeAt(i)
 return new Type(bytes.buffer)
}
export function addGround(T,group){
 const ground=new T.Group()
 ground.name='Long Island City • East River & Anable Basin'
 group.add(ground)
 let seed=7772411
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const mats={}
 function surface(name,color,style,bias=0){
  const m=new T.MeshStandardMaterial({color,roughness:style==='water'?.41:.9,
   polygonOffset:bias!==0,polygonOffsetFactor:0,polygonOffsetUnits:bias,
   side:T.DoubleSide})
  m.name=name
  if(style){
   const sea=style==='water',tiled=style==='tile',n=sea?512:256
   const cv=document.createElement('canvas')
   cv.width=cv.height=n
   const ctx=cv.getContext('2d')
   ctx.fillStyle='#f0f0f0'
   ctx.fillRect(0,0,n,n)
   if(sea){
    // Banded ripples catch light across the channel without a render loop.
    for(let i=0;i<10500;i++){
     const x=n*rand(),y=n*rand(),length=rand()*rand()*47+2
     ctx.strokeStyle=rand()<.53?'rgba(17,30,42,.105)':'rgba(255,255,255,.54)'
     ctx.lineWidth=.6+rand()*1.3
     ctx.beginPath();ctx.moveTo(x,y)
     ctx.quadraticCurveTo(x+.55*length,y+rand()*4-2,x+length,y+rand()*2-1)
     ctx.stroke()
    }
   }else if(tiled){
    for(let x=0;x<4;x++)for(let y=0;y<4;y++){
     const v=222+Math.floor(rand()*31)
     ctx.fillStyle='rgb('+v+','+v+','+v+')'
     ctx.fillRect(x*64,y*64,64,64)
     ctx.strokeStyle='#bdbdbd';ctx.lineWidth=.86
     ctx.strokeRect(x*64,y*64,64,64)
    }
   }else {
    const image=ctx.getImageData(0,0,n,n)
    const amp=style==='grass'?55:style==='stone'?36:25
    for(let i=0;i<image.data.length;i+=4){
     const x=i/4%n,z=i/(4*n)
     const v=233+amp*(rand()-.5)+1.8*Math.sin(x*.098)*Math.sin(z*.147)
     image.data[i]=image.data[i+1]=image.data[i+2]=v
    }
    ctx.putImageData(image,0,0)
   }
   const map=new T.CanvasTexture(cv)
   map.wrapS=map.wrapT=T.RepeatWrapping
   map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
   m.map=map
   if(sea){
    m.bumpMap=map;m.bumpScale=.16
    m.emissive.set('#234a5d');m.emissiveIntensity=.48
   }
  }
  mats[name]=m
  return m
 }
 const spec={
  substrate:['#9e9688',-.135,null,1,2],
  land:['#b9b2a4',-.025,'stone',18],
  sea:['#40788c',-1.9,'water',83],
  yards:['#8e867d',-.012,'stone',16],
  green:['#879660',-.012,'grass',8],
  sport:['#8d9170',-.011,'stone',7],
  paths:['#d4cfc2',0,'tile',6.1],
  stone:['#b9a68e',.12,'tile',8,-2],
  cycle:['#628977',0,'rough',8],
  roads:['#65656a',-.10,'rough',8],
  curb:['#e2ddd0',.004,null,1,-2],
  paint:['#eae7dd',-.085,null,1,-4],
  yellow:['#e8b859',-.085,null,1,-4],
  bike:['#547969',-.094,null,1,-2],
  rail:['#77716c',-.012,'stone',4],
  metal:['#352d2a',.041,null,1,-3]
 }
 function mesh(name,positions,indices,m,uv){
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  if(uv)geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(new T.BufferAttribute(indices,1))
  geo.computeVertexNormals()
  const obj=new T.Mesh(geo,m)
  obj.name=name;obj.receiveShadow=true
  ground.add(obj)
 }
 for(const [name,[src,triangles]] of Object.entries(layers)){
  const [color,h,style,scale,bias]=spec[name]
  const xy=decode(src),pos=new Float32Array(xy.length*1.5)
  const uv=style?new Float32Array(xy.length):null
  for(let i=0,j=0;i<xy.length;i+=2,j+=3){
   pos[j]=xy[i]*.05;pos[j+1]=h;pos[j+2]=xy[i+1]*.05
   if(uv){uv[i]=pos[j]/scale;uv[i+1]=pos[j+2]/scale}
  }
  mesh(name,pos,decode(triangles,Uint16Array),surface(name,color,style,bias),uv)
 }
 for(const [h,bottom,src] of edges){
  const points=decode(src),v=[],idx=[]
  for(let i=0;i<points.length;i+=4){
   const a=points[i]*.05,b=points[i+1]*.05,c=points[i+2]*.05,d=points[i+3]*.05,k=v.length/3
   v.push(a,h,b,c,h,d,c,bottom,d,a,bottom,b)
   idx.push(k,k+1,k+2,k,k+2,k+3)
  }
  mesh('Quays & kerbs',v,new Uint32Array(idx),surface('edge'+h,bottom<-.5?'#58534a':'#9a9187'))
 }
 const beams={}
 const steel=surface('viaduct','#716e6b'),girder=surface('girder','#4a5057')
 function beam(a,b,y,w,h,m,offset=0){
  const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz)
  if(length<.02)return
  const mat=new T.Matrix4().makeRotationY(-Math.atan2(dz,dx))
  mat.scale(new T.Vector3(length+.018,h,w))
  mat.setPosition((a[0]+b[0])*.5-dz/length*offset,y,(a[1]+b[1])*.5+dx/length*offset)
  ;(beams[m.name]??=[]).push(mat)
 }
 // Heights of decks and viaducts are illustrative; alignment follows OSM.
 for(const [height,w,rail,pts] of elevated){
  let next=8
  for(let i=1;i<pts.length;i++){
   const a=pts[i-1],b=pts[i],length=Math.hypot(b[0]-a[0],b[1]-a[1])
   if(length<.1)continue
   beam(a,b,height-.56,w,1.1,rail?girder:steel)
   if(!rail)beam(a,b,height,w-.4,.08,girder)
   for(const side of [-1,1])beam(a,b,height+.22,.23,.61,rail?steel:mats.curb,side*(w-.3)/2)
   if(rail)for(const side of [-1,1])beam(a,b,height+.06,.14,.18,mats.metal,side*.71)
   if(height>20)continue
   for(;next<length;next+=29){
    const x=a[0]+next/length*(b[0]-a[0]),z=a[1]+next/length*(b[1]-a[1])
    beam([x-.56,z],[x+.56,z],height/2-.45,1.1,height,steel)
   }
   next-=length
  }
 }
 const unit=new T.BoxGeometry()
 for(const [name,matrices] of Object.entries(beams)){
  const obj=new T.InstancedMesh(unit,mats[name],matrices.length)
  matrices.forEach((v,j)=>obj.setMatrixAt(j,v))
  obj.castShadow=obj.receiveShadow=true;obj.name='Rail and road • '+name
  ground.add(obj)
 }
 return ground
}

