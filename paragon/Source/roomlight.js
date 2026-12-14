// The first 512 rows hold the original plan. Below it, an 8 x 6 atlas of
// horizontal sections stores near / broad occlusion and fixture spill.
// Baking in model space keeps contact shadows stable when the camera moves.
const dims=(W,D)=>[Math.ceil(W*16),Math.ceil(D*16),48]
// Shared primitives are transferred to the main thread by the first room.
// Retain only their compact position and index streams for later bakes.
const primitives=new WeakMap()
function bake(T,W,D,group,ctx){
 const [nx,nz,ny]=dims(W,D),slice=nx*nz,N=slice*ny
 const grid=new Float32Array(N),tmp=new Float32Array(N),glow=new Float32Array(N),downlights=[],panes=[]
 const {min,max,abs,floor,ceil}=Math
 const size=[nx,nz,ny],stride=[1,nx,slice],scale=[nx/W,nz/D,16]
 // A dominant-axis scan of the actual triangles covers narrow spindles,
 // sloping cushions and curved bowls without shadows from bounding boxes.
 function tri(a,b,c){
   const dx=b[0]-a[0],dz=b[1]-a[1],dy=b[2]-a[2],ex=c[0]-a[0],ez=c[1]-a[1],ey=c[2]-a[2]
   const x=abs(dz*ey-dy*ez),z=abs(dy*ex-dx*ey),y=abs(dx*ez-dz*ex)
   const f=x>z&&x>y?0:z>y?1:2,r=(f+1)%3,s=(f+2)%3
   const lo=max(0,ceil(min(a[r],b[r],c[r]))),hi=min(size[r]-1,floor(max(a[r],b[r],c[r])))
   const top=max(0,ceil(min(a[s],b[s],c[s]))),end=min(size[s]-1,floor(max(a[s],b[s],c[s])))
   if(hi<lo||end<top)return
   const br=b[r]-a[r],cr=c[r]-a[r],bs=b[s]-a[s],cs=c[s]-a[s]
   const det=br*cs-bs*cr
   if(abs(det)<.0001)return
   for(let i=top;i<=end;i++)for(let j=lo;j<=hi;j++){
     const u=((j-a[r])*cs-(i-a[s])*cr)/det,v=((i-a[s])*br-(j-a[r])*bs)/det
     if(u<-.0001||v<-.0001||u+v>1.0001)continue
     const k=floor(a[f]+(b[f]-a[f])*u+(c[f]-a[f])*v+.5)
     if(k>=0&&k<size[f])grid[k*stride[f]+j*stride[r]+i*stride[s]]=1
   }
 }
 const v=new T.Vector3(),a=[0,0,0],b=[0,0,0],c=[0,0,0]
 const base=group.children[0],rim=base.children[1]
 const drapes=base.children.filter(o=>o.userData.drape)
 const crop=drapes.map(o=>o.scale.y)
 drapes.forEach(o=>o.scale.y=1)
 group.updateMatrixWorld(true)
 group.traverse(o=>{
   if(o.name==='window-pane'){
     o.getWorldPosition(v)
     panes.push([(v.x+W*.5)*scale[0],(v.z+D*.5)*scale[1],o.scale.x*.5,Math.abs(Math.sin(o.rotation.y))>.7])
   }
   if(!o.isMesh||o.material.transparent||o.parent===rim||o.parent.parent===rim)return
   const geo=o.geometry
   let p=geo.attributes.position,ix=geo.index?.array
   if(primitives.has(geo)){
     const kept=primitives.get(geo);p=kept.p;ix=kept.ix
   }else if(geo.type==='BoxGeometry'||geo.type==='CylinderGeometry'||geo.type==='SphereGeometry'){
     primitives.set(geo,{p:p.clone(),ix:ix?.slice()})
   }
   if(o.name==='recessed-source'){
     o.getWorldPosition(v)
     downlights.push([(v.x+W*.5)*scale[0]-.5,(v.z+D*.5)*scale[1]-.5,v.y*16-.5,
       o.userData.power??.44])
     return
   }
   const lit=o.material.isMeshBasicMaterial||o.material.emissive?.getHex()>0
   const read=(j,out)=>{
     v.fromBufferAttribute(p,ix?ix[j]:j).applyMatrix4(o.matrixWorld)
     const x=out[0]=(v.x+W*.5)*scale[0]-.5,z=out[1]=(v.z+D*.5)*scale[1]-.5,y=out[2]=v.y*16-.5
     if(x>=-.5&&x<nx-.5&&z>=-.5&&z<nz-.5&&y>.16&&y<ny-.5){
       const id=floor(x+.5)+floor(z+.5)*nx+floor(y+.5)*slice
       if(lit)glow[id]=1
       else grid[id]=1
     }
   }
   for(let j=0,n=ix?ix.length:p.count;j<n;j+=3){
     read(j,a);read(j+1,b);read(j+2,c)
     if(!lit&&max(a[2],b[2],c[2])>.16&&min(a[2],b[2],c[2])<45.5)tri(a,b,c)
   }
 })
 drapes.forEach((o,i)=>o.scale.y=crop[i])
 // Accumulate warm indirect light around each glowing fixture. A compact
 // kernel avoids bleeding across the whole apartment or through corridors.
 const pool=new Float32Array(N)
 for(const [x,z,y,power] of downlights){
   for(let h=max(0,floor(y)-33);h<ny;h++){
     const drop=max(0,y-h),radius=15+drop*.37
     for(let l=max(0,floor(z-radius));l<=min(nz-1,z+radius);l++)
       for(let k=max(0,floor(x-radius));k<=min(nx-1,x+radius);k++){
         const d=((k-x)**2+(l-z)**2)/(radius*radius)
         if(d<1)pool[k+l*nx+h*slice]+=power*(1-d)**2/((1+3*d)*(1+.006*drop*drop))
       }
   }
 }
 for(let j=0;j<N;j++)if(glow[j]){
   const y=floor(j/slice),z=floor((j%slice)/nx),x=j%nx,R=14
   for(let h=max(0,y-R);h<=min(ny-1,y+R);h++)
     for(let l=max(0,z-R);l<=min(nz-1,z+R);l++)
       for(let k=max(0,x-R);k<=min(nx-1,x+R);k++){
         const d=((k-x)**2+(l-z)**2+(h-y)**2)/(R*R)
         if(d>=1)continue
         const q=k+l*nx+h*slice
         pool[q]=max(pool[q],(1-d)**2/(1+10*d))
       }
 }
 // Slab-wise, separable running sums. Constant cost as penumbra widens.
 function blur(src,dst,axis,r){
   const step=stride[axis],span=size[axis]*step,gain=1/(2*r+1)
   for(let start=0;start<N;start+=span)for(let j=start;j<start+step;j++){
     let sum=0
     for(let i=0;i<r;i++)sum+=src[j+i*step]
     for(let i=j;i<j+span;i+=step){
       if(i+r*step<j+span)sum+=src[i+r*step]
       if(i-(r+1)*step>=j)sum-=src[i-(r+1)*step]
       dst[i]=sum*gain
     }
   }
 }
 function filter(r){
   blur(grid,tmp,0,r);blur(tmp,grid,1,r);blur(grid,tmp,2,r)
   blur(tmp,grid,0,r);blur(grid,tmp,1,r);blur(tmp,grid,2,r)
 }
 // Propagate a soft overhead field down through the triangle occupancy.
 // Each step widens the penumbra and restores some diffuse bounce.
 const extra=ctx.createImageData(nx*8,nz*6),rgba=extra.data
 const roof=min(ny-1,43),ambient=tmp
 ambient.fill(1)
 for(let y=roof-1;y>=0;--y)for(let z=0;z<nz;z++){
   for(let x=0,i=y*slice+z*nx;x<nx;x++,i++){
     const j=i+slice
     const spread=ambient[x?j-1:j]+ambient[x<nx-1?j+1:j]+ambient[z?j-nx:j]+ambient[z<nz-1?j+nx:j]
     ambient[i]=(.028+.972*(.32*ambient[j]+.17*spread))*(1-.88*grid[i])
   }
 }
 // Window daylight enters the room from the actual width of each bay,
 // attenuating with distance and the cross section of intervening furniture.
 const daylight=glow
 daylight.fill(0)
 for(const [cx,cz,half,side] of panes){
   const axis=side?0:1,step=stride[axis],width=size[1-axis],delta=stride[1-axis]
   const origin=Math.round(side?cx:cz),center=side?cz:cx
   const dir=origin<size[axis]/2?1:-1
   const start=max(1,floor(center-half*16)),end=min(width-2,ceil(center+half*16))
   for(let y=2;y<44;y++){
     const light=1-Math.pow(Math.abs(y-23)/23,4)
     for(let s=start;s<=end;s++){
       const i=y*slice+step*(origin+dir*2)+s*delta
       daylight[i]=light
     }
   }
 }
 for(const axis of [1,0]){
   if(!panes.some(p=>p[3]===(axis===0)))continue
   const step=stride[axis],width=size[1-axis],delta=stride[1-axis]
   for(let row=1;row<size[axis];row++)for(let y=1;y<ny-1;y++){
     for(let s=1,i=y*slice+row*step+delta;s<width-1;s++,i+=delta){
       const j=i-step
       const flux=.38*daylight[j]+.21*(daylight[j-delta]+daylight[j+delta])+.13*daylight[j+slice]+.07*daylight[j-slice]
       daylight[i]=max(daylight[i],flux*.977*(1-grid[i]*.82))
     }
   }
 }
 // Keep the ceiling light pattern fixed while the camera moves.
 for(let y=0;y<ny;y++)for(let z=0;z<nz;z++){
   let k=4*(nx*(y%8)+nx*8*(z+nz*floor(y/8))),i=y*slice+z*nx
   for(let x=0;x<nx;x++,i++,k+=4){
     rgba[k]=ambient[i]*255;rgba[k+1]=daylight[i]*255;rgba[k+2]=0;rgba[k+3]=255
   }
 }
 ctx.putImageData(extra,0,512+6*nz)
 const bitmap=ctx.createImageData(nx*8,nz*6),pixels=bitmap.data
 filter(1)
 const near=grid.slice()
 filter(4)
 for(let y=0;y<ny;y++)for(let z=0;z<nz;z++){
   let k=4*(nx*(y%8)+nx*8*(z+nz*floor(y/8))),i=y*slice+z*nx
   for(let x=0;x<nx;x++,i++,k+=4){
     pixels[k]=near[i]*255;pixels[k+1]=grid[i]*255;pixels[k+2]=pool[i]*255;pixels[k+3]=255
   }
 }
 ctx.putImageData(bitmap,0,512)
}

