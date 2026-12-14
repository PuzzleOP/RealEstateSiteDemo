import {treeSites,streets} from './ground-data.js'
export function streetscape(T,parent){
 let seed=36191
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const pick=a=>a[Math.floor(rand()*a.length)]
 const V=(...a)=>new T.Vector3(...a)
 const cube=new T.BoxGeometry(),trunk=new T.CylinderGeometry(.78,1,1,7)
 const solid=new T.MeshStandardMaterial({roughness:.68}),lit=new T.MeshBasicMaterial(),parts=new Map()
 function add(g,m,x,y,z,w,h,d,a,col,rx=0){
  let list=parts.get(g.uuid+m.uuid)
  if(!list){list={g,m,matrices:[],colors:[]};parts.set(g.uuid+m.uuid,list)}
  list.matrices.push(new T.Matrix4().makeRotationFromEuler(new T.Euler(rx,a,0,'YXZ')).scale(V(w,h,d)).setPosition(x,y,z))
  list.colors.push(new T.Color(col))
 }
 const box=(...args)=>add(cube,solid,...args)
 const card=new T.PlaneGeometry()
 const tex=paint=>{let c=document.createElement('canvas');c.width=c.height=384;paint(c.getContext('2d'));const m=new T.CanvasTexture(c);m.colorSpace=T.SRGBColorSpace;return m}
 const leaf=tex(c=>{
  let clouds=[]
  for(let j=0;j<119;j++){
   let a=rand()*Math.PI*2,d=Math.sqrt(rand())*144,x=192+d*Math.cos(a),y=190+d*Math.sin(a),l=rand()*.55+(192-y)/530
   clouds.push([x,y,l])
  }
  for(let [x,y,l] of clouds.sort((a,b)=>a[2]-b[2]))for(let j=0;j<128;j++){
    let a=rand()*Math.PI*2,r=Math.sqrt(rand())*34,t=y+r*Math.sin(a)
    c.fillStyle='hsl('+(72+rand()*29)+',32%,'+(Math.min(61,Math.max(12,15+l*32+(y-t)*.31+rand()*16)))+'%)'
    c.beginPath();c.ellipse(x+r*Math.cos(a),t,1+rand()*4,2+rand()*6,a,0,Math.PI*2);c.fill()
  }
 })
 const fol=new T.MeshStandardMaterial({map:leaf,side:T.DoubleSide,alphaTest:.43,roughness:1})
 const bloom=new T.MeshBasicMaterial({map:tex(c=>{let g=c.createRadialGradient(192,192,0,192,192,192);g.addColorStop(0,'#fff9df');g.addColorStop(.36,'#ffb05a78');g.addColorStop(1,'#ff974500');c.fillStyle=g;c.fillRect(0,0,384,384)}),transparent:true,opacity:.41,blending:T.AdditiveBlending,side:T.DoubleSide,depthWrite:false})
 let positions=[...treeSites]
 for(let i=0;i<11;i++)if(i!==6)positions.push([-20.95+i*5.43,-45.85])
 for(let i=0;i<5;i++)positions.push([41.3,-37.2+i*6])
 for(let [x,z] of positions){
   let d=Math.hypot(x,z),row=z===-45.85,h=row?4.4+rand()*.94:5.2+rand()*5.8,w=h*(.57+rand()*.38)
   let color=pick([0xbbc79b,0xc4cfb5,0xf8e697,0x9db887,0xc8d397,0x94b2a1]),a=rand()*Math.PI
   if(d<390)add(trunk,solid,x,h*.25,z,.145,h*.58,.145,0,0x56453b)
   for(let j=0;j<(d<330?3:2);j++)add(card,fol,x,h*.689,z,w,h*.718,1,a+j*(d<330?1.047:1.57),color,j%2?.22:-.2)
   if(d<620)add(card,fol,x,h*.803,z,w*.97,w*.97,1,a,0xe3edc5,-Math.PI/2)
 }
 const ends=streets.flatMap(s=>[s.p[0],s.p[s.p.length-1]])
 const free=(x,z)=>!ends.some(([u,v])=>(u-x)**2+(v-z)**2<120)
 for(let {w,p,oneway} of streets){
   if(w<6)continue
   for(let i=1;i<p.length;i++){
     let [x,z]=p[i-1],[u,v]=p[i],l=Math.hypot(u-x,v-z)
     if(l<4||Math.hypot(x,z)>460)continue
     let c=(u-x)/l,s=(v-z)/l,a=Math.atan2(-s,c)
     for(let side of [-1,1]){
      const offset=(t,o)=>[x+c*t-o*s*side,z+s*t+o*c*side]
      for(let t=5+rand()*8;t<l-2;t+=26+rand()*11){
       let [x1,z1]=offset(t,w/2+.76)
       if(!free(x1,z1))continue
       add(trunk,solid,x1,3.53,z1,.084,7.06,.084,a,0x404855)
       let [X,Z]=offset(t,w/2-.3)
       box(X,6.97,Z,.12,.12,2.22,a,0x495562)
       ;[X,Z]=offset(t,w/2-1.28)
       add(cube,lit,X,6.91,Z,.34,.17,.83,a,0xffdda4)
       add(card,bloom,X,-.052,Z,8.6,8.6,1,a,0xffba69,-Math.PI/2)
      }
      for(let t=3+rand()*1.8;t<l-2.7;t+=5.4+rand()*2.7){
       let [U,V]=offset(t,w/2-1.23),d=Math.hypot(U,V)
       if(d>275||!free(U,V)||rand()>.65)continue
       let f=side===1||oneway?1:-1
       let color=pick([0x38424b,0xc9c8c5,0x2d2f38,0x93969c,0x802c30,0xb5aea6,0x263448,0xe0ded9,0x48484c])
       const car=(t,y,m,L,h,W,col,mat=solid)=>add(cube,mat,U+f*(t*c-m*s),y,V+f*(t*s+m*c),L,h,W,a,col)
       car(0,.508,0,4.37,.64,1.77,color);car(-.145,1.016,0,2.64,.5,1.62,0x243141);car(-.2,1.301,0,2.41,.102,1.59,color)
       if(d<140){
        for(let b of [-1,1]){
         car(1.37*b,.21,0,.61,.56,1.84,0x1b1d21)
         car(-.24,1,b*.816,.102,.48,.041,color)
         car(2.19,.641,b*.64,.046,.13,.348,0xffeac6,lit)
         car(-2.19,.64,b*.66,.042,.16,.32,0xba3d32,lit)
        }
       }
      }
     }
   }
 }
 for(const {g,m,matrices,colors} of parts.values()){
   let o=new T.InstancedMesh(g,m,matrices.length)
   matrices.forEach((b,i)=>{o.setMatrixAt(i,b);o.setColorAt(i,colors[i])})
   o.receiveShadow=o.castShadow=m===solid||m===fol;parent.add(o)
 }
}
