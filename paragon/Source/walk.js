// In 12F the balcony glazing is built from continuous strips. Split these
// around the second bay from the south, retaining the existing jambs.
function balcony(view) {
 const base=view.group.children[0], high=base.children[0]
 if(!view.stops.some(s=>s.title==='Balcony'))return ()=>{}
 const changes=[]
 for(const g of [base,high]){
   for(const o of [...g.children]){
     if(!o.isMesh||o.scale.x<4.8||Math.abs(o.rotation.y-Math.PI/2)>.001||o.position.y>2.3)continue
     const parts=[]
     for(const [a,b] of [[0,.6],[.8,1]]){
       const part=o.clone()
       part.name='Sliding glass door'
       part.position.z+=o.scale.x*(.5-(a+b)*.5)
       part.scale.x*=b-a
       g.add(part)
       parts.push(part)
     }
     changes.push({o,parts})
   }
 }
 return open=>{
   for(const {o,parts} of changes){
     o.visible=!open
     for(const p of parts)p.visible=open
   }
 }
}

// Project the actual meshes onto a 25 mm grid once. A single furniture mesh
// can contain every chair at the table, so box-testing whole meshes would
// incorrectly close passages. Keep glass, skip the cutaway rim and floor.
function clearance(T,view) {
 const scale=40,w=Math.ceil(view.W*scale)+3,h=Math.ceil(view.D*scale)+3
 const ox=w*.5,oz=h*.5,dist=new Float32Array(w*h).fill(100)
 const {min,max,floor,round}=Math
 dist.fill(0,0,w);dist.fill(0,w*(h-1))
 for(let j=1;j<h-1;j++)dist[j*w]=dist[j*w+w-1]=0
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3()
 // Most triangles cover a couple of texels. For long sloped edges, clip
 // each row to the triangle rather than filling its entire bounding box.
 function tri(){
   if(max(a.y,b.y,c.y)<.225||min(a.y,b.y,c.y)>1.68)return
   const left=max(0,round(min(a.x,b.x,c.x))),right=min(w-1,round(max(a.x,b.x,c.x)))
   const top=max(0,round(min(a.z,b.z,c.z))),bottom=min(h-1,round(max(a.z,b.z,c.z)))
   if(right<left||bottom<top)return
   if(top===bottom&&left===right){dist[top*w+left]=0;return}
   if(right-left<=2||bottom-top<=2){
     for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++)dist[y*w+x]=0
     return
   }
   for(let y=top;y<=bottom;y++){
     let lo=right,hi=left
     for(let k=0;k<3;k++){
       const p=k===0?a:k===1?b:c,q=k===0?b:k===1?c:a
       if(y+.5<min(p.z,q.z)||y-.5>max(p.z,q.z))continue
       const slope=p.z===q.z?0:(q.x-p.x)/(q.z-p.z)
       const x0=p.x+(y-.5-p.z)*slope,x1=p.x+(y+.5-p.z)*slope
       lo=min(lo,max(min(p.x,q.x),min(x0,x1)))
       hi=max(hi,min(max(p.x,q.x),max(x0,x1)))
     }
     dist.fill(0,y*w+max(left,round(lo)),y*w+min(right,round(hi))+1)
   }
 }
 const base=view.group.children[0],rim=base.children[1]
 view.group.updateMatrixWorld(true)
 function scan(o){
   // Instanced trim, fittings and light fixtures sit on existing solids.
   if(o===rim||o.isInstancedMesh||o.name==='Handwoven area rug'||o.name==='Opal linear pendant')return
   if(o.isMesh&&o.visible&&!o.material.isMeshBasicMaterial){
     const geo=o.geometry,p=geo.attributes.position.array,idx=geo.index?.array
     const m=o.matrixWorld.elements
     const read=(v,j)=>{
       const k=3*(idx?idx[j]:j),x=p[k],y=p[k+1],z=p[k+2]
       v.y=m[1]*x+m[5]*y+m[9]*z+m[13]
       v.x=(m[0]*x+m[4]*y+m[8]*z+m[12])*scale+ox
       v.z=(m[2]*x+m[6]*y+m[10]*z+m[14])*scale+oz
     }
     for(let j=0,n=idx?idx.length:p.length/3;j<n;j+=3){
       read(a,j);read(b,j+1);read(c,j+2);tri()
     }
   }
   for(const child of o.children)scan(child)
 }
 scan(base)
 // Two-pass chamfer distance, bilinearly interpolated for smooth sliding.
 for(const step of [1,-1]){
   const up=step*w
   for(let z=step>0?1:h-2;z>0&&z<h-1;z+=step){
     for(let x=step>0?1:w-2;x>0&&x<w-1;x+=step){
       const i=z*w+x,j=i-up
       dist[i]=min(dist[i],1+min(dist[i-step],dist[j]),Math.SQRT2+min(dist[j-1],dist[j+1]))
     }
   }
 }
 return (x,z)=>{
   const X=x*scale+ox,Z=z*scale+oz
   if(X<0||Z<0||X>=w-1||Z>=h-1)return 0
   const i=floor(X),j=floor(Z),k=i+w*j,u=X-i,v=Z-j
   return ((1-v)*((1-u)*dist[k]+u*dist[k+1])+v*((1-u)*dist[k+w]+u*dist[k+w+1]))/scale
 }
}