/*
 * Low-frequency irradiance in plan coordinates, anchored to the architecture.
 * R = daylight through the glazing, G = wall return, B = practical lighting.
 * All surfaces use the same field in both the cutaway and eye-level cameras.
 */
export function roomLight(T,W,D,kind) {
 const canvas=document.createElement('canvas')
 canvas.width=768;canvas.height=512
 const ctx=canvas.getContext('2d'),sx=canvas.width/W,sz=canvas.height/D
 ctx.fillStyle='black';ctx.fillRect(0,0,canvas.width,canvas.height)
 ctx.scale(sx,sz)
 ctx.globalCompositeOperation='lighter'
 function daylight(l,r){
   const mid=(l+r)/2,dir=1.37
   const split=kind===3?4.2:kind===4?r<=4.95?4.94:r<13?12.72:W:W
   const bound=kind===3&&l>=4.2?W:split
   // Softer, fainter slices at the curtain pleats and a narrow centre mullion.
   ctx.save()
   ctx.beginPath();ctx.rect(l,0,bound-l,Math.min(4.32,D));ctx.clip()
   const beam=(a,b,level=1)=>{
     ctx.fillStyle='rgba(255,0,0,'+level+')'
     ctx.beginPath();ctx.moveTo(a,.075);ctx.lineTo(b,.075)
     ctx.lineTo(b+dir*4.3,4.375);ctx.lineTo(a+dir*4.3,4.375)
     ctx.closePath();ctx.fill()
   }
   beam(l+.61,mid-.067,.94);beam(mid+.067,r-.64,.92)
   beam(l+.395,l+.458,.36);beam(l+.507,l+.577,.75)
   beam(r-.592,r-.513,.59);beam(r-.48,r-.372,.29)
   ctx.restore()
 }
 function wall(x,z,u,v) {
   const h=Math.abs(u-x)>.01, span=h?Math.abs(u-x):Math.abs(v-z)
   ctx.save();ctx.translate(Math.min(x,u),Math.min(z,v))
   if(!h)ctx.rotate(Math.PI*.5)
   const g=ctx.createLinearGradient(0,-.52,0,.52)
   for(let [offset,amount] of [[0,0],[.25,.15],[.43,.76],[.5,1],[.57,.76],[.75,.15],[1,0]]) g.addColorStop(offset,'rgba(0,255,0,'+amount+')')
   ctx.fillStyle=g;ctx.fillRect(-.04,-.52,span+.08,1.04);ctx.restore()
 }
 function lamp(x,z,w,d,power=1){
   ctx.save();ctx.translate(x,z);ctx.scale(w,d)
   const g=ctx.createRadialGradient(0,0,0,0,0,1)
   for(let [offset,amount] of [[0,1],[.17,.81],[.36,.48],[.65,.14],[1,0]])g.addColorStop(offset,'rgba(0,0,255,'+power*amount+')')
   ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore()
 }
 function finish(group){
   // A small penumbra rounds off the sharp silhouettes of the curtains.
   const result=document.createElement('canvas')
   const [nx,nz]=dims(W,D)
   result.width=Math.max(canvas.width,nx*8);result.height=512+nz*12
   const copy=result.getContext('2d')
   copy.filter='blur(1.75px)';copy.drawImage(canvas,0,0)
   bake(T,W,D,group,copy)
   applyRoomLight(T,W,D,group,result)
   return result
 }
 return {wall,daylight,lamp,finish}
}

