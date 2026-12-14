import * as T from 'three'
import {kit} from './furniture.js'
import {roomLight} from './roomlight.js'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
const PI=Math.PI,R=PI/2
import {condo} from './condo.js'
export const rooms=[
 ['Residence 3F','3F',419,'Studio','1 bath','NE',765000,[265,1310,783,1508,47]],
 ['Residence 10G','10G',649,'1 bedroom','1 bath','SE',1100000,[1266,91,1545,448,41]],
 ['Residence 10E','10E',809,'1 bedroom + office','1.5 baths','NE',1345000,[292,127,772,406,43]],
 ['Residence 12F','12F',1234,'2 bedrooms','2 baths','N · E',2180000,[362,655,699,1040,29.65]],
 ['Residence 16G','16G',1309,'3 bedrooms','3 baths','SE',2455000,[1174,697,1641,1006,33]]
]
const cube=new T.BoxGeometry(),cyl=new T.CylinderGeometry(1,1,1,36),ball=new T.SphereGeometry(1,28,20)
function surface(kind){
 const cv=document.createElement('canvas');cv.width=cv.height=1024
 let c=cv.getContext('2d'),s=643,rand=()=>((s=Math.imul(s,16807)>>>0)/4294967296)
 if(kind<2){
 c.fillStyle='#7c6252';c.fillRect(0,0,1024,1024)
 for(let i=0;i<20;i++)for(let j=-1;j<3;j++){
 let x=i*51.2,y=j*512+(i*181)%512
 c.fillStyle=kind?'hsl(26 29% '+(39+rand()*13)+'%)':'hsl(25 21% '+(61+rand()*10)+'%)'
 c.fillRect(x+.65,y+.85,50.25,510.65)
 for(let k=0;k<110;k++){let a=x+rand()*51,b=y+rand()*360;c.beginPath();c.moveTo(a,b);c.quadraticCurveTo(a+rand()*5-2.5,b+77,a,b+rand()*154);c.strokeStyle=rand()>.5?'#27190d18':'#ffedda29';c.lineWidth=.38+rand();c.stroke()}
 }
 }else if(kind===2){
 c.fillStyle='#998d7c';c.fillRect(0,0,1024,1024)
 for(let x=0;x<1024;x+=256)for(let y=0;y<1024;y+=256){
  let t=74+rand()*8, stone=c.createLinearGradient(x,y,x+234,y+199)
  for(let k=0;k<=8;k++)stone.addColorStop(k/8,'hsl(31 17% '+(t+rand()*6-3)+'%)')
  c.fillStyle=stone;c.fillRect(x+1,y+1,254,254)
 }
 for(let k=0;k<400;k++){c.strokeStyle=k%2?'#fffefa29':'#39231618';c.lineWidth=.35+rand()*1.6;c.beginPath();let x=rand()*1320-300,y=rand()*1330;c.moveTo(x,y);for(let j=0;j<28;j++){x+=rand()*11;y+=rand()*25-19;c.lineTo(x,y)}c.stroke()}
 }else{
 c.fillStyle='#f8f8f8';c.fillRect(0,0,1024,1024)
 for(let i=0;i<1024;i+=3){c.fillStyle=i%2?'#dadadad1':'#ececec99';c.fillRect(i,0,1,1024)}
 }
 let d=c.getImageData(0,0,1024,1024)
 for(let i=0;i<d.data.length;i+=4){let n=(rand()-.5)*14;for(let j=0;j<3;j++)d.data[i+j]+=n}
 c.putImageData(d,0,0)
 let tex=new T.CanvasTexture(cv);tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8;return tex
}
let cache={}
export function model(i,twin=false){
 const [ox,oz,x2,z2,scale]=rooms[i][7],W=(x2-ox)/scale,D=(z2-oz)/scale
 const X=x=>(x-ox)/scale,Z=z=>(z-oz)/scale
 const field=roomLight(T,W,D,i)
 const partitions=[],spots=[]
 const group=new T.Group(),base=new T.Group(),high=new T.Group(),rim=new T.Group(),stops=[]
 group.add(base);base.position.set(-W/2,0,-D/2);base.add(high,rim)
 const F=kit(T,base,1), mats={},tone='#9d7656',plaster='#f1ece5',trim='#fff8eb',nickel='#a8a5a0'
 const paper=cache[3]??=surface(3)
 mats[plaster]=new T.MeshStandardMaterial({name:'limewash',map:paper,color:plaster,roughness:.87})
 mats[tone]=new T.MeshStandardMaterial({name:'walnut',color:0xa77d5b,roughness:.53})
 function mat(c){
 if(typeof c!='string')return c
 return mats[c]??=new T.MeshStandardMaterial({color:c,roughness:c===nickel?.26:.76,metalness:c===nickel?.47:0})
 }
 const lite=new T.MeshBasicMaterial({color:0xffedc7}),glass=new T.MeshStandardMaterial({color:0x8cabb2,roughness:.08,transparent:true,opacity:.135,depthWrite:false,side:T.DoubleSide})
 function M(geo,c,x,y,z,w,h,d,g=base,a=0){
 let m=new T.Mesh(geo,mat(c));m.position.set(x,y,z);m.scale.set(w,h,d);m.rotation.y=a;m.castShadow=!m.material.transparent&&!m.material.isMeshBasicMaterial;m.receiveShadow=true;g.add(m);return m
 }
 const B=(...v)=>M(cube,...v),C=(...v)=>M(cyl,...v)
 function round(c,x,y,z,w,h,d,r=.035,g=base){return M(new RoundedBoxGeometry(w,h,d,4,r),c,x,y,z,1,1,1,g)}
 function floor(x,z,w,d,k,y){
 const tex=(cache[k]??=surface(k)).clone();tex.repeat.set(w/(k===2?2.6:4.4),d/(k===2?2.6:4.4));tex.needsUpdate=true
 let m=new T.MeshStandardMaterial({name:k===2?'tile':'boards',map:tex,roughness:k===2?.41:.59,bumpMap:tex,bumpScale:k===2?.002:.005});B(m,x,y-.023,z,w,.046,d)
 }
 function wall(x,z,u,v,c=plaster,depth=.135){let w=Math.abs(u-x)||depth,d=Math.abs(v-z)||depth,X=(u+x)/2,Z=(v+z)/2
 field.wall(x,z,u,v)
 partitions.push([x,z,u,v])
 B('#e8e1d6',X,2.858,Z,w+.046,.048,d+.046,high)
 B(c,X,.481,Z,w,.962,d);B(c,X,1.937,Z,w,1.95,d,high)
 B(trim,X,.974,Z,w+.009,.024,d+.009,rim);B(tone,X,.043,Z,w+.018,.086,d+.018)
 }
 function door(x,z,a=0,w=.96,closed=false){
 const p=new T.Group();p.position.set(x,0,z);p.rotation.y=a;base.add(p)
 for(let v of [-1,1]){
 B(tone,x+v*w*.5*Math.cos(a),1.105,z-v*w*.5*Math.sin(a),.067,2.21,.16,high,a)
 B(tone,x+v*w*.5*Math.cos(a),.49,z-v*w*.5*Math.sin(a),.07,.98,.165,rim,a)
 }
 B(plaster,x,2.57,z,w,.67,.133,high,a);B(tone,x,2.2,z,w+.07,.071,.16,high,a)
 if(closed){B(tone,x,1.095,z,w,2.19,.062,high,a);B(tone,x,.49,z,w,.98,.062,rim,a)
 for(let k=1;k<9;k++)B('#573725',x,k*.241,z,w,.008,.068,high,a)
 B(nickel,x+w*.36,1.026,z-.045,.18,.044,.068,high)}
 }
 function wc(x,z,a=0){
 let g=new T.Group();base.add(g);g.position.set(x,.018,z);g.rotation.y=a
 round('#faf9f3',0,.29,.21,.404,.26,.45,.098,g)
 M(ball,'#fffcf9',0,.37,.39,.201,.119,.274,g)
 M(cyl,'#dfdbd2',0,.45,.354,.20,.045,.302,g)
 M(cyl,'#faf9f8',0,.475,.359,.199,.035,.293,g)
 B(nickel,0,.84,0,.23,.14,.03,g);B('#fffdf3',.03,.84,.016,.09,.069,.014,g)
 }
 function bed(x,z,a,width=1.78,sides='both'){
 F.bed(x,z,a,width,sides)
 for(let hand of [-1,1]){
   if(sides==='none'||sides==='left'&&hand>0||sides==='right'&&hand<0)continue
   const off=hand*(width*.5+.286)
   field.lamp(x+.185*Math.sin(a)+off*Math.cos(a),z+.185*Math.cos(a)-off*Math.sin(a),1.02,.738)
 }
 }
 const A=condo(T,base)
 const multi=(a,fn)=>a.forEach(v=>fn(...v))
 function contour(nodes){
 const shape=new T.Shape(nodes.map(([x,z])=>new T.Vector2(X(x),-Z(z))))
 const solid=(y,d,c)=>{
 const geo=new T.ExtrudeGeometry(shape,{bevelEnabled:false,depth:d});geo.rotateX(-R)
 const uv=geo.attributes.uv
 if(y===-.039)for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)/4.4,uv.getY(i)/4.4)
 return M(geo,c,0,y,0,1,1,1)
 }
 solid(-.241,.146,'#826e58');solid(-.10,.062,'#d5c1a7')
 const map=cache[0]??=surface(0)
 solid(-.039,.039,new T.MeshStandardMaterial({name:'boards',map,roughness:.46,bumpMap:map,bumpScale:.004}))
 let top=solid(2.882,.12,plaster);high.add(top)
 }
 function L(...lines){for(let l of lines)for(let j=2;j<l.length;j+=2)wall(X(l[j-2]),Z(l[j-1]),X(l[j]),Z(l[j+1]))}
 function win(x,z,u,v,a){
 const w=Math.hypot(u-x,v-z)/scale, m=(X(x)+X(u))/2,n=(Z(z)+Z(v))/2
 if(!a)field.daylight(X(x),X(u));else field.lamp(m+.42*Math.sin(a),n+.42*Math.cos(a),2.34,w*.68,.29)
 const piece=(c,k,y,h,l,d=.067,g=base,q=0)=>B(c,m+k*Math.cos(a)+q*Math.sin(a),y,n-k*Math.sin(a)+q*Math.cos(a),l,h,d,g,a)
 for(let h of [.075,.854])piece('#433f3b',0,h,.047,w)
 piece(glass,0,.465,.804,w,.018)
 const panes=Math.max(2,Math.round(w/.96))
 for(let p=0;p<=panes;p++){let o=(p/panes-.5)*w;piece('#47423f',o,.48,.96,.041);piece('#423c36',o,1.925,1.935,.043,.07,high)}
 piece(glass,0,1.874,2.025,w,.018,high).name='window-pane'
 piece('#51463b',0,2.789,.026,w+.095,.03,high,.135)
 piece('#e7dace',0,.102,.042,w,.065,base,.023)
 piece('#443f38',0,2.72,.084,w,.07,high)
 if(w>1.52){
 let curtains=new T.Group();curtains.userData.drape=true;base.add(curtains)
 const j=base.children.length;F.curtains(m+.04*Math.sin(a),n+.04*Math.cos(a),a,w+.1)
 for(let obj of base.children.slice(j))curtains.add(obj)
 }
 }
 function entry(x,z,a=0){door(X(x),Z(z),a,.91,true)}
 const closet=(x,z,a,w)=>F.wardrobe(X(x),Z(z),a,w)
 const plant=(x,z,h=.7)=>F.plant(X(x),Z(z),0,h)
 const queen=(x,z,a,w=1.61,sides='both')=>bed(X(x),Z(z),a,w,sides)
 function tile(x,z,u,v){
   let l=X(x),r=X(u),t=Z(z),b=Z(v)
   floor((l+r)/2,(t+b)/2,r-l,b-t,2,.015)
   // Line the existing bathroom walls without obstructing doorways.
   for(const [x0,z0,x1,z1] of partitions){
     const vert=Math.abs(x1-x0)<.001
     const fixed=vert?x0:z0, low=vert?l:t, highEdge=vert?r:b
     if(Math.min(Math.abs(fixed-low),Math.abs(fixed-highEdge))>.086)continue
     const side=Math.abs(fixed-low)<.086?1:-1
     const left=Math.max(vert?t:l,Math.min(vert?z0:x0,vert?z1:x1))
     const right=Math.min(vert?b:r,Math.max(vert?z0:x0,vert?z1:x1))
     const span=right-left,mid=(left+right)*.5
     if(span<.075)continue
     const m=new T.MeshStandardMaterial({name:'slab',color:0xfffcf7,roughness:.4})
     const k=fixed+.071*side,a=vert?R:0
     const strip=(mat,y,h,d,shift=0)=>B(mat,vert?k+shift*side:mid,y,vert?mid:k+shift*side,span,h,d,high,a)
     strip(m,1.475,2.774,.007)
     for(const y of [.916,1.824,2.733])strip('#a49988',y,.004,.002,.004)
   }
 }
 const vanity=(x,z,a,w=.86)=>{F.bathroom(X(x),Z(z),a,w);field.lamp(X(x),Z(z),1.2,1.2,.68)}
 const toilet=(x,z,a)=>wc(X(x),Z(z),a)
 function bath(x,z,w,a=0){
   const g=F.tub(X(x),Z(z),a,w)
   g.scale.z=.84
   // Keep the stone ledge flush with the tiled wall.
   if(i===3&&a)g.position.x=X(661)-.46
   if(!a)g.position.z=Z(i===1?370:i===2?377:z===924?941:1006)-.46
 }
 function shower(x,z,w,d){
 let xx=X(x),zz=Z(z)
 B('#f8f4ee',xx,.036,zz,w,.056,d)
 B(nickel,xx,.067,zz-d*.36,w*.65,.01,.057)
 for(let g of [base,high]){
 let y=g===base?.501:1.59,h=g===base?.887:1.303
 B(glass,xx-w/2,y,zz,.014,h,d,g);B(glass,xx,y,zz+d/2,w,h,.02,g)
 for(let q of [-1,1])B(nickel,xx+q*w/2,y,zz+d/2,.017,h,.017,g)
 }
 C(nickel,xx,1.4,zz-d/2+.078,.017,1.57,.017,high)
 B(nickel,xx,2.181,zz-d/4,.034,.03,d/2,high);C(nickel,xx,2.156,zz,.149,.043,.149,high)
 }
 function laundry(x,z,a=0,w=.74){
 let g=new T.Group();base.add(g);g.position.set(X(x),.007,Z(z));g.rotation.y=a
 for(let j of [0,1]){
 let y=.45+.9*j
 B('#e6e3df',0,y,0,w,.884,.68,g);B('#837e76',0,y+.33,.345,w-.08,.08,.018,g)
 for(let [r,h,c] of [[.24,.354,nickel],[.195,.374,'#292f34']])C(c,0,y-.04,h,r,.026,r,g).rotation.x=R
 }}
 function scene(title,pic,x,z,ex,ez,tx=x,tz=z,angle=70,y=1.44){
 if(title!=='Balcony'){
   const bath=/bath|suite|powder/i.test(title)
   const spread=bath||/office/i.test(title)?[0]:[-.718,.718]
   for(const delta of spread){
     let a=X(x)+delta,b=Z(z)
     if(spots.some(([m,n])=>Math.hypot(a-m,b-n)<.98))continue
     spots.push([a,b])
     C('#c2b6a4',a,2.876,b,.087,.01,.087,high)
     C('#473c31',a,2.87,b,.066,.004,.066,high)
     const bulb=C(lite,a,2.866,b,.054,.004,.054,high)
     bulb.name='recessed-source';bulb.userData.power=bath?.62:.45
   }
 }
 const p=(a,b,h)=>new T.Vector3(X(a)-W/2,h,Z(b)-D/2)
 stops.push({title,pic:pic?'residences'+pic+(pic===1?'.png':'.jpg'):null,point:p(x,z,.55),eye:p(ex,ez,y),target:p(tx,tz,1.12),fov:angle})
 }
 function living(x,z,a,w,depth=1.46){
 let m=X(x),n=Z(z),s=Math.sin(a),c=Math.cos(a)
 if(i!==2){
   const width=Math.min(1.78,w*.735)
   const panel=(mat,q,width,height,d)=>B(mat,m+q*s,1.693,n+q*c,width,height,d,high,a)
   panel('#503623',.055,width+.043,width*.5+.043,.05)
   panel('#dfc394',.081,width+.015,width*.5+.015,.006)
   panel(new T.MeshStandardMaterial({name:i===0||i===4?'canvas-clay':'canvas-river',roughness:.88}),.087,width,width*.5,.006)
 }
 A.rug(m+s*1.27,n+c*1.27,a,w+.42,2.2)
 A.sofa(m,n,a,w,.864);A.coffee(m+s*depth,n+c*depth,a,1.04,.56)
 }
 const tv=(x,z,a,w=1.49)=>F.tv(X(x),Z(z),a,w)
 const eat=(x,z,a,w,d,n)=>A.dining(X(x),Z(z),a,w,d,n)
 function galley(x,z,a,w,config){
 const body=A.kitchen(X(x),Z(z),a,w,config)
 if(i===1){
   const xx=X(1545)-.096,zz=Z(266)
   B('#523726',xx,1.685,zz,1.11,.569,.047,high,-R)
   B(new T.MeshStandardMaterial({name:'canvas-clay',roughness:.85}),xx-.026,1.685,zz,1.071,.531,.01,high,-R)
 }
 if(a!==0){
 high.add(body)
 const crop=A.kitchen(X(x),Z(z),a,w,{...config,fridge:false,upper:false})
 rim.add(crop)
 }
}
 const chair=(x,z,a,w=.684)=>F.seat(X(x),Z(z),a,w,'sage')
 const rug=(x,z,w,d)=>A.rug(X(x),Z(z),0,w,d)



 function printPair(x,z,w){
 for(let n of [-1,1]){
 let m=X(x)+n*w*.273,b=Z(z)+.106
 B('#70452b',m,1.62,b,w*.49,.87,.044,high)
 B('#fdf8ec',m,1.62,b+.024,w*.465,.836,.005,high)
 B(n<0?'#bec2b4':'#cfb296',m,1.62,b+.028,w*.383,.69,.004,high)
 C('#ecd9b9',m,1.74,b+.033,.138,.003,.138,high).rotation.x=R
 B(n<0?'#915940':'#354745',m+n*.061,1.46,b+.038,w*.214,.235,.003,high)
 }
 }
 
 if(i===0){
 contour([[265,1356],[652,1356],[652,1310],[783,1310],[783,1508],[265,1508]])
 L([265,1376,265,1356,652,1356,652,1310,783,1310,783,1409],[783,1452,783,1508,265,1508,265,1491],
 [652,1356,652,1400,691,1400],[729,1400,783,1400],[542,1356,542,1400,566,1400],[631,1400,652,1400],[711,1508,711,1474])
 win(265,1376,265,1491,R);entry(783,1430.5,R)
 queen(270,1393,R,1.11,'none');living(399,1504,PI,2.16,1.285)
 printPair(379,1356,1.41)
 eat(491,1397,0,1.27,.75,4);galley(610,1504,PI,3.03)
 plant(529,1371,.83);closet(747,1504,PI,1.32)
 laundry(620,1377);closet(571,1360,0,.99)
 tile(652,1310,783,1400);toilet(675,1316,0);vanity(717,1314,0,.72);shower(761,1357,.77,1.56)
 scene('Living & sleeping',null,359,1427,551,1440,298,1421,69)
 scene('Kitchen',3,605,1478,498,1412,622,1480,75)
 scene('Bathroom',4,701,1359,703,1392,730,1329,84)
 }else if(i===1){
 contour([[1266,91],[1545,91],[1545,448],[1405,448],[1405,406],[1368,406],[1368,370],[1266,370]])
 L([1294,91,1266,91,1266,370,1368,370,1368,406,1405,406,1405,448,1426,448],[1464,448,1545,448,1545,91,1520,91],
 [1372,91,1410,91],[1399,91,1399,239,1392,239],[1361,239,1349,239,1349,277],[1330,239,1266,239],
 [1266,267,1349,267],[1349,309,1349,370],[1349,336,1361,336],[1380,336,1405,336,1405,348],
 [1349,368,1385,368,1385,336],[1405,393,1405,406],[1545,410,1466,410,1466,417])
 win(1294,91,1372,91,0);win(1410,91,1520,91,0);entry(1445,448)
 queen(1270,168,R,1.74);closet(1309,263,PI,1.79);closet(1373,385,R,.74);laundry(1366,352)
 living(1541,164,-R,2.26,1.38);chair(1443,121,.54);chair(1442,207,2.11);tv(1403,167,R,1.57)
 eat(1505,258,R,1.09,.72,4)
 galley(1500,405,PI,1.89,{sink:false});A.island(X(1500),Z(324),PI,1.99,.848,0,true)
 high.add(A.pendant(X(1500),Z(324),PI,1.35));closet(1505,444,PI,1.68);plant(1528,108,.65)
 tile(1266,267,1349,370);bath(1308,348,1.77);toilet(1271,285,R);vanity(1271,315,R,.65)
 scene('Living room',2,1473,168,1448,270,1497,123)
 scene('Kitchen',3,1494,345,1420,287,1513,373,76)
 scene('Bedroom',1,1319,166,1376,224,1294,143)
 scene('Bathroom',4,1302,309,1343,295,1287,331,79)
 }else if(i===2){
 contour([[292,127],[772,127],[772,322],[704,322],[704,306],[551,306],[551,377],[473,377],[473,406],[292,406]])
 L([292,146,292,127,772,127,772,322,764,322],[725,322,704,322,704,306,551,306,551,377,473,377,473,406,292,406,292,388],
 [292,317,292,250],[292,272,442,272],[476,272,574,272],[602,272,610,272],[634,272,648,272],[700,272,704,272,704,306],[478,272,478,280],
 [478,311,478,377],[478,326,442,326,442,338],[442,372,442,406],
 [551,272,551,307],[587,127,587,225],[587,200,596,200],[627,200,655,200],[655,127,655,227,667,227],[699,227,772,227])
 win(292,146,292,250,R);win(292,317,292,388,R);entry(744.5,322)
 living(355,131,0,2.16,1.33);tv(360,268,PI,1.45)
 chair(329,225,2.7);chair(386,225,3.56);plant(417,151,.95)
 galley(510,131,0,2.43,{fridge:false});galley(583,178,-R,2.09,{range:false,sink:false})
 eat(485,211,0,1.28,.72,4)
 tile(587,127,655,200);vanity(607,131,0,.72);toilet(636,133,0)
 printPair(697,127,1.15);printPair(355,127,1.34);F.desk(X(697),Z(132),0,1.68);plant(753,148,.74);F.table(X(748),Z(204),0,.51)
 queen(366,402,PI,1.71);closet(473,365,-R,1.58)
 tile(478,272,551,377);toilet(547,290,-R);vanity(547,319,-R,.63);bath(514,355,1.47)
 closet(576,302,PI,.89);closet(672,302,PI,1.33);laundry(620,289)
 scene('Living room',2,359,192,502,249,343,167)
 scene('Kitchen',3,526,169,410,234,534,165,74)
 scene('Home office',null,709,173,682,218,699,135,76)
 scene('Bedroom',1,368,350,444,288,363,367,70)
 scene('En suite',4,512,319,485,288,529,340,82)
 scene('Powder room',5,616,163,612,194,618,133,81)
 }

 else if(i===3){
 contour([[362,685],[409,685],[409,655],[586,655],[586,855],[661,855],[661,881],[684,881],[684,910],[692,910],[692,955],[699,955],[699,1040],[409,1040],[409,837],[362,837]])
 L([409,692,409,655,439,655],[562,655,586,655,586,855,661,855,661,881,684,881,684,910,692,910,692,918],
 [692,945,692,955,699,955,699,1040,409,1040,409,1012],[409,960,409,931],[409,879,409,836],
 [409,867,541,867,541,873],[541,894,541,951,409,951],[541,910,521,910,521,918],[521,940,521,951],
 [586,855,586,885],[586,907,586,911,663,911],[679,911,684,911],[661,881,661,911],
 [541,944,560,944],[583,944,643,944,643,989,567,989],[545,989,537,989,537,1040],[586,944,586,958],[586,983,586,989],
 [643,989,643,1040],[643,978,649,978],[673,978,699,978],[694,954,677,954,677,961],[677,974,677,978])
 win(439,655,562,655,0);win(409,692,409,836,R);win(409,879,409,931,R);win(409,960,409,1012,R)
 entry(692,931.5,R)
 for(let [x,z,x1,z1] of [[362,685,362,837],[362,837,409,837],[362,685,409,685]]){
 let m=(X(x)+X(x1))/2,n=(Z(z)+Z(z1))/2,w=Math.max(.04,Math.abs(x1-x)/scale),d=Math.max(.04,Math.abs(z1-z)/scale)
 B(glass,m,.493,n,w,.974,d);B('#584f46',m,1,n,w,.045,d)
 for(let j=0;j<=4;j++)B('#433d36',X(x+(x1-x)*j/4),.51,Z(z+(z1-z)*j/4),.035,1,.035)
 }
 A.terrace(X(384),Z(765),R,2.1,1.15);plant(380,702,.89);plant(373,825,.61)
 galley(583,731,-R,4.47,{sink:false});A.island(X(525),Z(725),-R,2.48,.93,0,true)
 high.add(A.pendant(X(525),Z(725),-R,1.61))
 eat(461,723,0,.97,2,6)
 living(487,864,PI,2.34,1.43);chair(459,792,.55);chair(513,792,-.55);plant(429,851,.75)
 queen(461,948,PI,1.68);closet(537,931,-R,1.12)
 queen(484,1037,PI,1.9);plant(427,1022,.98)
 tile(586,855,661,911);tile(537,989,643,1040)
 bath(646,883,1.66,R);vanity(622,858,0,.79);toilet(599,859,0)
 toilet(550,1036,PI);vanity(580,1036,PI,1.14);shower(627,1013,.965,1.41)
 closet(614,947,0,1.57);closet(639,974,-R,.81);closet(670,1036,PI,1.52);closet(695,998,-R,1.13)
 laundry(687,966,-R,.70);closet(680,895,-R,.73)
 scene('Living room',2,486,819,551,830,437,787,74)
 scene('Kitchen',3,535,727,452,802,550,713,69)
 scene('Dining area',null,455,730,512,789,449,704,70)
 scene('Balcony',null,383,764,394,818,379,725,74)
 scene('Bedroom two',1,462,914,531,884,452,923,68)
 scene('Guest bath',4,617,889,591,897,638,872,78)
 scene('Primary bedroom',1,481,992,532,959,466,1016,74)
 scene('Primary bath',4,587,1012,543,999,604,1024,80)
 }else{
 contour([[1174,697],[1641,697],[1641,975],[1592,975],[1592,1001],[1531,1001],[1531,1006],[1291,1006],[1291,944],[1237,944],[1237,941],[1174,941]])
 L([1199,697,1174,697,1174,941,1237,941,1237,944,1291,944,1291,1006,1404,1006],
 [1434,1006,1531,1006,1531,1001,1592,1001,1592,975,1641,975,1641,697,1618,697],
 [1262,697,1296,697],[1391,697,1443,697],[1512,697,1549,697],
 [1292,697,1292,852],[1292,882,1292,944],[1174,840,1248,840,1248,847],[1248,877,1248,941],
 [1248,890,1260,890],[1287,890,1292,890],
 [1430,697,1430,851,1493,851,1493,827,1497,827],[1430,827,1441,827],[1479,827,1493,827],[1526,827,1531,827],[1531,697,1531,855],
 [1531,886,1531,1001],[1641,850,1575,850,1575,856],[1575,880,1575,905,1566,905],[1535,905,1531,905],
 [1575,905,1641,905],[1590,905,1590,913],[1590,935,1590,985],[1590,939,1641,939],
 [1408,890,1438,890],[1463,890,1471,890],[1502,890,1531,890],[1408,890,1408,919,1466,919],[1466,890,1466,1006],
 [1436,919,1436,928],[1436,967,1436,977,1466,977],[1436,977,1436,990])
 for(let [a,b] of [[1199,1262],[1296,1391],[1443,1512],[1549,1618]])win(a,697,b,697,0)
 entry(1419,1006)
 queen(1177,777,R,1.54);tile(1174,840,1248,941)
 toilet(1178,858,R);vanity(1178,890,R,.824);bath(1212,924,1.62)
 closet(1270,940,PI,1.087)
 living(1296,783,R,2.52,1.69);tv(1426,782,-R,2.09)
 chair(1365,725,-.81,.81);chair(1365,835,-2.34,.812);plant(1409,719,1)
 galley(1344,1002,PI,2.86,{sink:false});galley(1295,937,R,2.12,{range:false,fridge:false})
 A.island(X(1352),Z(905),0,1.64,.864,2,false);high.add(A.pendant(X(1352),Z(905),0,1.32))
 laundry(1451,905,PI);closet(1462,947,-R,1.44)
 queen(1434,765,R,1.545);closet(1463,847,PI,1.624)
 tile(1466,890,1531,1006);toilet(1527,907,-R);vanity(1527,935,-R,.86);bath(1498,989,1.60)
 queen(1637,774,-R,1.88);plant(1550,717,.89)
 closet(1637,876,-R,1.42)
 tile(1531,905,1590,1001);tile(1590,905,1641,975)
 vanity(1561,997,PI,1.512);toilet(1636,921,-R);shower(1614,957,1.26,.879)
 scene('Living room',2,1360,791,1371,856,1350,725,72)
 scene('Kitchen',3,1352,942,1398,863,1337,956,69)
 scene('Bedroom two',1,1236,776,1281,818,1198,746,72)
 scene('En suite',4,1213,892,1240,859,1198,900,83)
 scene('Bedroom three',1,1479,765,1514,805,1451,742,72)
 scene('Guest bath',4,1493,941,1481,899,1511,955,78)
 scene('Primary bedroom',1,1583,775,1548,852,1613,741,70)
 scene('Primary bath',4,1567,950,1539,918,1574,979,86)
 }



 let drapes=base.children.filter(c=>c.userData.drape)
 function full(on){high.visible=on;rim.visible=!on;for(let g of drapes)g.scale.y=on?1:.336}
 full(false)
 const irradiance=field.finish(group)
 return {group,W,D,stops,full,irradiance}
}


