// LIC context in the tower's local coordinate space, metres.
// NYC Open Data footprints + heights, with © OpenStreetMap contributors (ODbL).
// Full provenance and measurement conventions in blocks.js.
// Facade articulation, finishes, lighting and rooftop equipment are illustrative.
import {blocks} from './blocks.js'
export function addCity(T,group) {
 const neighborhood=new T.Group();neighborhood.name='Long Island City | neighborhood';group.add(neighborhood)
 const {PI,cos,sin,abs,min,max,floor,round,hypot}=Math
 let seed=984321
 const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
 const pick=a=>a[floor(rand()*a.length)]
 const clamp=(x,a,b)=>max(a,min(b,x))
 const sides=[-1,1]
 function canvas(w,h){
   const cv=document.createElement('canvas');cv.width=w;cv.height=h
   return cv.getContext('2d')
 }
 function map(ctx){
   const tex=new T.CanvasTexture(ctx.canvas)
   tex.colorSpace=T.SRGBColorSpace;tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=4
   return tex
 }
 const square=(ctx,x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h)}
 function ramp(ctx,x,y,w,h,colors,across=false){
   const g=ctx.createLinearGradient(x,y,across?x+w:x,across?y:y+h)
   colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c))
   square(ctx,x,y,w,h,g)
 }
 function noise(ctx,w,h,size=9){
   const image=ctx.getImageData(0,0,w,h)
   for(let i=0;i<image.data.length;i+=4){
     const t=(rand()-.5)*size
     image.data[i]+=t;image.data[i+1]+=t;image.data[i+2]+=t
   }
   ctx.putImageData(image,0,0)
 }
 // Keep the street wall opaque to the depth projector. For each window the
 // fragment shader looks through the mullions into one of sixteen interiors.
 const img=document.querySelector('[data-key=roomsheet]')
 const rooms=new T.Texture(img)
 rooms.colorSpace=T.SRGBColorSpace;rooms.anisotropy=2
 if(img.complete)rooms.needsUpdate=true
 else img.addEventListener('load',()=>rooms.needsUpdate=true,{once:true})
 // Reflected horizon: distant bands of sunset, dark roof silhouettes in two
 // depth layers and scattered points of warm light. Only used on glass.
 function reflections(){
   const w=2048,h=512,c=canvas(w,h)
   seed=42118
   ramp(c,0,0,w,h,['#1b324f','#3c5d88','#768ba9','#c9bac0','#795e63','#394052','#1a2230'])
   for(let j=0;j<4;j++){
     const x=w*(.12+j*.24),y=214+rand()*50,r=265
     const g=c.createRadialGradient(x,y,4,x,y,r)
     g.addColorStop(0,'#ffc17ac7');g.addColorStop(1,'#f7855500')
     square(c,x-r,0,2*r,h,g)
   }
   for(let i=0;i<2;i++){
     for(let x=0;x<w;){
       const t=round(13+rand()*45)*(1+i)
       const y=round(313+i*50-rand()**2*168)
       const dark=pick(i?['#1a2433','#273041','#283547']:['#44546e','#545b71','#515972'])
       square(c,x,y,t,h-y,dark)
       square(c,x+6,y-6,t*.38,6,dark)
       square(c,x,y,t*.23,h-y,'#0d203a64')
       const s=4+i*2
       for(let a=y+4;a<h;a+=s)for(let b=x+2;b<x+t-2;b+=s)
         if(rand()<.42)square(c,b,a,s*.6,s*.51,rand()<.18?'#f6be8f':'#7b94b863')
       x+=t
     }
   }
   const tex=map(c);tex.wrapT=T.ClampToEdgeWrapping
   return tex
 }
 const env=reflections()
 function glaze(material,kind,mask,rect){
   const f=kind===5,store=kind===7,industrial=kind===6
   const params=new T.Vector3(f?.95:store?.64:.54,store?.68:industrial?.195:f?.35:.29,industrial?.76:1)
   material.onBeforeCompile=shader=>{
     Object.assign(shader.uniforms,{interiors:{value:rooms},reflections:{value:env},paneMask:{value:mask},paneBounds:{value:rect},glassStyle:{value:params}})
     shader.vertexShader='varying vec3 districtPos; flat varying vec2 wallSeed;\n'+shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\n districtPos=(modelMatrix*vec4(transformed,1.)).xyz; wallSeed=vec2(floor(dot(normal,position)*.5+.27),floor(normal.x*19.+.38));')
     shader.fragmentShader=`
       varying vec3 districtPos;
       flat varying vec2 wallSeed;
       uniform sampler2D interiors,reflections,paneMask;
       uniform vec4 paneBounds;
       uniform vec3 glassStyle;
       vec3 unitHash(vec2 p){
         vec3 a=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
         a+=dot(a,a.yxz+33.33);
         return fract((a.xxy+a.yzz)*a.zyx);
       }
     `+shader.fragmentShader.replace('#include <opaque_fragment>',`
       vec2 bays=vMapUv*8.;
       vec2 cell=floor(bays);
       vec2 uv=(fract(bays)-paneBounds.xy)/paneBounds.zw;
       vec3 mask=texture2D(paneMask,vMapUv).rgb;
       vec3 N=inverseTransformDirection(normal,viewMatrix);
       vec3 V=normalize(cameraPosition-districtPos);
       // Per-wall and per-unit seeds never depend on screen position.
       vec2 id=wallSeed;
       vec3 tint=unitHash(id);
       vec3 key=unitHash(cell+id);
       vec3 cluster=unitHash(vec2(floor((cell.x+tint.x*2.)*.5),cell.y)+id);
       float lit=step(.69*cluster.x+.31*key.x,glassStyle.y*.85+.058+.12*(tint.y-.5));
       vec2 tile=vec2(floor(key.y*4.),floor(key.z*2.)+2.*lit);
       vec2 oblique=vec2(dot(V.xz,vec2(N.z,-N.x)),V.y);
       vec2 inner=uv*.71+.145-.138*oblique;
       inner.x=mix(inner.x,1.-inner.x,step(.5,key.x));
       vec2 st=(tile+clamp(inner,.035,.965))*.25;
       vec2 diff=bays*.1775/paneBounds.zw;
       vec3 behind=textureGrad(interiors,st,dFdx(diff),dFdy(diff)).rgb;
       vec3 warmth=mix(vec3(1.18,.93,.76),vec3(.88,1.08,1.42),cluster.y);
       behind*=warmth*mix(.36,2.12,lit)*(.69+.62*cluster.z)*glassStyle.z;
       behind/=1.+max(0.,behind.r-.63)*.66;
       // Fresnel response, slight pane-to-pane changes and a taller
       // reflected skyline on the lower, more enclosed floors.
       vec3 ray=reflect(-V,N);
       float grazing=pow(1.-clamp(dot(V,N),0.,1.),3.);
       float height=smoothstep(1.,95.,districtPos.y);
       vec2 mirror=vec2(atan(ray.x,ray.z)*.159155+.5,ray.y*.76+.355+height*.285);
       mirror.x+=dot(districtPos.xz,vec2(N.z,-N.x))*.00045;
       mirror+=(key.xy-.5)*vec2(.002,.015);
       vec3 reflected=texture2D(reflections,mirror).rgb*
         mix(vec3(.56,.81,1.28),vec3(1.04,.85,.85),tint.x);
       float fresnel=(.32+.64*grazing)*glassStyle.x*(.69+.48*key.z);
       vec3 viewLight=reflected*fresnel*mask.g*(1.-lit*.45)+behind*mask.r*(1.-.67*grazing);
       float farFade=smoothstep(.16,.46,max(length(dFdx(bays)),length(dFdy(bays))));
       vec3 average=mix(vec3(.048,.069,.102),vec3(.115,.08,.055),glassStyle.y);
       outgoingLight+=mix(viewLight,average*mask.r,farFade);
       outgoingLight+=mask.g*max(ray.y+.12,0.)*vec3(.045,.078,.145)*glassStyle.x;
       #include <opaque_fragment>
     `)
   }
   return material
 }
 function facade(kind){
   const n=512,c=canvas(n,n),e=canvas(n,n),b=64
   const base=['#a7644b','#b99878','#736761','#b9aa97','#56565c','#354255','#a19281','#ada08e'][kind]
   const loft=kind===6, curtain=kind===5, commercial=kind===7
   const masonry=kind<3||loft
   square(c,0,0,n,n,base);square(e,0,0,n,n,'#000')
   if(masonry){
     for(let j=0;j<128;j++)for(let i=-1;i<43;i++){
       const x=i*12+(j%2)*6
       square(c,x,j*4,11.5,3.58,rand()<.5?'#230e0e2a':'#ffebd315')
     }
   }else{
     for(let j=0;j<32;j++)square(c,0,j*16,n,.7,'#1e283437')
   }
   const ex=curtain?1:commercial?3:loft?7:kind===3?11:15
   const ey=loft?11:commercial?3:curtain?1:10,w=b-2*ex,h=loft?34:curtain?56:commercial?54:40
   for(let j=0;j<8;j++)for(let i=0;i<8;i++){
     const x=b*i,y=b*j,u=x+ex,v=y+ey
     square(c,x,y,64,64,rand()<.43?'#161f2e10':'#ffedcd05')
     if(loft&&rand()>.84){square(c,x+2,y,4,b,'#3b343731');continue}
     if(curtain||commercial){
       square(c,x,y,64,5,'#1c212b');square(c,x,y+5,64,1,'#8b867c')
     }else{
       square(c,u-4,v-5,w+8,h+12,'#432f285f')
       square(c,u-3,v-3,w+6,h+7,kind===4?'#7d746d':'#c4ae94')
       square(c,u-5,v+h+2,w+10,3,'#d0bda9')
       square(c,u-5,v+h+5,w+10,2,'#321f2066')
     }
     square(c,u-2,v-2,w+4,h+4,'#181d26')
     ramp(c,u,v,w,h,['#151d2c','#293953','#172337'])
     ramp(e,u,v,w,h,['#909b00','#ffff00','#fff800','#8fa800'])
     const shade=rand()
     for(const ctx of [c,e]){
       if(shade>.53){
         const width=w*(.07+shade*.21)
         square(ctx,u,v,width,h,ctx===c?'#b9a696af':'#653900')
         for(let t=1;t<width;t+=3)square(ctx,u+t,v,1.2,h,'#120d0b55')
       }else if(shade<.28)square(ctx,u,v,w,h*(.14+shade),ctx===c?'#655e57':'#774b00')
       const frame=ctx===c?'#171d25':'#000'
       square(ctx,u,v,w,2,'#080d1e55');square(ctx,u,v,1.5,h,'#16152466')
       const cols=loft?5:commercial||curtain?3:2
       for(let k=1;k<cols;k++)square(ctx,u+w*k/cols-.87,v,1.74,h,frame)
       square(ctx,u,v+h*.65,w,1.58,frame)
       if(loft)square(ctx,u,v+h*.33,w,1.25,frame)
       if(curtain||commercial)square(ctx,u,v+h*.19,w,1.25,frame)
     }
     square(c,u+1,v+2,1.1,h-2,'#9bbbd590')
     if(!curtain&&!commercial&&!loft&&rand()>.89){
       square(c,u+2,v+h-8,w*.4,10,'#b3a794')
       square(e,u+2,v+h-8,w*.4,10,'#000')
       for(let t=0;t<4;t++)square(c,u+4,v+h-6+t*1.6,w*.29,.86,'#393943')
     }
   }
   noise(c,n,n,11)
   const mask=map(e);mask.colorSpace=T.NoColorSpace
   return glaze(new T.MeshStandardMaterial({vertexColors:true,map:map(c),roughness:curtain?.35:.73}),kind,mask,new T.Vector4(ex/b,1-(ey+h)/b,w/b,h/b))
 }

 function roofSurface(){
   const r=canvas(512,512)
   square(r,0,0,512,512,'#dad9d6')
   for(let i=0;i<16;i++){
     square(r,32*i,0,32,512,pick(['#3a303016','#fefaf510','#64626011']))
     square(r,32*i,0,1.45,512,'#28292d45')
     for(let j=0;j<4;j++)square(r,32*i,128*j+floor(rand()*45),32,1,'#33363520')
   }
   for(let j=0;j<43;j++)square(r,rand()*490,rand()*490,rand()*12+4,rand()*9+3,'#3f38341b')
   for(let j=0;j<65;j++){
     const x=rand()*512,y=rand()*512,d=8+rand()*66
     const g=r.createRadialGradient(x,y,0,x,y,d)
     g.addColorStop(0,'#231e2a28');g.addColorStop(1,'#231e2a00')
     square(r,x-d,y-d,2*d,2*d,g)
   }
   noise(r,512,512,39)
   return new T.MeshStandardMaterial({vertexColors:true,roughness:.88,map:map(r)})
 }
 function partyWall(){
   const c=canvas(512,512)
   square(c,0,0,512,512,'#b9b8b6')
   for(let row=0;row<128;row++)for(let i=-1;i<43;i++){
     const v=floor(208+rand()*46)
     square(c,i*12+6*(row%2),row*4,11.4,3.62,'rgb('+v+','+v+','+v+')')
   }
   for(let j=0;j<115;j++){
     const x=rand()*512,w=rand()*16
     ramp(c,x,0,w,rand()*400,['#301d194d','#47383200'])
   }
   ramp(c,0,0,512,50,['#21191872','#28181800'])
   noise(c,512,512,24)
   return new T.MeshStandardMaterial({vertexColors:true,map:map(c),roughness:.91})
 }
 const cache=new Map()
 function color(s){if(!cache.has(s))cache.set(s,new T.Color(s));return cache.get(s)}
 const sheets=[]
 function sheet(i){return sheets[i]??={v:[],uv:[],n:[],c:[],idx:[]}}
 function wall(style,p,q,b,h,n,f,offU,offV,shade){
   const g=sheet(style),i=g.v.length/3,dx=q[0]-p[0],dz=q[1]-p[1],l=hypot(dx,dz)
   const u=offU/8,v=offV/8
   g.v.push(p[0],b,p[1],q[0],b,q[1],q[0],h,q[1],p[0],h,p[1])
   const shadow=shade*(style===7?.89:.72)
   for(let k=0;k<4;k++){
     g.n.push(-dz/l,0,dx/l)
     const val=k<2?shadow:shade
     g.c.push(val,val,val)
   }
   g.uv.push(u,v,u+n/8,v,u+n/8,v+f/8,u,v+f/8)
   g.idx.push(i,i+1,i+2,i,i+2,i+3)
 }
 const flats=sheet(8),solid=sheet(9)
 function cap(p,h,c){
   const i=flats.v.length/3
   const ring=p.map(([x,z])=>new T.Vector2(x,z))
   const tri=T.ShapeUtils.triangulateShape(ring,[])
   const rgb=color(c)
   for(const [x,z] of p){
     flats.v.push(x,h,z);flats.n.push(0,1,0);flats.c.push(rgb.r,rgb.g,rgb.b);flats.uv.push(x/19,z/19)
   }
   for(let [a,b,d] of tri){
     if((p[b][0]-p[a][0])*(p[d][1]-p[a][1])>(p[b][1]-p[a][1])*(p[d][0]-p[a][0]))[b,d]=[d,b]
     flats.idx.push(i+a,i+b,i+d)
   }
 }
 function blank(p,q,b,h,c){
   const i=solid.v.length/3,dx=q[0]-p[0],dz=q[1]-p[1],l=hypot(dx,dz),rgb=color(c)
   solid.v.push(p[0],b,p[1],q[0],b,q[1],q[0],h,q[1],p[0],h,p[1])
   for(let k=0;k<4;k++){
     solid.n.push(-dz/l,0,dx/l);solid.uv.push(k===1||k===2?l/12:0,k<2?1-(h-b)/12:1)
     const q=k<2?.46:.96;solid.c.push(rgb.r*q,rgb.g*q,rgb.b*q)
   }
   solid.idx.push(i,i+1,i+2,i,i+2,i+3)
 }

 // Parapets, street-level reveals and plant are instanced by geometry.
 const batches=new Map(),dummy=new T.Object3D()
 function inst(kind,x,y,z,w,h,d,c,angle=0){
   if(!batches.has(kind))batches.set(kind,[])
   dummy.rotation.set(0,angle,0);dummy.scale.set(w,h,d);dummy.position.set(x,y,z);dummy.updateMatrix()
   batches.get(kind).push([dummy.matrix.clone(),color(c)])
 }
 function box(...args){inst('box',...args)}
 function inside(p,x,z){
   let hit=false
   for(let i=0,j=p.length-1;i<p.length;j=i++){
     const [a,b]=p[i],[c,d]=p[j]
     if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)hit=!hit
   }
   return hit
 }
 const contact=[]
 function rooftop(p,x,z,w,d,h,angle,near,loft){
   const u=cos(angle),v=-sin(angle),dark='#393e44',steel='#948f87'
   function unit(a,b,c,w,h,d,tint){box(x+u*a-v*c,y+b,z+v*a+u*c,w,h,d,tint,angle)}
   const y=h+.02
   if(near||hypot(x,z)<470){
     dummy.rotation.set(-PI/2,angle,0,'YXZ')
     dummy.scale.set(w*1.77,d*1.77,1);dummy.position.set(x,h+.016,z);dummy.updateMatrix()
     contact.push(dummy.matrix.clone())
     dummy.rotation.order='XYZ'
     unit(0,.115,0,w+.24,.23,d+.24,dark)
   }
   if(near&&h>15&&h<55&&rand()<.095&&w>3.6&&d>3.6){
     // Timber tank, steel staging and pitched cap.
     for(const a of sides)for(const b of sides)unit(a,1.5,b,.19,3,.19,dark)
     unit(0,3,0,3.12,.24,3.12,dark)
     inst('drum',x,y+5,z,3.23,3.82,3.23,'#81634f',angle)
     for(let j=0;j<5;j++)inst('drum',x,y+3.35+j*.8,z,3.29,.074,3.29,dark,angle)
     inst('cap',x,y+7.41,z,3.64,1.1,3.64,'#5a5650',angle)
     return
   }
   const t=loft?1.3:h>18?2.95:1.5
   unit(0,t*.5,0,w,t,d,pick(['#958981','#898482','#736f70','#a49c8e']))
   unit(0,t,0,w+.13,.18,d+.13,'#6b6967')
   if(!near){
     if(h>27&&hypot(x,z)<580){
       for(const a of sides){
         unit(0,t*.54,a*d*.5,w*.81,t*.58,.09,dark)
         for(let k=0;k<3;k++)unit(0,t*(.37+k*.19),a*(d*.5+.05),w*.82,.075,.08,steel)
       }
       unit(w*.27,t+.29,0,.17,.58,.17,steel)
     }
     return
   }
   // Return duct, steel uprights and coupling sleeves, clipped to the roof.
   const path=d*.5+2.6
   if(sides.every(a=>inside(p,x+u*a*.94-v*path,z+v*a*.94+u*path))){
     unit(0,.64,d*.5+1.14,1.13,.72,2.28,steel)
     unit(0,.4,d*.5+2.2,1.14,.81,.58,'#777578')
     for(let j=0;j<3;j++)unit(0,.64,d*.5+.18+j*.86,1.19,.78,.074,dark)
   }
   for(const a of sides){
     unit(0,t*.53,a*d*.5,w*.72,t*.56,.05,dark)
     for(let j=-2;j<=2;j++)unit(0,t*(.53+j*.108),a*(d*.5+.053),w*.74,.045,.105,steel)
   }
   const size=min(w*.41,d*.76)
   for(const a of sides){
     const cx=x+a*u*w*.245,cz=z+a*v*w*.245
     inst('drum',cx,y+t+.14,cz,size,.15,size,steel,angle)
     inst('drum',cx,y+t+.22,cz,size*.8,.06,size*.8,dark,angle)
     unit(a*w*.245,t+.27,0,size*.87,.04,.05,steel)
   }
 }
 // Local detail follows the measured wall and uses its existing UV bay grid.
 // Offset is distance along the outward normal. No changes to the city RNG.
 function relief({a,b,style,h,base,n,stories,dist,loft,area,id,offU}){
   const tall=h>32, close=dist<165
   if(dist>(tall?605:h>18?365:243)||area<42||h<4.05||n<2)return
   const dx=b[0]-a[0],dz=b[1]-a[1],len=hypot(dx,dz),u=dx/len,v=dz/len
   const toward=v*a[0]-u*a[1]
   if(toward< -215||(!tall&&!close&&toward< -60))return
   const rot=Math.atan2(-dz,dx),pitch=len/n,half=len*.5
   const levels=stories-(base?1:0),start=base||-.16,step=(h-start)/levels
   let code=2166136261
   for(const ch of id)code=Math.imul(code^ch.charCodeAt(0),16777619)>>>0
   const glass=style===5,face=code%5
   const trim=glass?['#7e858e','#c2bab1','#b29a87','#978675','#7b899d'][face]:
     style===3?['#b8a68e','#938376','#d6cec0','#ad9e91','#b9b2a8'][face]:
     ['#b1856e','#a58b78','#837875','#998572','#797679'][face]
   const steel=['#50525c','#454950','#605251','#443d3c','#3e4857'][face]
   function add(x,y,out,w,t,d,col){
     box(a[0]+x*u-v*out,y,a[1]+x*v+u*out,w,t,d,col,rot)
   }
   function band(y,out,t,d,col){add(half,y,out,len-.03,t,d,col)}
   // Stepped roof coping, deep shadow line and retail transoms.
   if(!close)band(h-.13,.09,.27,.31,trim)
   if(tall||close)band(h-.48,.055,.17,.18,steel)
   if(base){
     if(!close)band(base-.03,.14,.26,.38,steel)
     if(close||tall){
       band(.19,.06,.38,.19,steel)
       band(base*.71,.075,.13,.18,steel)
       if(!close)for(let j=1;j<n;j++)add(j*pitch,base*.5,.08,.24,base,.28,trim)
       if(close&&len>32){
         const w=min(6.6,pitch*2),x=(2+offU%max(1,n-3))*pitch
         add(x,base*.73,.83,w,.16,1.76,steel)
         add(x,base*.73-.08,1.7,w+.04,.18,.12,trim)
         for(const s of sides)add(x+s*(w*.5-.21),base*.365,1.41,.11,base*.73,.11,steel)
       }
     }
   }
   if(!tall){
     if(close||h>18){
       // Sills and masonry piers, with a darker return under the stone.
       for(let j=0;j<levels;j++){
         const y=start+step*(j+(loft?.27:.17))
         if(close&&!loft&&n<10){
           for(let k=0;k<n;k++)add((k+.5)*pitch,y,.10,pitch*(style===3?.79:.68),.15,.26,trim)
         }else if(!glass)band(y,.09,.16,.23,trim)
         else if(j)band(start+step*j,.10,.22,.24,steel)
       }
       if(!(close&&(loft||glass||style===3))){
         for(let j=1;j<n;j+=loft?1:2)
           add(j*pitch,(base+h)/2,.15,loft?.37:.27,h-base,.35,style===4?steel:trim)
       }
       if(close&&loft){
         band(.3,.11,.56,.32,steel)
         band(h-.71,.16,.17,.43,trim)
         if(n>=4&&toward>0){
           // A recessed roll-up bay with a weather hood and flanking jambs.
           const x=(1.5+offU%(n-2))*pitch,w=min(4.18,pitch*.91),door=min(3.74,step*.82)
           add(x,door/2,.045,w,door,.13,steel)
           for(let j=1;j<9;j++)add(x,j*door/9,.13,w-.08,.056,.07,'#71706f')
           for(const s of sides)add(x+s*(w*.5-.06),door*.5,.2,.19,door,.41,trim)
           add(x,door,.47,w+.33,.22,1.05,steel)
         }
       }
     }else if(loft){
       band(h-.56,.10,.24,.29,steel)
       for(let j=1;j<n;j+=2)add(j*pitch,h*.5,.11,.36,h,.27,trim)
     }
     return
   }
   // Alternate narrow metal blades and broader piers, broken up by slab
   // edges. Keep the most detailed elements on the city-facing elevations.
   const stride=glass&&face!==4?1:2
   for(let j=1;j<n;j+=stride){
     const deep=(j+1)%4===0||!glass
     add(j*pitch,(base+h)/2,deep?.19:.085,deep?.39:.22,h-base,deep?.43:.23,deep?trim:steel)
   }
   for(const s of sides)add(half+s*(half-.17),(base+h)/2,.12,.31,h-base,.32,trim)
   for(let j=1;j<levels;j++){
     const y=start+j*step,major=j%5===0
     if(glass||face===3||major)band(y,major?.16:.09,major?.28:.21,major?.38:.25,major?trim:steel)
   }
   if(glass&&face===1&&n>=3){
     // Light perimeter ribs on selected curtain walls, returning into the crown.
     for(const s of sides){
       add(half+s*(half-.33),(base+h)/2,.36,.42,h-base,.68,trim)
       add(half+s*(half-.33),(base+h)/2,.73,.21,h-base,.14,'#cdc6bd')
     }
     band(h-.23,.46,.43,.71,trim)
     for(let j=4;j<levels-1;j+=7)band(start+j*step-.08,.48,.42,.62,trim)
   }
   if(toward<0||n<5||face===0||face===1||h<44)return
   // Slab, recessed fascia, smoked railing and top rail. Stagger selected
   // stacks in groups of floors to break the rhythm of repeated glazing.
   const count=n>=14?2:1
   for(let k=0;k<count;k++){
     const left=count===2?k===0:offU%2===0
     const reach=face===3?1.56:1.29,w=min(6.65,pitch*1.91)
     const panel=glass?'#465667':'#596473'
     for(let j=2;j<levels;j++){
       const inset=face===2&&floor(j/5)%2===0?2:1
       const x=left?inset*pitch:len-inset*pitch,y=start+j*step
       add(x,y-.023,reach/2,w,.21,reach+.09,trim)
       add(x,y+.54,reach-.04,w-.09,.86,.08,panel)
       add(x,y+1.04,reach-.04,w,.11,.13,steel)
       if(dist<355){
         for(const s of sides)add(x+s*(w/2-.083),y+.56,reach*.54,.094,.94,reach*.84,panel)
         for(const s of [-1,0,1])add(x+s*w*.25,y+.55,reach,.083,.92,.13,steel)
       }
     }
   }
 }

 const tint=['#995f4a','#b79574','#766965','#c1b7ab','#545760','#516274','#9a8d83','#a09388']
 for(const data of blocks){
   // Stable per building even when a neighboring footprint is corrected.
   seed=1479913
   for(const c of data.id)seed=Math.imul(31,seed)+c.charCodeAt(0)>>>0
   const p=data.p.filter(([x,z],i,r)=>{const q=r[(i+r.length-1)%r.length];return x!==q[0]||z!==q[1]})
   if(p.length<3||!(data.h>0))continue
   let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity,A=0,len=0,angle=0
   for(let i=0;i<p.length;i++){
     const [x,z]=p[i],[a,b]=p[(i+1)%p.length],l=hypot(a-x,b-z)
     A+=x*b-a*z;x0=min(x0,x);x1=max(x1,x);z0=min(z0,z);z1=max(z1,z)
     if(l>len){len=l;angle=Math.atan2(z-b,a-x)}
   }
   if(abs(A)<.4)continue
   if(A>0)p.reverse()
   const area=abs(A*.5),h=data.h,cx=(x1+x0)/2,cz=(z1+z0)/2,dist=hypot(cx,cz)
   const near=dist<165,mid=dist<340
   const tag=(data.material||'').toLowerCase(),type=(data.type||'').toLowerCase()
   const loft=/industrial|warehouse|garages|factory|hangar/.test(type)||(area>430&&h<10)
   const commercial=/commercial|office|retail|hotel|supermarket/.test(type)
   const plain=h<3||area<22||/shed|garage$|roof|service/.test(type)
   const style=/glass/.test(tag)||h>100?5:/brick/.test(tag)?pick([0,0,0,1,2]):/concrete|stone|plaster/.test(tag)?3:
     loft?6:h>55||data.part?pick([3,4,5,5,5]):h>23?pick([0,1,2,3,3,4,5]):pick([0,0,0,1,1,2,3,4])
   const floors=clamp(round(data.levels||h/(loft?4.8:commercial?3.86:3.21)),1,max(1,round(h/2.6)))
   const stories=loft?min(floors,max(1,round(h/4.4))):floors
   const base=(!data.part&&!loft&&h>6&&stories>1&&(commercial||h>19||near&&rand()>.5))?min(4.8,h/stories*1.16):0
   const spacing=loft?4.75:style===5?3.19:2.87
   const trim=pick(style===0||style===1||style===3?['#cabeac','#9d9486','#8e7a6d']:['#696f77','#858483','#5e5b5b'])
   const shade=.64+rand()*.44,offV=floor(rand()*8)
   cap(p,h,pick(['#a79e93','#777474','#7a7876','#747274','#646264','#a29b95']))
   for(let i=0;i<p.length;i++){
     const a=p[i],b=p[(i+1)%p.length],dx=b[0]-a[0],dz=b[1]-a[1],l=hypot(dx,dz)
     if(l<.01)continue
     const n=max(1,round(l/spacing)),offU=floor(rand()*8)
     const blankSide=plain||l<1.65||loft&&rand()<.15||!loft&&h<19&&l>9&&l>len*.77&&area<310&&rand()<.65
     if(blankSide)blank(a,b,-.16,h,tint[style])
     else{
       wall(style,a,b,base||-.16,h,n,stories-(base?1:0),offU,offV,shade)
       if(base)wall(7,a,b,-.16,base,n,1,offU,offV,shade)
       relief({a,b,style,h,base,n,stories,dist,loft,area,id:data.id,offU})
     }
     if(!mid||plain||l<.95)continue
     const x=(a[0]+b[0])*.5,z=(a[1]+b[1])*.5,theta=Math.atan2(-dz,dx)
     box(x,h+.135,z,l+.16,.32,.28,trim,theta)
     if(!near||l<2.7)continue
     box(x,h-.25,z,l+.32,.26,.49,trim,theta)
     if(blankSide)continue
     if(base){
       box(x,base-.04,z,l+.22,.21,.63,'#575352',theta)
       if(l>5&&l<32&&rand()<.55)box(x-dz/l*.62,base-.81,z+dx/l*.62,l*.72,.19,1.3,'#35383d',theta)
       for(let j=1;j<n;j++)box(a[0]+dx*j/n,base/2,a[1]+dz*j/n,.23,base,.32,trim,theta)
     }
     if(loft||style===5||style===3){
       for(let j=1;j<n;j+=loft?1:3)box(a[0]+dx*j/n,(h+base)/2,a[1]+dz*j/n,.21,h-base,.22,trim,theta)
     }
   }
   if(plain||area<54||dist>520&&!data.part&&h<38||data.name==='Citigroup Building')continue
   const count=clamp(round(area/(near?330:720)),1,near?5:2),placed=[]
   for(let k=0;k<count;k++){
     const w=clamp(area**.5*(near?.28:.23),2.45,loft?5.7:6.65),d=w*.77
     for(let j=0;j<9;j++){
       const x=k||j?x0+rand()*(x1-x0):cx,z=k||j?z0+rand()*(z1-z0):cz
       if(placed.some(([a,b])=>hypot(a-x,b-z)<w*1.33))continue
       if(!inside(p,x,z)||!sides.every(a=>sides.every(b=>inside(p,x+a*w*.6*cos(angle)+b*d*.6*sin(angle),z-a*w*.6*sin(angle)+b*d*.6*cos(angle)))))continue
       rooftop(p,x,z,w,d,h,angle,near,loft);placed.push([x,z]);break
     }
   }
 }
 sheets.forEach(({v,n,uv,c,idx},i)=>{
   if(!idx.length)return
   seed=9185+i*72671
   const g=new T.BufferGeometry()
   for(const [name,data,size] of [['position',v,3],['normal',n,3],['uv',uv,2],['color',c,3]])g.setAttribute(name,new T.Float32BufferAttribute(data,size))
   g.setIndex(idx)
   const mat=i<8?facade(i):i===8?roofSurface():partyWall()
   const o=new T.Mesh(g,mat)
   o.name=i===8?'Membrane roofs':i===9?'Solid walls':'Facades '+i
   o.receiveShadow=true;o.castShadow=true;neighborhood.add(o)
 })
 if(contact.length){
   const ctx=canvas(64,64),g=ctx.createRadialGradient(32,32,13,32,32,32)
   g.addColorStop(0,'#080a16bb');g.addColorStop(1,'#080a1600')
   square(ctx,0,0,64,64,g)
   const mat=new T.MeshBasicMaterial({map:map(ctx),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
   const shade=new T.InstancedMesh(new T.PlaneGeometry(),mat,contact.length)
   contact.forEach((m,i)=>shade.setMatrixAt(i,m))
   shade.name='Rooftop contact shadows';neighborhood.add(shade)
 }
 const hardware=new T.MeshStandardMaterial({roughness:.71,metalness:.13})
 for(const [kind,rows] of batches){
   const g=kind==='box'?new T.BoxGeometry():new T.CylinderGeometry(kind==='cap'?0:.5,.5,1,16)
   const mesh=new T.InstancedMesh(g,hardware,rows.length)
   rows.forEach(([matrix,rgb],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,rgb)})
   mesh.name='Architectural details | '+kind
   mesh.receiveShadow=true;mesh.castShadow=true;neighborhood.add(mesh)
 }
 return neighborhood
}