// Both the normal builder and the worker hydration path install the same shader.
export function applyRoomLight(T,W,D,group,result){
   const field=new T.CanvasTexture(result);field.flipY=false
   field.generateMipmaps=false;field.minFilter=T.LinearFilter
   const [nx,nz]=dims(W,D)
   const atlas=new T.Vector4(nx,nz,1/result.width,1/result.height)
   const size=new T.Vector2(W,D)
   const shaders=new Map()
   group.traverse(o=>{
     if(!o.isMesh||!o.material?.isMeshStandardMaterial||o.material.emissiveIntensity>0&&o.material.emissive.getHex()!==0)return
     const src=o.material
     if(!shaders.has(src)){
       const m=src.clone()
       m.customProgramCacheKey=()=> 'paragon-room-3'
       m.onBeforeCompile=shader=>{
         shader.uniforms.irradiancePlan={value:field}
         shader.uniforms.planSize={value:size}
         shader.uniforms.atlas={value:atlas}
         shader.vertexShader='varying vec3 roomPosition;\n'+shader.vertexShader.replace('#include <project_vertex>',
           '#include <project_vertex>\nroomPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;')
         shader.fragmentShader=`
           varying vec3 roomPosition;
           uniform sampler2D irradiancePlan;
           uniform vec2 planSize;
           uniform vec4 atlas;
           vec3 roomProbe(vec3 p,float layer){
             vec2 q=clamp(p.xz/planSize*atlas.xy,vec2(.5),atlas.xy-.5);
             float h=clamp(p.y*16.-.5,0.,46.999);
             vec2 rows=vec2(floor(h),floor(h)+1.);
             vec2 x=mod(rows,8.)*atlas.x+q.x;
             vec2 y=(floor(rows/8.)+layer*6.)*atlas.y+512.+q.y;
             return mix(texture2D(irradiancePlan,vec2(x.x,y.x)*atlas.zw).rgb,
                        texture2D(irradiancePlan,vec2(x.y,y.y)*atlas.zw).rgb,fract(h));
           }
         `+shader.fragmentShader.replace('#include <opaque_fragment>',`
           vec2 xyPlan=roomPosition.xz+planSize*.5;
           vec3 rf=texture2D(irradiancePlan,clamp(xyPlan/planSize,.003,.997)*vec2(768.,512.)*atlas.zw).rgb;
           float rh=roomPosition.y;
           vec3 wn=inverseTransformDirection(normal,viewMatrix);
           vec3 p=vec3(xyPlan.x,rh,xyPlan.y);
           vec3 localBounce=roomProbe(p+.159*wn,0.);
           vec3 roomBounce=roomProbe(p+.322*wn,0.);
           vec2 openLight=roomProbe(p+.127*wn,1.).rg*.58+roomProbe(p+.26*wn,1.).rg*.42;
           float contact=clamp(localBounce.r*1.03+roomBounce.g*.78-.055,0.,.42);
           contact*=1.-.42*smoothstep(1.82,2.72,rh);
           float latePenumbra=1.-smoothstep(3.66,4.35,xyPlan.y+max(rh,0.)*1.58);
           float nearPane=1.-smoothstep(.22,3.84,xyPlan.y);
           float insideEdge=min(min(xyPlan.x,planSize.x-xyPlan.x), min(xyPlan.y,planSize.y-xyPlan.y));
           float interior=smoothstep(-.07,.07,insideEdge);
           float incandescent=rf.b*max(.0,1.-.47*abs(rh-1.33))*interior;
           float beam=rf.r*latePenumbra*max(.05,dot(wn,normalize(vec3(-1.37, .85,-1.))))*interior;
           float corner=rf.g*max(.0,wn.y)*(1.-smoothstep(.02,.6,rh));
           float floorFace=step(.85,wn.y)*(1.-smoothstep(.03,.08,rh));
           // Muted oak and neutral shade keep the indirect light distinct from the sun.
           vec3 tint=vec3(.84,.88,.958)+nearPane*vec3(.086,.139,.236);
           tint*=1.-.26*corner;
           tint+=vec3(.04,.065,.079)*max(-wn.y,0.)*smoothstep(2.64,2.87,rh);
           tint*=1.-.117*floorFace;
           tint+=beam*vec3(.82,.74,.67)+incandescent*vec3(.78,.434,.146);
           tint+=vec3(1.48,.826,.33)*(.64*localBounce.b+.36*roomBounce.b);
           float under=(1.-openLight.r)*smoothstep(-.88,.32,wn.y)*(1.-smoothstep(1.9,2.74,rh));
           float lightSide=.28+.72*max(0.,dot(wn,normalize(vec3(-.47,.36,-.9))));
           tint*=vec3(.91,.876,.86)*(1.-.52*under*interior);
           tint+=vec3(.37,.56,.92)*openLight.g*lightSide;
           tint+=vec3(.25,.133,.055)*roomBounce.b;
           tint*=1.-contact*interior*.87;
           tint=mix(vec3(.92),tint,smoothstep(-.06,.012,rh));
           outgoingLight=outgoingLight*tint + diffuseColor.rgb*incandescent*vec3(.126,.06,.012);
           float peak=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));
           float shoulder=max(.0,peak-.81);
           outgoingLight*=(min(peak,.81)+shoulder/(1.+4.32*shoulder))/max(.00001,peak);
           #include <opaque_fragment>
         `)
       }
       shaders.set(src,m)
     }
     o.material=shaders.get(src)
   })
}
