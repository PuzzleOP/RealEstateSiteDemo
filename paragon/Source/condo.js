// Residential furniture, metres. The front of every assembly faces local +Z.
// Kitchen and sofa have their origins at the rear. Other origins are central.
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

let shared
export function condo(T,base){
 const {PI,sin,cos,min,max,abs,pow}=Math,R=PI/2,S=[-1,1],V=(...p)=>new T.Vector3(...p)
 const clamp=(q,l,h)=>max(l,min(q,h))
 function palette(){
   let seed=53117
   const rnd=()=>((seed=Math.imul(seed,48271)>>>0)/4294967296)
   function textile(kind,n=256){
     const cv=document.createElement('canvas');cv.width=cv.height=n
     const c=cv.getContext('2d'),pixels=c.createImageData(n,n)
     for(let j=0;j<n;j++)for(let i=0;i<n;i++){
       const k=(i+j*n)*4,u=i+.022*j+3.5*sin(j*.02+i*.03)+.86*cos(j*.08+i*.18)
       const v=abs(sin(.026*i+.037*j+.76*sin(.067*i+.035*j)+.12*sin(.155*j)+.059*sin(.375*i-.451*j)+.051*rnd()))
       let q=kind===0?221+10*sin(u*.49)+13*sin(.17*u)+10*sin(2.2*u)+13*rnd()-31*pow(abs(cos(.37*u)),23):
            kind===1?244+9*rnd()-52*pow(1-v,15)-10*pow(1-v,3)-13*pow(v,9):
            kind===2?223+16*rnd()+9*(j%2)+6*(i%2)+6*sin(.15*i)*cos(.27*j)+5*sin(.41*j+.015*i)+4*cos(i*.762)+6*sin((i+2*j)*1.08):
            kind===3?215+20*rnd()+8*sin(i*.12)+4*(i%3)+7*(j%3)-18*pow(abs(cos(j*.045)),9)-19*pow(abs(sin(i*.031+j*.006)),9)+16*cos(j*1.46+sin(i*.82)):
            kind===4?130+50*cos(i*.04+1.2)+50*i/n+15*rnd():255*pow(max(0,1-((i/n-.5)**2+(j/n-.5)**2)*4),1.6)
       const t=kind===1?(255-q)*.22:0
       pixels.data[k]=kind===5?255:q+t
       pixels.data[k+1]=kind===5?255:q
       pixels.data[k+2]=kind===5?255:q-t
       pixels.data[k+3]=kind===5?q:255
     }
     c.putImageData(pixels,0,0)
     const tex=new T.CanvasTexture(cv);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4
     return tex
   }
   const oak=textile(0),stone=textile(1,512),linen=textile(2),gleam=textile(4),sisal=textile(3,512)
   const relief=map=>{const t=map.clone();t.colorSpace=T.NoColorSpace;return t}
   const weave=relief(linen),pile=relief(sisal)
   function mat(color,map=null,roughness=.66,metalness=0){
     const material=new T.MeshStandardMaterial({color,map,roughness,metalness,side:T.DoubleSide})
     if(map===oak)material.name='walnut'
     if(map===stone)material.name='stone'
     if(map===linen){material.bumpMap=weave;material.bumpScale=.0016}
     if(map===sisal){material.bumpMap=pile;material.bumpScale=.007}
     return material
   }
   const light=new T.MeshBasicMaterial({color:0xffedc4})
   const shadow=new T.MeshBasicMaterial({map:textile(5,128),color:0x362116,transparent:true,opacity:.49,depthWrite:false})
   return {
     pale:mat(0xe2c9a7,oak),oak:mat(0xcaa887,oak),smoke:mat(0x85604c,oak),wood:mat(0x69452f,oak),dark:mat(0x3b2e2a),
     cream:mat(0xf2ede3),stone:mat(0xfff6e9,stone,.32),travertine:mat(0xe5cfb3,stone,.42),
     brass:mat(0xd3ab72,null,.33,.41),steel:mat(0xb3b8b9,null,.26,.37),graphite:mat(0x292a29,null,.38,.17),
     enamel:mat(0xb2b8a8,null,.3,.05),bowl:mat(0x898b89,gleam,.28,.34),bronze:mat(0x96724b,null,.31,.31),
     glass:mat(0x545860,gleam,.17,.10),ceramic:mat(0xfffaf1,null,.24),candle:mat(0xeadbc7),
     linen:mat(0xfff8eb,linen,.86),taupe:mat(0xc6b8a6,linen,.87),flax:mat(0xe6d8bf,linen,.83),
     fern:mat(0x747857,linen),clay:mat(0xb47c65,linen),tan:mat(0xa4a363,linen),charcoal:mat(0x4c5352,linen),
     sisal:mat(0xe2d3bd,sisal),green:mat(0x486050),olive:mat(0x808451),fruit:mat(0xe6ad4b),light,shadow}
 }
 const m=shared??=palette()
 let root,buckets,basis
 function start(name,x,z,a){
   root=new T.Group();root.name=name;root.position.set(x,0,z);root.rotation.y=a;base.add(root);buckets=new Map();basis=null
 }
 function sub(x,z,a,fn){
   const prior=basis
   basis=new T.Matrix4().makeRotationY(a).setPosition(x,0,z)
   if(prior)basis.premultiply(prior)
   fn();basis=prior
 }
 function put(g,mat,x,y,z,rx=0,ry=0,rz=0){
   if(rx)g.rotateX(rx);if(ry)g.rotateY(ry);if(rz)g.rotateZ(rz)
   g.translate(x,y,z)
   if(basis)g.applyMatrix4(basis)
   g.clearGroups()
   if(!buckets.has(mat))buckets.set(mat,[])
   buckets.get(mat).push(g.index?g.toNonIndexed():g)
 }
 function end(){
   for(const [mat,geos] of buckets){
     const object=new T.Mesh(geos.length===1?geos[0]:mergeGeometries(geos,false),mat)
     object.castShadow=object.receiveShadow=!mat.isMeshBasicMaterial
     root.add(object)
   }
   buckets=null
   return root
 }
 const box=(mat,x,y,z,w,h,d,r=0,rx=0,ry=0,rz=0)=>put(r?new RoundedBoxGeometry(w,h,d,r>.04?2:1,r):new T.BoxGeometry(w,h,d),mat,x,y,z,rx,ry,rz)
 const cyl=(mat,x,y,z,r,h,r2=r,n=20,rx=0)=>put(new T.CylinderGeometry(r,r2,h,n),mat,x,y,z,rx)
 const oval=(mat,x,y,z,w,h,d,n=38)=>put(new T.CylinderGeometry(.5,.5,h,n).scale(w,1,d),mat,x,y,z)
 const ball=(mat,x,y,z,w,h,d,turn=0,tilt=0)=>put(new T.SphereGeometry(1,12,7).scale(w,h,d),mat,x,y,z,tilt,turn)
 const shadow=(x,z,w,d,y=.024)=>put(new T.PlaneGeometry(w,d),m.shadow,x,y,z,-R)
 const ring=(mat,x,y,z,r,t=.005,n=24)=>put(new T.TorusGeometry(r,t,5,n),mat,x,y,z,R)
 function rod(mat,a,b,r=.011,n=8){
   const v=V(...b).sub(V(...a)),len=v.length(),q=new T.Quaternion().setFromUnitVectors(V(0,1,0),v.normalize())
   put(new T.CylinderGeometry(r,r,len,n).applyQuaternion(q),mat,...V(...a).lerp(V(...b),.5).toArray())
 }
 function tube(mat,points,r=.012,steps=24){
   put(new T.TubeGeometry(new T.CatmullRomCurve3(points.map(p=>V(...p))),steps,r,8,false),mat,0,0,0)
 }
 function vase(x,y,z,k=1){
   const profile=[[.001,0],[.074,0],[.089,.024],[.095,.104],[.069,.153],[.037,.168],[.035,.215],[.029,.218],[.028,.194]]
   put(new T.LatheGeometry(profile.map(([w,h])=>new T.Vector2(w*k,h*k)),24),m.ceramic,x,y,z)
   cyl(m.dark,x,y+.194*k,z,.027*k,.003)
   for(let i=0;i<5;i++){
     let a=i*2.4,xx=x+cos(a)*.092*k,zz=z+sin(a)*.092*k,yy=y+(.32+.034*i)*k
     rod(m.olive,[x,y+.208*k,z],[xx,yy,zz],.003*k,5)
     ball(i%2?m.green:m.olive,xx,yy,zz,.021*k,.072*k,.013*k,R-a,.84)
     ball(i%2?m.olive:m.green,xx-.034*k*cos(a),yy-.047*k,zz-.034*k*sin(a),.012*k,.05*k,.025*k,-a,.63)
   }
 }
 function bowl(x,y,z){
   const section=[[.001,0],[.087,.003],[.158,.053],[.172,.09],[.162,.092],[.124,.047],[.003,.019]]
   put(new T.LatheGeometry(section.map(p=>new T.Vector2(...p)),26),m.dark,x,y,z)
   for(let i=0;i<6;i++)ball(i%3?m.fruit:m.olive,x+.082*cos(i*PI/3),y+.079,z+.082*sin(i*PI/3),.041,.041,.05,i)
   ball(m.fruit,x,y+.111,z,.05,.043,.044)
 }
 // The continuous slab and undermount bowl share one opening. Use the full
 // slab for texture coordinates so veins meet across both sides of the sink.
 function slab(cx,cz,w,d,y,h,x,z,sw){
   if(!sw){box(m.stone,cx,y,cz,w,h,d,.005);return}
   const outline=(p,x,y,a,b,r)=>{
     p.moveTo(x-a+r,y-b)
     p.lineTo(x+a-r,y-b);p.quadraticCurveTo(x+a,y-b,x+a,y-b+r)
     p.lineTo(x+a,y+b-r);p.quadraticCurveTo(x+a,y+b,x+a-r,y+b)
     p.lineTo(x-a+r,y+b);p.quadraticCurveTo(x-a,y+b,x-a,y+b-r)
     p.lineTo(x-a,y-b+r);p.quadraticCurveTo(x-a,y-b,x-a+r,y-b)
   }
   const shape=new T.Shape(),cut=new T.Path()
   outline(shape,0,0,w/2-.003,d/2-.003,.004)
   outline(cut,x-cx,cz-z,sw*.5,.196,.032);shape.holes.push(cut)
   const g=new T.ExtrudeGeometry(shape,{depth:h-.006,bevelThickness:.003,bevelSize:.003,bevelSegments:2,curveSegments:4})
   const p=g.attributes.position,uv=g.attributes.uv,n=g.attributes.normal
   for(let i=0;i<p.count;i++){
     if(abs(n.getZ(i))>.5)uv.setXY(i,p.getX(i)/w+.5,p.getY(i)/d+.5)
     else uv.setXY(i,abs(n.getX(i))>.5?p.getY(i)/d+.5:p.getX(i)/w+.5,p.getZ(i)/d+.4)
   }
   put(g,m.stone,cx,y-h*.5+.003,cz,-R)
   basin(x,z,sw)
 }
 function basin(x,z,w=.58){
   // A pressed metal bowl with a curved return, recessed drain and strainer.
   const faces=[],uv=[]
   const loop=(y,inset)=>{
     const q=[],r=.032
     for(let j=0;j<4;j++)for(let k=0;k<=6;k++){
       const a=(j+k/6)*R
       q.push([(j===0||j===3?1:-1)*(w/2-r-inset)+r*cos(a),y,(j<2?1:-1)*(.196-r-inset)+r*sin(a)])
     }
     return q
   }
   let t=loop(.884,0)
   for(const [height,margin] of [[.751,.008],[.74,.012],[.729,.023],[.725,.035]]){
     let l=loop(height,margin)
     for(let j=0;j<t.length;j++){
       const k=(j+1)%t.length
       faces.push(...t[j],...l[j],...t[k],...t[k],...l[j],...l[k])
       const a=j*4/t.length,b=(j+1)*4/t.length
       uv.push(a,1,a,0,b,1,b,1,a,0,b,0)
     }
     t=l
   }
   const g=new T.BufferGeometry()
   g.setAttribute('position',new T.Float32BufferAttribute(faces,3))
   g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals()
   put(g,m.bowl,x,0,z)
   box(m.bowl,x,.72,z,w-.029,.011,.362,.005)
   cyl(m.steel,x,.727,z-.045,.052,.005)
   cyl(m.graphite,x,.73,z-.045,.044,.003)
   cyl(m.steel,x,.732,z-.045,.019,.004)
   for(let i=0;i<10;i++){
     const a=i*PI*.2
     box(m.steel,x+.031*cos(a),.732,z-.045+.031*sin(a),.027,.002,.004,0,0,-a)
   }
   cyl(m.brass,x,.92,z-.252,.031,.009)
   cyl(m.brass,x,.966,z-.252,.02,.105)
   tube(m.brass,[[x,.976,z-.252],[x,1.174,z-.252],[x,1.228,z-.233],[x,1.245,z-.17],[x,1.231,z-.102],[x,1.196,z-.085],[x,1.15,z-.085]],.012)
   cyl(m.brass,x,1.142,z-.085,.017,.041)
   cyl(m.bronze,x,1.156,z-.085,.0176,.003)
   cyl(m.graphite,x,1.12,z-.085,.011,.003)
   rod(m.brass,[x+.009,.974,z-.252],[x+.052,1.009,z-.252],.008)
   const sx=x-w*.345
   shadow(sx,z-.247,.159,.137,.919)
   cyl(m.enamel,sx,.985,z-.247,.034,.136,.037,24)
   cyl(m.bronze,sx,1.062,z-.247,.018,.021)
   cyl(m.brass,sx,1.085,z-.247,.006,.03)
   box(m.brass,sx,1.1,z-.233,.016,.01,.049,.004)
 }
 function hob(x,w=.62,wall=false){
   box(m.graphite,x,.919,.339,w,.018,.505,.006)
   for(let s of S)for(let t of S){
     const u=x+s*w*.236,z=.337+t*.111,r=min(w*.166,s===t?.092:.074)
     ring(m.steel,u,.93,z,r,.0024,26);ring(m.glass,u,.929,z,r*.8,.0022,20)
   }
   for(let j=-2;j<=2;j++)box(m.steel,x+.035*j,.929,.568,.015,.0025,.003)
   if(wall)return
   box(m.graphite,x,.463,.616,w-.003,.718,.038,.005)
   box(m.glass,x,.413,.639,w-.097,.437,.011,.005)
   box(m.steel,x,.77,.638,w-.01,.102,.011)
   box(m.graphite,x,.77,.645,.167,.059,.006)
   for(let s of S){
     cyl(m.steel,x+s*w*.335,.77,.659,.033,.026,.033,16,R)
     rod(m.steel,[x+w*.353*s,.651,.639],[x+w*.353*s,.651,.683],.012)
   }
   rod(m.steel,[x-w*.416,.651,.683],[x+w*.416,.651,.683],.015)
 }
 function kitchen(x,z,a=0,w=3.6,opts={}){
   start('Oak and marble kitchen',x,z,a)
   const fridge=opts.fridge===false||w<1.72?0:min(.79,w*.242)
   const column=fridge&&opts.upper!==false&&opts.range!==false&&w>=2.71?min(.736,w*.214):0
   const u=w-fridge-column,c=(column-fridge)*.5
   const oven=opts.range===false||u<.78?0:min(.689,u*.40)
   const sink=opts.sink===false||u<.72?0:min(.62,u*.363)
   shadow(0,.358,w*1.3,.96)
   if(fridge){
     let p=w*.5-fridge*.5
     box(m.dark,p,1.254,.297,fridge-.005,2.5,.594)
     for(let i=0;i<3;i++){
       const Y=[.089,.695,2.066,2.51]
       box(m.pale,p,(Y[i]+Y[i+1])*.5,.612,fridge-.009,Y[i+1]-Y[i]-.009,.046,.006)
     }
     box(m.brass,p-fridge*.387,1.255,.651,.017,.874,.032,.005)
     box(m.brass,p,.629,.651,fridge*.706,.018,.032,.005)
   }
   if(column){
     const p=(column-w)*.5
     box(m.dark,p,1.25,.297,column-.005,2.5,.594)
     box(m.pale,p,.495,.612,column-.008,.798,.047,.005)
     for(let s of S)box(m.pale,p+s*column*.25,2.047,.612,column*.5-.006,.909,.047,.005)
     box(m.steel,p,1.244,.613,column-.007,.68,.046,.008)
     box(m.graphite,p,1.192,.641,column-.083,.458,.012,.004)
     box(m.glass,p,1.169,.651,column-.163,.361,.012,.005)
     box(m.graphite,p,1.515,.645,column-.122,.097,.017)
     for(let s of S)rod(m.steel,[p+s*column*.395,1.398,.647],[p+s*column*.395,1.398,.691],.012)
     rod(m.steel,[p-column*.457,1.398,.691],[p+column*.457,1.398,.691],.014)
     box(m.pale,c,2.491,.29,u,.044,.58)
   }
   box(m.dark,c,.076,.302,u-.01,.152,.508)
   box(m.wood,c,.405,.298,u-.01,.604,.576)
   const op=c+u*.225,sp=c+(oven?-.215:0)*u
   for(const [l,r] of sink?[[c-u/2,sp-sink/2-.007],[sp+sink/2+.007,c+u/2]]:[[c-u/2,c+u/2]]){
     if(r>l+.01)box(m.wood,(l+r)*.5,.788,.298,r-l-.009,.164,.576)
   }
   slab(c,.325,u,.65,.892,.045,sp,.36,sink)
   if(oven)hob(op,oven,!!column)
   const run=(l,r)=>{
     let dx=r-l
     if(dx<.02)return
     let n=Math.ceil(dx/.626)
     for(let j=0;j<n;j++){
       const xx=l+(j+.5)*dx/n,dd=dx/n
       let washer=dd>.47&&abs(xx-sp)>.18&&j===0&&dx>1.04
       if(washer){
         box(m.smoke,xx,.486,.6,dd-.008,.75,.058,.004)
         box(m.brass,xx,.785,.637,dd*.72,.015,.028)
       }else{
         const Y=abs(xx-sp)<.49&&sink?[.112,.858]:[.112,.414,.665,.858]
         for(let k=1;k<Y.length;k++){
           box(m.oak,xx,(Y[k]+Y[k-1])*.5,.602,dd-.008,Y[k]-Y[k-1]-.009,.053,.004)
           if(dd>.12)box(m.brass,xx,Y[k]-.036,.638,min(.24,dd*.6),.011,.024)
         }
       }
     }
   }
   if(column)run(c-u/2,c+u/2)
   else run(c-u/2,oven?op-oven*.5:c+u*.5)
   if(oven&&!column)run(op+oven*.5,c+u*.5)
   if(opts.upper!==false){
     box(m.stone,c,1.235,.029,u,.64,.058)
     for(let side of S){
       const xx=c+side*(u*.5-.094)
       box(m.cream,xx,1.108,.063,.075,.119,.009,.003)
       for(const yy of [1.086,1.131]){
         for(const k of S)box(m.dark,xx+k*.008,yy,.068,.003,.009,.003)
         cyl(m.dark,xx,yy-.012,.069,.0024,.002,.0024,8,R)
       }
     }
     box(m.dark,c,2.024,.166,u,.965,.328)
     const count=Math.ceil(u/.53)
     for(let i=0;i<count;i++){
       const xx=c+(i+.5-count/2)*u/count
       box(m.cream,xx,2.026,.344,u/count-.007,.957,.046,.006)
     }
     box(m.light,c,1.536,.314,u-.095,.012,.017)
     box(m.bronze,c,1.542,.351,u-.009,.012,.015)
     if(oven){
       box(m.steel,op,1.526,.243,oven,.032,.413)
       box(m.dark,op,1.506,.243,oven*.69,.018,.22)
       for(let j=-6;j<=6;j++)box(m.steel,op,1.495,.243+j*.015,oven*.636,.006,.005)
       for(const side of S)cyl(m.light,op+side*oven*.405,1.507,.32,.021,.006,.021,16)
     }
   }
   if(u>1.8){
     const bx=c-u*.5+.158
     if(opts.upper!==false){
       box(m.oak,bx,1.117,.121,.243,.398,.023,.011,-.12)
       box(m.oak,bx,1.346,.094,.076,.093,.021,.01,-.12)
       box(m.wood,bx+.077,1.073,.162,.211,.302,.014,.007,-.174)
     }
     for(let j=0;j<(sink?1:2);j++){
       const r=bx-.07+j*.1,h=.161-j*.055
       shadow(r,.265,.17,.171,.9155)
       cyl(j?m.candle:m.cream,r,.916+h*.5,.265,.044,h)
       cyl(m.smoke,r,.925+h,.265,.045,.018)
     }
   }
   if(u>2.49)vase(c+u*.5-.135,.916,.19,.67)
   // Cast-iron casserole on the rear induction zone of the larger kitchens.
   if(oven>.605&&u>2.25){
     const px=op-oven*.236
     cyl(m.enamel,px,.987,.226,.105,.11,.088,32)
     cyl(m.bronze,px,1.043,.226,.109,.008,.108,32)
     cyl(m.enamel,px,1.059,.226,.073,.027,.107,32)
     cyl(m.brass,px,1.081,.226,.018,.018,.011,16)
     for(let side of S)tube(m.enamel,[[px+side*.099,1.03,.193],[px+side*.128,1.035,.201],[px+side*.128,1.035,.251],[px+side*.099,1.03,.259]],.007,10)
   }
   return end()
 }
 function barSeat(x,z,a=0){
   sub(x,z,a,()=>{
     shadow(0,0,.687,.61)
     oval(m.wood,0,.61,0,.354,.049,.347)
     oval(m.tan,0,.647,0,.376,.065,.371)
     ring(m.brass,0,.244,0,.171,.011)
     for(let s of S)for(let t of S)rod(m.wood,[s*.113,.585,t*.114],[s*.149,.01,t*.137],.015)
     for(let s of S)rod(m.wood,[s*.135,.61,-.131],[s*.154,.845,-.192],.015)
     box(m.tan,0,.817,-.188,.37,.136,.057,.028,-.173)
   })
 }
 function stool(x,z,a=0){start('Leather counter stool',x,z,a);barSeat(0,0);return end()}
 function pendant(x,z,a=0,w=1.52,height=2.88){
   start('Opal linear pendant',x,z,a)
   let y=height-.886
   for(let s of S){
     const u=s*w*.297
     cyl(m.brass,u,height-.013,0,.047,.026)
     cyl(m.brass,u,(height+y)*.5,0,.0046,height-y)
     ball(m.light,s*w*.5,y,0,.038,.038,.038)
     put(new T.CylinderGeometry(.04,.04,.025,18),m.brass,u,y,0,0,0,R)
   }
   put(new T.CylinderGeometry(.038,.038,w,24),m.light,0,y,0,0,0,R)
   put(new T.CylinderGeometry(.041,.041,w*.117,20),m.travertine,-w*.238,y,0,0,0,R)
   put(new T.CylinderGeometry(.042,.042,.018,20),m.brass,-w*.183,y,0,0,0,R)
   return end()
 }
 function island(x,z,a=0,w=2,d=.88,stools=2,sink=false){
   start('Waterfall island',x,z,a)
   const inset=stools?min(.29,d*.313):.05
   const hub=d-inset-.056
   shadow(0,0,w*1.34,d*1.51)
   box(m.dark,0,.066,-inset*.5,w-.194,.122,hub-.09)
   const sw=sink?min(.61,.51*w):0
   box(m.pale,0,.404,-inset*.5,w-.093,.6,hub)
   for(let s of S){
     const middle=-w*.105+s*(sw/2+.013)
     const outer=s*(w-.099)/2
     box(m.pale,(middle+outer)*.5,.784,-inset*.5,abs(outer-middle),.161,hub)
   }
   slab(0,0,w,d,.89,.052,-w*.105,-d*.047,sw)
   for(let s of S)box(m.stone,s*(w*.5-.025),.435,0,.05,.87,d,.004)
   const ribs=Math.floor((w-.119)/.028)
   for(let i=0;i<ribs;i++)box(m.oak,(i-(ribs-1)*.5)*.028,.492,hub*.5-inset*.5,.019,.748,.018)
   const count=Math.ceil(w/.607)
   for(let i=0;i<count;i++){
     const xx=(i-(count-1)*.5)*(w-.122)/count
     for(let j=0;j<2;j++){
       box(m.oak,xx,.297+.37*j,-(hub+inset)*.5,(w-.122)/count-.009,.362,.031)
       box(m.brass,xx,.451+.375*j,-d*.5+.004,min(.21,w/(2*count)),.013,.023)
     }
   }
   if(w>1.21)bowl(w*.29,.918,-.005)
   if(!sink)vase(-w*.315,.917,-d*.097,.82)
   stools=Math.max(0,Math.min(stools,Math.floor((w-.05)/.438)))
   for(let i=0;i<stools;i++)barSeat((i-(stools-1)*.5)*min(.615,(w-.115)/stools),d*.5+.155,PI)
   return end()
 }
 function chair(x,z,a,finish,outside=false,k=1){
   sub(x,z,a,()=>{
     const leg=outside?m.graphite:m.wood
     shadow(0,0,.81*k,.71*k)
     for(let s of S)for(let t of S){
       rod(leg,[s*.174*k,.424,t*.16*k],[s*.213*k,.01,t*.215*k],.016)
       if(t<0)rod(leg,[s*.183*k,.39,-.16*k],[s*.198*k,.721,-.198*k],.019)
     }
     box(leg,0,.404,0,.413*k,.045,.391*k,.015)
     box(finish,0,.461,0,.479*k,.094,.444*k,.041)
     // Padded horseshoe back and timber rail.
     const profile=[]
     for(let j=0;j<=8;j++){
       const aa=(j-4)*.307
       profile.push([sin(aa)*.248*k,.733,-cos(aa)*.224*k])
     }
     tube(leg,profile,.025,14)
     const arc=new T.CylinderGeometry(.247*k,.234*k,.166,18,1,true,PI-1.21,2.42)
     put(arc,finish,0,.701,0)
     tube(leg,profile.map(([xx,yy,zz])=>[xx,.781,zz*1.094]),.013,14)
   })
 }
 function setting(x,y,z,a){
   sub(x,z,a,()=>{
     cyl(m.cream,0,y+.013,0,.134,.021,.108,27)
     cyl(m.ceramic,0,y+.025,0,.11,.008,.093,24)
     box(m.flax,0,y+.037,0,.103,.012,.2,.004,0,.084)
     box(m.brass,0,y+.046,.023,.105,.006,.013)
     for(let s of S)box(m.steel,s*.166,y+.009,0,.01,.009,.17)
   })
 }
 function dining(x,z,a=0,w=1.55,d=.82,n=4,round=false){
   if(!round&&d>w)return dining(x,z,a+R,d,w,n,false)
   start('Dining table and chairs',x,z,a)
   shadow(0,0,w*1.21,d*1.4)
   if(round){
     oval(m.smoke,0,.382,0,w*.36,.682,d*.36)
     oval(m.brass,0,.051,0,w*.43,.057,d*.43)
     oval(m.stone,0,.752,0,w,.066,d,57)
   }else{
     for(let s of S){
       oval(m.wood,s*w*.263,.38,0,w*.122,.673,d*.44,21)
       oval(m.brass,s*w*.263,.045,0,w*.126,.04,d*.46,21)
     }
     box(m.smoke,0,.713,0,w-.08,.033,d-.067,.009)
     box(m.oak,0,.755,0,w,.06,d,.03)
   }
   const edge=n>=6,along=edge?Math.ceil((n-2)/2):Math.ceil(n/2)
   for(let i=0;i<n;i++){
     let x,z,a,px,pz
     if(round){
       const ang=(i+.5)*(PI*2/n)
       x=sin(ang)*(w/2+.185);z=cos(ang)*(d/2+.185);a=ang+PI
       px=sin(ang)*(w/2-.184);pz=cos(ang)*(d/2-.184)
     }else if(edge&&i>=n-2){
       let s=i===n-2?1:-1
       x=s*(w/2+.185);z=0;a=-s*R;px=s*(w/2-.18);pz=0
     }else{
       let s=i%2?1:-1
       x=(Math.floor(i/2)-(along-1)*.5)*(w-(edge?.38:.09))/along;z=s*(d/2+.185);a=s===1?PI:0
       px=x;pz=s*(d/2-.172)
     }
     chair(x,z,a,m.flax)
     if((!round&&d>.655)||(round&&min(w,d)>.923))setting(px,.786,pz,a)
   }
   vase(0,.787,0,n>4?.93:.75)
   return end()
 }
 function cushion(mat,x,y,z,w,h,d,rx=0,ry=0,rz=0){
   const g=new RoundedBoxGeometry(w,h,d,5,min(.089,d*.42,h*.42))
   const p=g.attributes.position
   for(let i=0;i<p.count;i++){
     let X=p.getX(i),Y=p.getY(i),Z=p.getZ(i),u=2*X/w,v=2*Y/h,t=2*Z/d
     let u2=u*u,v2=v*v,t2=t*t
     let ripple=.006*sin(16*u-7*v+2*x)*(v2*v2+.23*u2*u2)
     let fold=.005*sin(27*u+3*t+8*x)*t2*t2+.003*sin(21*t+2*u)*u2
     p.setXYZ(i,X+.021*u*(1-v2)*(1-t2),Y+v*(.027*(1-u2)*(1-t2)+fold),Z+t*((d<h?.042:.021)*(1-u2)*(1-v2)+ripple))
   }
   // Preserve the rounded-box edge normals rather than faceting each triangle.
   const n=g.attributes.normal
   for(let i=0;i<p.count;i++){
     const u=p.getX(i)*2/w,v=p.getY(i)*2/h,t=p.getZ(i)*2/d
     const N=V(n.getX(i),n.getY(i),n.getZ(i))
     N.add(V(u*.125,v*.143,t*.146)).normalize()
     n.setXYZ(i,N.x,N.y,N.z)
   }
   put(g,mat,x,y,z,rx,ry,rz)
 }
 function sofa(x,z,a=0,w=2.35,d=.94){
   start('Linen sofa',x,z,a)
   shadow(0,d*.5,w*1.36,d*1.52)
   const arm=clamp(w*.076,.12,.21),n=max(1,Math.floor((w-.16)/.69)),seat=(w-arm*2)/n
   box(m.wood,0,.071,d*.49,w-.19,.093,d-.156,.021)
   box(m.flax,0,.199,d*.504,w-.037,.213,d*.96,.052)
   box(m.flax,0,.503,.109,w-.067,.649,.205,.07,-.086)
   for(let s of S){
     box(m.flax,s*(w*.5-arm*.5),.422,d*.508,arm,.526,d*.967,.062)
     const xx=s*(w*.5-arm*.5)
     tube(m.taupe,[[xx-.04,.684,.14],[xx-.04,.685,d*.45],[xx-.04,.685,d-.105]],.0045,7)
   }
   for(let i=0;i<n;i++){
     const xx=(i-(n-1)*.5)*seat
     cushion(m.linen,xx,.378,d*.57,seat-.015,.177,d*.825)
     cushion(m.linen,xx,.615,.252,seat-.018,.51,.207,-.199)
     tube(m.flax,[[xx-seat*.46,.406,d*.98-.043],[xx-seat*.32,.405,d*.98],[xx+seat*.32,.405,d*.98],[xx+seat*.46,.406,d*.98-.043]],.004,13)
     tube(m.taupe,[[xx-seat*.459,.828,.211],[xx-seat*.403,.864,.195],[xx,.87,.199],[xx+seat*.407,.864,.193],[xx+seat*.459,.828,.211]],.0036,15)
   }
   for(let s of S){
     if(w<1.55&&s===1)continue
     cushion(s===1?m.clay:m.fern,s*(w*.5-arm-.215),.632,d*.479,.403,.405,.162,-.218,-.42*s,-.121*s)
     if(s<0&&w>2.1)cushion(m.taupe,-w*.5+arm+.445,.584,d*.555,.396,.304,.148,-.245,.29,.082)
   }
   return end()
 }
 function coffee(x,z,a=0,w=1.14,d=.62){
   start('Travertine coffee table',x,z,a)
   shadow(0,0,w*1.57,d*1.56)
   oval(m.dark,0,.049,0,w*.57,.043,d*.669)
   oval(m.smoke,0,.181,0,w*.551,.264,d*.644)
   oval(m.brass,0,.308,0,w*.565,.015,d*.65)
   oval(m.travertine,0,.347,0,w,.067,d,56)
   sub(-w*.165,0,.076,()=>{
     const W=min(.301,w*.356),D=min(.216,d*.455)
     box(m.charcoal,0,.391,0,W,.017,D)
     box(m.candle,0,.407,0,W-.009,.017,D-.009)
     box(m.charcoal,0,.417,0,W,.005,D)
     box(m.candle,.018,.434,-.006,W*.904,.027,D*.96,.003,0,-.168)
     box(m.clay,.018,.448,-.006,W*.92,.004,D*.97,0,0,-.168)
     sub(.018,-.006,-.168,()=>{
       box(m.candle,0,.451,0,W*.74,.002,D*.79)
       box(m.fern,.012,.4526,.005,W*.42,.0018,D*.48)
       cyl(m.clay,-.044,.454,.007,.043,.0018)
       box(m.brass,.025,.455,-.042,W*.41,.001,.003)
     })
   })
   vase(w*.205,.381,-d*.117,.608)
   cyl(m.brass,w*.141,.411,d*.173,.041,.06)
   cyl(m.candle,w*.141,.443,d*.173,.038,.007)
   return end()
 }
 function terrace(x,z,a=0,w=2.05,d=1.35){
   start('Terrace bistro set',x,z,a)
   const k=clamp(min(w/1.72,d/1.03),.66,1.1)
   shadow(0,0,.876*k,.876*k)
   cyl(m.graphite,0,.051,0,.174*k,.049,.195*k)
   cyl(m.graphite,0,.386,0,.036*k,.634)
   cyl(m.stone,0,.725,0,min(.339*k,w*.168),.051,undefined,40)
   for(let s of S){
     chair(s*w*.327,d*.084,-s*(R+.249),m.fern,true,k)
     cyl(m.ceramic,s*.142*k,.791,.009,.044*k,.078)
     cyl(m.dark,s*.142*k,.831,.009,.035*k,.003)
   }
   vase(.019,.751,-.135*k,.392*k)
   if(w>=1.55&&d>=1.05){
     let xx=-w*.5+.208,zz=-d*.5+.177
     shadow(xx,zz,.53,.452)
     cyl(m.smoke,xx,.194,zz,.145,.379,.111)
     cyl(m.dark,xx,.387,zz,.135,.017)
     for(let i=0;i<14;i++){
       const a=i*2.401,rr=.122*(1-i/17),y=.548+.018*i
       ball(i%2?m.olive:m.green,xx+sin(a)*rr,y,zz+cos(a)*rr,.032,.208,.043,a,.734-i*.039)
     }
   }
   return end()
 }
 function rug(x,z,a=0,w=2.5,d=1.9){
   start('Handwoven area rug',x,z,a)
   box(m.sisal,0,.009,0,w,.016,d,.007)
   for(let s of S){
     box(m.taupe,s*(w*.5-.047),.0185,0,.014,.002,d-.073)
     box(m.taupe,0,.0188,s*(d*.5-.046),w-.089,.002,.014)
     box(m.flax,s*(w*.5-.076),.018,0,.006,.0019,d-.146)
     box(m.flax,0,.0182,s*(d*.5-.075),w-.144,.002,.006)
   }
   return end()
 }
 return {kitchen,island,pendant,stool,dining,sofa,coffee,terrace,rug}
}

