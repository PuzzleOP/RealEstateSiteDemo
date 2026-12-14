import {skyline} from './horizon-data.js'
// Roof envelopes and positions sourced from NYC's BUILDING layer. Detail is illustrative.
export function horizon(T,group,dusk){
 // Floor-aligned bays with correlated occupancy. Mipmaps keep the strips of
 // warm light legible as the camera crosses the waterfront at a distance.
 function rng(seed){
   return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 }
 const {min,max,cos,sin,round,floor,hypot}=Math
 const size=48
 function skin(style){
   const rand=rng(25123+style*31),pick=list=>list[floor(rand()*list.length)]
   const cv=document.createElement('canvas');cv.width=cv.height=16*size
   const ctx=cv.getContext('2d')
   const fill=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h)}
   const office=style===0,stone=style===1,brick=style===2
   const wall=['#292e3a','#897d72','#644c49','#2b303d'][style]
   const shade=['#161f30','#514b4d','#422f32','#151e2e'][style]
   const dark=office?['#455775','#3b4a62','#435266','#53637b']:['#29374b','#354055','#293040','#424c60']
   const warm=['#eeac6a','#ffc789','#dea775','#f4c8a0','#bc8059','#e0b68f']
   const cool=['#bbccdc','#a2aec9','#cfcece','#979eae']
   fill(0,0,cv.width,cv.height,wall)
   for(let j=0;j<size;j++){
     const y=j*16,mechanical=office&&j%19===5
     const occupancy=mechanical?0:office?.04+rand()**2*.49:.075+rand()*.175
     let end=0,lit,hue,base
     fill(0,y,cv.width,2,shade)
     fill(0,y+2,cv.width,1,office?'#67778c':'#ab968146')
     if(mechanical){
       for(let v=3;v<16;v+=3)fill(0,y+v,cv.width,2,'#535860')
       continue
     }
     for(let i=0;i<size;i++){
       const x=i*16
       if(i>=end){
         end=i+1+floor(rand()*(office?6:2.7))
         lit=rand()<occupancy
         hue=pick(lit?rand()<(office?.38:.095)?cool:warm:dark)
         base=rand()
       }
       const u=stone?3:brick?4:1,v=brick?4:3,w=16-u*2,h=brick?9:12
       if(stone||brick){
         fill(x,y,2,16,shade)
         fill(x+2,y,1,16,stone?'#ae9f91':'#956551')
         fill(x+u-1,y+v-1,w+2,h+2,'#222431')
         fill(x+u-1,y+v+h,w+2,1,stone?'#a89a89':'#987c65')
       }
       fill(x+u,y+v,w,h,hue)
       fill(x+u,y+v,w,h*.27,lit?'#fff4cb5c':'#9bb1d243')
       fill(x+u,y+v+h-3,w,3,lit?'#35262eb3':'#1d26358c')
       if(rand()<.48)fill(x+u,y+v,w*(base*.4+.11),h,lit?'#472d3185':'#141e355c')
       if(!brick)fill(x+8,y+v,1,h,office?'#101c2f98':'#191f2999')
       if(!office&&rand()<.34)fill(x+u,y+v,w,2+rand()*3,'#68647183')
       if(office||style===3)fill(x,y,1,16,i%4?'#101827':'#83848c')
     }
   }
   const map=new T.CanvasTexture(cv);map.wrapS=map.wrapT=T.RepeatWrapping
   map.colorSpace=T.SRGBColorSpace;map.anisotropy=2
   return new T.MeshBasicMaterial({map,vertexColors:true})
 }
 const materials=[0,1,2,3].map(skin)
 materials.push(new T.MeshBasicMaterial({vertexColors:true}))
 const P=[],UV=[],C=[],lists=materials.map(()=>[])
 // Keep the original sequence for the massing used in the opening image.
 const mass=rng(93813)
 for(let n=0;n<128*128;n++)mass()
 const roof=[.080,.087,.108],mech=[.102,.102,.117],coping=[.212,.181,.161]
 for(let [x,z,w,d,h,a,id] of skyline){
   a/=100
   const rand=rng(id^154812),t=cos(a),s=sin(a),dist=hypot(x,z)
   const style=h>130?(rand()<.63?0:rand()<.72?1:3):
     h>54?(rand()<.48?3:rand()<.46?0:1):rand()<.67?2:1
   const tint=[[.84,.93,1],[.68,.74,.82],[1.07,.89,.77],[.71,.79,.92],[1.24,1.19,1.22]][floor(mass()*5)]
   const floorH=[3.96,3.54,3.1,3.25][style],bay=[2.7,3.34,3.15,3.47][style]
   const phase=floor(rand()*size),face=rand()*.38+.72
   const pt=(m,n)=>[x+t*m-s*n,z+t*n+s*m]
   function box(width,depth,base,peak,paint=null,dx=0,dz=0){
     const left=dx-width/2,right=dx+width/2,back=dz-depth/2,front=dz+depth/2
     const poly=[pt(left,back),pt(left,front),pt(right,front),pt(right,back)]
     const idx=lists[paint?4:style],floors=max(1,round((peak-base)/floorH))
     if(!paint){mass();mass()}
     const v=(phase+round(base/floorH))/size
     for(let j=0;j<4;j++){
       const [X,Z]=poly[j],[U,V]=poly[(j+1)%4],k=P.length/3,L=j%2?width:depth
       P.push(X,base,Z,U,base,V,U,peak,V,X,peak,Z)
       // The more sky a face sees, the brighter and warmer its upper glass.
       const nx=(Z-V)/L,nz=(U-X)/L
       const key=max(0,-.86*nx-.51*nz)
       const light=(.56+.64*key+.18*max(0,nz))*(paint?1:face)
       const c=paint||tint,glow=paint?0:key*(style===0||style===3?.54:.19)
       const lower=paint?.8:.43+min(.49,max(0,base)/160)
       const upper=paint?1:.83+min(.50,peak/235)
       for(let l=0;l<4;l++){
         const high=l>1,f=light*(high?upper:lower)
         C.push(c[0]*f*(high?1+glow:.92),c[1]*f,c[2]*f*(high?1.12-glow*.33:1.12))
       }
       const u=floor(rand()*size)/size,u1=u+max(1,round(L/bay))/size,v1=v+floors/size
       UV.push(u,v,u1,v,u1,v1,u,v1)
       idx.push(k,k+1,k+2,k,k+2,k+3)
     }
     // Independent flat roofs keep window textures off horizontal surfaces.
     const top=P.length/3
     for(const [X,Z] of poly){P.push(X,peak,Z);UV.push(0,0);C.push(...roof)}
     lists[4].push(top,top+1,top+2,top,top+2,top+3)
   }
   const setback=id===1015862||id===1036156||id===1090825
   if(setback){
     const empire=id===1015862,ratio=empire?.24:.34
     box(w,d,-5,h*ratio)
     box(w*.67,d*.8,h*ratio,h*.58)
     box(w*(empire?.42:.55),d*.61,h*.58,h*.83)
     for(let j=0;j<6;j++){
       const a=(empire?.35:.52)*w*(1-.138*j),b=d*.49*(1-.128*j),y=h*(.83+.025*j)
       mass();mass()
       box(a,b,y,y+.025*h-1,[.64,.44,.27])
       box(a,b,y+.025*h-1,y+.025*h,[1,.76,.43])
     }
     mass();mass()
     box(4,4,h*.98,h+(empire?63:id===1036156?34:5),[.57,.47,.40])
   }else{
     const tower=h>70&&min(w,d)>21&&w*d>1000&&id!==1083875
     const k=tower?min(1,max(.39,Math.sqrt(1570/(w*d)))):1
     const W=w*k,D=d*k
     if(tower)box(w,d,-6,h*.29)
     const rim=h>140||dist<1520&&h>44
     box(W,D,tower?h*.29:-6,rim?h-1:h)
     if(rim)box(W+.22,D+.22,h-1,h,rand()<.21?[.56,.345,.19]:coping)
     if(tower&&mass()<.71){
       const top=h+mass()*6
       mass();mass()
       box(W*.56,D*.57,h,top,mech)
       if(h>180){
         box(W*.3,D*.26,top,top+2+rand()*3,mech,-W*.08,D*.08)
         if(rand()<.38)box(.88,.88,top,top+8+rand()*11,mech,W*.16,-D*.16)
       }
     }else if(rim&&min(W,D)>9){
       box(W*.35,D*.27,h,h+2+rand()*2,mech,W*.13,-D*.14)
     }
   }
 }
 const g=new T.BufferGeometry(),idx=[]
 for(const [key,data,size] of [['position',P,3],['color',C,3],['uv',UV,2]])g.setAttribute(key,new T.Float32BufferAttribute(data,size))
 lists.forEach((list,i)=>{
   g.addGroup(idx.length,list.length,i)
   for(const n of list)idx.push(n)
 })
 g.setIndex(idx)
 const skylineMesh=new T.Mesh(g,materials)
 skylineMesh.name='NYC • Distant roof envelopes';group.add(skylineMesh)
 const skyTex=new T.Texture(dusk);skyTex.colorSpace=T.SRGBColorSpace;skyTex.needsUpdate=true
 if(!dusk.complete)dusk.addEventListener('load',()=>skyTex.needsUpdate=true,{once:true})
 const deck=new T.Mesh(new T.PlaneGeometry(10500,10500),new T.MeshBasicMaterial({color:0x4c5160}));deck.rotation.x=-Math.PI/2;deck.position.y=-3.5;group.add(deck)
 const skyMat=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,uniforms:{dusk:{value:skyTex}},
 vertexShader:'varying vec3 ray; void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:`uniform sampler2D dusk;varying vec3 ray;
 void main(){
  vec3 n=normalize(ray);
  float u=abs(fract(atan(n.z,-n.x)*.63661977+.36)*2.-1.);
  vec3 c=texture2D(dusk,vec2(u,clamp(n.y*2.35+.031,0.,1.))).rgb;
  c=mix(c,vec3(.027,.063,.138),smoothstep(.38,.77,n.y));
  c=mix(vec3(.173,.202,.244),c,smoothstep(-.053,.013,n.y));
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
 }`})
 const sky=new T.Mesh(new T.SphereGeometry(6050,56,30),skyMat)
 sky.name='Sky • Dusk';sky.renderOrder=-99;group.add(sky)
 return {sky,skylineMesh}
}