export function createWalker(T,view){
 const setOpen=balcony(view)
 setOpen(true)
 const free=clearance(T,view)
 setOpen(false)
 const eye=new T.Vector3(),origin=new T.Vector3(),offset=new T.Vector3()
 const radius=.155
 let vx=0,vz=0
 function reset(stop){
   vx=vz=0
   origin.copy(stop.eye);eye.copy(origin)
   // Photographic viewpoints can sit over a chair. Move only those points,
   // searching from the lens outwards to find the nearest valid stance.
   if(free(eye.x,eye.z)<radius){
     search:for(let r=.01;r<=1.25;r+=.01){
       const n=Math.ceil(2*Math.PI*r/.015)
       for(let j=0;j<n;j++){
         const a=2*Math.PI*j/n,x=origin.x+r*Math.sin(a),z=origin.z+r*Math.cos(a)
         if(free(x,z)>=radius){eye.x=x;eye.z=z;break search}
       }
     }
   }
   offset.subVectors(eye,origin)
   return eye
 }
 // Yaw is Three's spherical theta for the forward ray. Time is in seconds.
 function move(right,forward,yaw,dt){
   dt=Math.min(.15,Math.max(0,dt))
   const speed=1.52/Math.max(1,Math.hypot(right,forward)),s=Math.sin(yaw),c=Math.cos(yaw)
   const ax=(forward*s-right*c)*speed,az=(forward*c+right*s)*speed
   const k=right||forward?13:20,t=(1-Math.exp(-dt*k))/k
   const dx=ax*dt+(vx-ax)*t,dz=az*dt+(vz-az)*t
   vx+=(ax-vx)*k*t;vz+=(az-vz)*k*t
   if(!right&&!forward&&Math.hypot(vx,vz)<.008)vx=vz=0
   const steps=Math.ceil(Math.hypot(dx,dz)/.035),x0=eye.x,z0=eye.z
   for(let j=0;j<steps;j++){
     let x=eye.x+dx/steps,z=eye.z+dz/steps
     for(let pass=0;pass<4;pass++){
       const lack=radius-free(x,z)
       if(lack<=0)break
       const nx=free(x+.02,z)-free(x-.02,z),nz=free(x,z+.02)-free(x,z-.02)
       const norm=Math.hypot(nx,nz)
       if(norm<.0001)break
       x+=nx*lack/norm;z+=nz*lack/norm
     }
     if(free(x,z)>=radius-.0001){eye.x=x;eye.z=z}
   }
   offset.subVectors(eye,origin)
   return Math.abs(eye.x-x0)+Math.abs(eye.z-z0)>1e-6
 }
 return {eye,offset,reset,move,setOpen}
}
