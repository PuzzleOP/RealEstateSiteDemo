import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'

let palette
export function kit(T,group,style=0) {
  const PI=Math.PI, {sin,cos,abs,pow,sqrt,min,max}=Math, V=(...a)=>new T.Vector3(...a)
  const royal=style===4, sides=[-1,1]
  let seed=28439
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  function tex(fn,size=256) {
    let c=document.createElement('canvas');c.width=c.height=size
    fn(c.getContext('2d'),size)
    let m=new T.CanvasTexture(c);m.colorSpace=T.SRGBColorSpace;m.anisotropy=4
    return m
  }
  function grain(kind) {
    return tex((c,n)=>{
      let a=c.createImageData(n,n)
      for(let j=0;j<n;j++)for(let i=0;i<n;i++){
        const idx=(j*n+i)*4,t=i+3.8*sin(j*.029)+.035*j+2.2*sin(i*.081+j*.026)+.7*cos(i*.073-j*.06)
        const line=sin((i+.59*j)*.042+sin(j*.068)+.16*sin(i*.227+j*.11)+.04*sin(j*1.02-i*.377))
        const q=kind===0?211+12*sin(t*.2)+11*sin(t*.6)+8*sin(3.79*t)+21*random()-32*pow(abs(sin(t*.185)),20):
           kind===1?213+28*random()+11*(j%2)+9*(i%2)+6*sin(i*.23)*cos(j*.17)+3*cos(i*2.3+j*.19):
           kind===2?241+3*((i>>5)+(j>>5)&1)+8*random()+2*sin(i*.31)*sin(j*.38):
           243+6*line+6*random()-33*pow(1-abs(line),19)-12*pow(abs(line),11)
        a.data[idx]=kind===3?q+(255-q)*.48:q
        a.data[idx+1]=q;a.data[idx+2]=kind===3?q-(255-q)*.45:q;a.data[idx+3]=255
      }
      c.putImageData(a,0,0)
    })
  }
  function painting(autumn) {
    return tex((c,n)=>{
      const grad=c.createLinearGradient(0,0,n,n)
      grad.addColorStop(0,'#f2e5cd');grad.addColorStop(.55,'#bdd2d9');grad.addColorStop(1,'#b69f85');c.fillStyle=grad;c.fillRect(0,0,n,n)
      let p=autumn?['#665149','#d39d57','#d75f37','#edcb7a','#8e9180','#526766','#5a4840']:['#755f5a','#6d7375','#958285','#c6a79d','#e9ded3','#383d40']
      for(let i=0;i<11;i++){
        let x=random()*n, y=72+random()*86, b=x+random()*44-22
        c.beginPath();c.moveTo(b,autumn?264:512);c.lineTo(x,y)
        c.strokeStyle='#42392f83';c.lineWidth=1+random()*5;c.stroke()
        for(let k=0;k<90;k++) {
          let xx=x+(random()-.5)*138,yy=y+(random()-.5)*191
          c.fillStyle=p[Math.floor(random()*p.length)]+'57'
          c.beginPath();c.ellipse(xx,yy,3+random()*17,4+random()*18,random()*3,0,6.29);c.fill()
        }
      }
      if(autumn){for(let i=0;i<500;i++){
        let x=random()*n,y=254+random()*18
        c.fillStyle=p[i%p.length]+'86';c.fillRect(x,y,random()*70,random()*4)
      }
      for(let y=284;y<n;y++)c.drawImage(c.canvas,0,550-y,n,1,sin(y*3)*4,y,n,1)}
    },512)
  }
  function mirrorTint(black=false){
    return tex(c=>{let g=c.createLinearGradient(0,0,256,190)
      let list=black?['#18191d','#1f232c','#303441','#1b1b22','#202024']:['#7d7268','#bdb6a4','#d2d5d2','#b4b2a9','#9b8b7d']
      list.forEach((s,i)=>g.addColorStop(i/4,s));c.fillStyle=g;c.fillRect(0,0,256,256)
      c.fillStyle=black?'#fcf7f305':'#e7f7ff2e'
      for(let i=0;i<5;i++)c.fillRect(155+17*i,0,13,218)
    })
  }
  function materials(){
    let wood=grain(0),cloth=grain(1),damask=grain(2),stone=grain(3)
    const mat=(color,map=null,roughness=.75,metalness=0)=>new T.MeshStandardMaterial({color,map,roughness,metalness,side:T.DoubleSide})
    const fixture=mat(0xffead4);fixture.emissive.set(0xffbf75);fixture.emissiveIntensity=.87
    const glow=new T.MeshBasicMaterial({color:0xffad54,transparent:true,depthWrite:false,blending:T.AdditiveBlending,opacity:.58,map:tex(c=>{
      const g=c.createRadialGradient(128,128,0,128,128,127)
      for(const [t,a] of [[0,1],[.23,.58],[.49,.14],[.77,.035],[1,0]])g.addColorStop(t,'rgba(255,255,255,'+a+')')
      c.fillStyle=g;c.fillRect(0,0,256,256)
    })})
    const panel=new T.MeshBasicMaterial({map:tex(c=>{
      const g=c.createLinearGradient(0,0,192,224)
      for(const [t,a] of [[0,'#ffdb9f'],[.25,'#ffedc6'],[.5,'#e4bf90'],[.86,'#ffe3b7'],[1,'#fff1dd']])g.addColorStop(t,a)
      c.fillStyle=g;c.fillRect(0,0,256,256)
    })})
    const shadow=new T.MeshBasicMaterial({color:0x382317,transparent:true,depthWrite:false,opacity:.49,map:tex(c=>{
      let g=c.createRadialGradient(128,128,0,128,128,127)
      for(let [t,a] of [[0,1],[.55,.77],[.81,.24],[1,0]])g.addColorStop(t,'rgba(255,255,255,'+a+')')
      c.fillStyle=g;c.fillRect(0,0,256,256)
    })})
    return {walnut:mat(0x99603f,wood,.47), oak:mat(0xbb8258,wood,.59), brown:mat(0x683e2d,wood,.53),bronze:mat(0xe2a767,null,.32,.4),iron:mat(0x3e322e,null,.47,.32),metal:mat(0xbcbabb,null,.25,.44),
      stone:mat(0xffefdd,stone,.42),china:mat(0xfffbf7,null,.23),linen:mat(0xfffcff,cloth,.87),damask:mat(0xfffdff,damask,.82),base:mat(0x8b6d5b,cloth),light:fixture,shadow,glow,panel,
      wool:mat(0xcab9ae,cloth),ochre:mat(0xe49e23,cloth),sage:mat(0x9aa996,cloth),curtain:mat(0xb09b89,cloth),suede:mat(0xb29b90,cloth),terracotta:mat(0xc36540,cloth),yellow:mat(0xd39629),green:mat(0x637347),pine:mat(0x385239),
      mirror:mat(0xffffff,mirrorTint(),.17,.14),glass:mat(0xffffff,mirrorTint(true),.16,.12),art:mat(0xffffff,painting(false)),fall:mat(0xffffff,painting(true))}
  }
  const m=palette||(palette=materials())
  if(!m.runner){
    m.mirror.name='specular-mirror';m.stone.name='stone';m.art.name='artwork'
    for(const mat of [m.walnut,m.oak,m.brown])mat.name='walnut'
    // Woven stripes and cross-pile softness. Keep noise isolated from the
    // botanical generator so an upholstery change doesn't move a leaf.
    let state=3581
    const rnd=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296)
    function weave(rug){
      const t=tex((c,n)=>{
        const im=c.createImageData(n,n),p=im.data
        for(let j=0;j<n;j++)for(let i=0;i<n;i++){
          const u=i/n,v=j/n,k=(j*n+i)*4
          const edging=rug?min(u,v,1-u,1-v):min(v,1-v)
          const stripe=rug?abs(edging-.026)<.003||abs(edging-.044)<.002:
            abs(edging-.095)<.015||abs(edging-.158)<.007
          const tread=5*sin(i*.33+cos(j*.19)) + 11*cos(i*2.09+j*.19)+7*sin(j*2.4)
          const q=218+tread+41*(rnd()-.5)+5*sin(j*.17+i*.021)+6*sin(i*.048)*cos(j*.056)
          p[k]=stripe?174:q+7;p[k+1]=stripe?151:q;p[k+2]=stripe?125:q-8;p[k+3]=255
        }
        c.putImageData(im,0,0)
      },512)
      return new T.MeshStandardMaterial({color:rug?0xefe2d1:0xb19d7e,map:t,bumpMap:t,bumpScale:.0019,roughness:.97,side:T.DoubleSide})
    }
    m.runner=weave(false);m.woven=weave(true)
    // Deckled paper, ink and ochre collage in a three-print sequence.
    m.art.map=tex((c,n)=>{
      c.fillStyle='#f5ecda';c.fillRect(0,0,n,n)
      const draw=(color,pts)=>{
        c.fillStyle=color;c.beginPath()
        for(const p of pts)c.lineTo(...p)
        c.closePath();c.fill()
      }
      const ink='#292725',clay='#b1774a',ochre='#c29a52'
      c.save();c.scale(n/768,n/256)
      draw(ochre,[[48,40],[118,40],[130,178],[41,180]])
      draw(ink,[[118,40],[207,43],[214,212],[101,210],[125,155],[82,139],[116,123],[89,92]])
      draw('#8b816b',[[346,45],[455,60],[460,171],[353,166]])
      draw(ink,[[302,94],[360,112],[354,46],[436,43],[424,121],[459,119],[458,178],[420,160],[423,218],[347,199],[302,155]])
      draw(clay,[[561,47],[593,48],[591,211],[552,214]])
      draw(ink,[[602,47],[665,47],[683,213],[602,211]])
      draw(ochre,[[692,47],[717,42],[724,209],[699,211]])
      c.restore()
      for(let i=0;i<43000;i++){
        c.fillStyle=i%2?'#f9ebce27':'#432e2219'
        c.fillRect(rnd()*n,rnd()*n,1+3*rnd(),1.1)
      }
    },768)
    for(const mat of [m.linen,m.damask,m.wool,m.suede,m.sage,m.curtain,m.terracotta]){
      mat.bumpMap=mat.map;mat.bumpScale=.0016;mat.roughness=.93
    }
  }
  let batches,root
  function start(name,x,z,a){
    root=new T.Group();root.name=name;root.position.set(x,0,z);root.rotation.y=a;group.add(root);batches=new Map()
  }
  function put(g,mat,x,y,z,rx=0,ry=0,rz=0){
    if(!batches.has(mat))batches.set(mat,[])
    g.clearGroups()
    if(g.index)g=g.toNonIndexed()
    g.rotateX(rx);g.rotateY(ry);g.rotateZ(rz);g.translate(x,y,z)
    batches.get(mat).push(g)
  }
  function end(){
    for(let [mat,a] of batches){
      let mesh=new T.Mesh(a.length>1?mergeGeometries(a,false):a[0],mat)
      mesh.castShadow=!mat.transparent&&mat!==m.light;mesh.receiveShadow=!mat.transparent
      root.add(mesh)
    }
    batches=null;return root
  }
  const box=(mat,x,y,z,w,h,d,r=0,rx=0,ry=0,rz=0)=>put(r?new RoundedBoxGeometry(w,h,d,r>=.05?3:1,r):new T.BoxGeometry(w,h,d),mat,x,y,z,rx,ry,rz)
  const cyl=(mat,x,y,z,r,h,r2=r,rx=0,rz=0,n=24)=>put(new T.CylinderGeometry(r,r2,h,n),mat,x,y,z,rx,0,rz)
  const ball=(mat,x,y,z,w,h,d,rz=0)=>put(new T.SphereGeometry(1,18,12).scale(w,h,d),mat,x,y,z,0,0,rz)
  function rod(mat,a,b,r){
    let v=V(...b).sub(V(...a)), q=new T.Quaternion().setFromUnitVectors(V(0,1,0),v.clone().normalize())
    put(new T.CylinderGeometry(r,r,v.length(),10).applyQuaternion(q),mat,...V(...a).lerp(V(...b),.5).toArray())
  }
  function shadow(x,z,w,d,y=.022){put(new T.PlaneGeometry(w,d),m.shadow,x,y,z,-PI/2)}
  function meshGrid(mat,mx,my,fn){
    let g=new T.PlaneGeometry(1,1,mx,my), p=g.attributes.position
    for(let i=0;i<p.count;i++)p.setXYZ(i,...fn(i%(mx+1)/mx,Math.floor(i/(mx+1))/my))
    g.computeVertexNormals();put(g,mat,0,0,0)
  }
  function pillow(x,y,z,w,i,mat=m.linen,h=.437){
    const lean=.26+.055*sin(i),slant=.057*cos(i*4)
    function pos(u,v,s){
      const a=Math.sin((u-.5)*PI),b=Math.sin((.5-v)*PI)
      const aa=a*a,bb=b*b,f=(1-aa)*(1-bb)
      const X=a*w*.5*(1+.035*bb),Y=b*h*.5*(1+.059*aa)+slant*X
      const fold=.0055*(aa*aa*sin(44*b+5*a+i)+bb*bb*sin(69*a+6*b+i))
      const Z=s*(.001+min(.102,h*.33)*pow(max(0,f),.41)+sqrt(max(0,f))*(fold*4+.005*sin(a*9+b*4+i)))
      return [x+X,y+Y*cos(lean)+Z*sin(lean),z+Z*cos(lean)-Y*sin(lean)]
    }
    meshGrid(mat,32,22,(u,v)=>pos(u,v,1))
    meshGrid(mat,22,16,(u,v)=>pos(1-u,v,-1))
    let loop=[]
    for(let k=0;k<4;k++)for(let j=0;j<9;j++){
      const q=j/9
      loop.push(V(...pos([q,1,1-q,0][k],[0,q,1,1-q][k],0)))
    }
    put(new T.TubeGeometry(new T.CatmullRomCurve3(loop,true),72,.0045,5,true),mat,0,0,0)
  }
  function sconce(x){
    if(royal){
      rod(m.bronze,[x,1.59,.06],[x,1.59,.228],.021)
      put(new T.TorusGeometry(.155,.012,10,36),m.bronze,x,1.51,.212)
      ball(m.light,x,1.49,.216,.10,.10,.10)
    }else{
      cyl(m.bronze,x,1.33,.017,.077,.031,.077,PI/2)
      rod(m.bronze,[x,1.33,.02],[x,1.33,.142],.018)
      cyl(m.bronze,x,1.38,.14,.068,.095,.028)
      cyl(m.light,x,1.52,.14,.067,.216,.063)
      for(let s of sides)put(new T.TorusGeometry(.067,.006,6,24),m.bronze,x,1.52+s*.108,.14,PI/2)
    }
    put(new T.PlaneGeometry(.46,.57),m.glow,x,1.52,.217)
  }
  function bed(x,z,a=0,w=1.8,which='both'){
    start('Guest bed',x,z,a)
    box(m.woven,0,.011,1.37,w+.62,.018,2.52)
    put(new T.PlaneGeometry(w+.62,2.52),m.woven,0,.0206,1.37,-PI/2)
    shadow(0,1.08,w*1.72,3.22,.023)
    shadow(0,1.19,w*1.48,2.83,.024)
    for(let s of sides)for(let t of [.28,1.93])cyl(m.brown,s*(w/2-.1),.068,t,.043,.13,.032)
    box(m.base,0,.225,1.08,w,.26,1.98,.028)
    box(royal?m.base:m.walnut,0,.715,.055,w+.035,.867,.097,.023)
    for(let i=0;i<4;i++)box(m.wool,(i-1.5)*w*.25,.792,.111,w*.25-.005,.641,.073,.032)
    const artW=min(.545,w*.302)
    if(which!=='none')for(let j=0;j<3;j++){
      const xx=(j-1)*artW*1.12
      box(m.brown,xx,1.732,.04,artW,artW,.05,.006)
      box(m.china,xx,1.732,.066,artW-.023,artW-.023,.005)
      const paper=new T.PlaneGeometry(artW*.76,artW*.76),uv=paper.attributes.uv
      for(let i=0;i<uv.count;i++)uv.setX(i,(j+uv.getX(i))/3)
      put(paper,m.art,xx,1.732,.069)
    }
    if(royal){
      for(let j=0;j<4;j++)for(let t of sides)rod(m.bronze,[(j-2)*w/4,1.665+t*.53,.091],[(j-1)*w/4,1.665-t*.53,.091],.007)
      for(let s of sides)for(let k=0;k<4;k++)box(m.brown,s*(w/2+.04+k*.046),1.275,.041,.031,1.89,.074)
    }
    box(m.linen,0,.48,1.083,w-.008,.25,1.956,.063)
    function sheet(u,v,fold=false){
      const f=u*2-1,fall=max(0,(abs(f)-.79)/.21),foot=max(0,(v-.865)/.135)
      const drop=max(fall,foot),s=Math.sign(f)
      const wave=.008*sin(11*f+v*9)+.004*sin(26*f+v*11)+.011*sin(42*f+v*21)*(1-v)**3
        +.006*cos(8*v-18*f+3*sin(f*5+v*4))+.007*abs(f)**4*cos(65*v+10*f)
      const hem=.013*sin(95*v+5*f+sin(38*v))+.009*cos(56*v+f*7)
      const end=.008*sin(84*f+7*v+sin(18*f))+.005*cos(39*f+v*8)
      const X=s*(min(abs(f)/.79,1)*(w/2-.055)+.092*sin(fall*1.57)+fall*hem+fall*foot*.056)
      const Y=.651+wave+.003*cos(v*29+f*11)-.282*drop**1.72+hem*abs(f)**8+end*v**11
      const Z=.27+1.736*min(v/.865,1)+.093*sin(foot*1.57)+foot*end+.042*foot*fall
      if(!fold)return [X,Y,Z]
      return [X+s*fall*.016,Y+.019+.008*cos(f*8)+.010*sin(v*41),Z+.009*sin(f*3)]
    }
    meshGrid(m.damask,88,100,(u,v)=>sheet(u,v))
    meshGrid(m.linen,76,12,(u,v)=>sheet(u,.132+.128*v,true))
    put(new T.TubeGeometry(new T.CatmullRomCurve3(Array.from({length:57},(_,k)=>V(...sheet(k/56,.26,true)))),68,.011,8),m.linen,0,0,0)
    // Folded throw follows the duvet, with a thicker rolled edge and a
    // relaxed, asymmetric drape over both sides of the bed.
    function blanket(u,v){
      const f=u*2-1,t=max(0,(abs(f)-.79)/.21)
      const [x,y,z]=sheet(u,.537+.262*v+.009*cos(f*4)+.006*f)
      return [x+Math.sign(f)*t*(.045+.005*cos(v*17+f)),
        y+.027+.008*cos(v*11+f*3)+.004*sin(v*22-f*6)+.006*sin(19*f+v*4)-.074*t*t,
        z+.004*sin(f*11)+.006*t*sin(v*9)]
    }
    meshGrid(m.runner,80,24,blanket)
    for(let v of [0,1])put(new T.TubeGeometry(new T.CatmullRomCurve3(Array.from({length:69},(_,j)=>V(...blanket(j/68,v)))),78,.008,6),m.runner,0,0,0)
    const count=w<1.32?1:2
    for(let j=0;j<count;j++){
      const cx=(j-(count-1)*.5)*w/count
      pillow(cx,.875,.247,w/count*.88,j);pillow(cx,.831,.467,w/count*.81,j+2)
    }
    if(count===2){
      pillow(-w*.115,.793,.656,.44,5,m.sage,.31)
      pillow(w*.116,.784,.689,.39,6,m.terracotta,.275)
    }else pillow(0,.779,.657,.433,5,m.sage,.245)
    for(let s of sides){
      if(which==='none'||which==='left'&&s>0||which==='right'&&s<0)continue
      let xx=s*(w/2+.286)
      sconce(xx)
      box(m.stone,xx,.485,.261,.484,.175,.40,.012)
      box(m.walnut,xx,.485,.469,.455,.142,.018,.004)
      for(let l of sides)for(let r of sides)rod(m.iron,[xx+l*.184,.398,.26+.16*r],[xx+l*.184,.02,.26-.16*r],.012)
      box(m.bronze,xx,.823,.026,.17,.077,.018)
      for(let k of sides)box(m.stone,xx+.042*k,.823,.041,.055,.052,.012)
      shadow(xx,.272,.63,.549,.023)
      if(s<0){
        box(m.base,xx,.588,.246,.242,.029,.18,.004,0,.15)
        box(m.linen,xx,.615,.246,.214,.024,.153,.003,0,-.078)
        box(m.sage,xx,.629,.246,.22,.005,.159,.001,0,-.078)
        cyl(m.china,xx,.663,.246,.045,.066,.041)
        cyl(m.base,xx,.697,.246,.036,.002)
      }else{
        cyl(m.stone,xx,.58,.261,.118,.014)
        put(new T.LatheGeometry([[0,0],[.045,0],[.062,.06],[.056,.11],[.028,.139],[.026,.178],[.019,.178],[.018,.143]].map(p=>new T.Vector2(...p)),24),m.sage,xx,.587,.261)
        for(let j=0;j<3;j++){
          const dx=.067*(j-1),dy=.888+j*.045
          rod(m.pine,[xx,.739,.261],[xx+dx,dy,.26+.02*j],.0023)
          ball(m.green,xx+dx+.014,dy-.016,.26+.02*j,.02,.04,.013,-.58)
          ball(m.pine,xx+dx-.016,dy+.015,.26+.02*j,.021,.043,.011,.64)
        }
      }
    }
    return end()
  }
  function sofa(x,z,a=0,w=2.18){
    start('Lounge sofa',x,z,a);shadow(0,.46,w*1.43,1.38)
    let pad=royal?m.suede:m.wool
    box(m.brown,0,.116,.463,w-.19,.14,.715,.022)
    box(pad,0,.219,.464,w,.166,.884,.052)
    box(pad,0,.534,.139,w,.592,.233,.065,-.08)
    for(let s of sides){
      box(pad,(w/2-.081)*s,.46,.48,.162,.449,.87,.044)
      let side=(w-.35)/2
      box(pad,s*side*.5,.365,.581,side-.012,.163,.676,.055)
      box(pad,s*side*.5,.834,.143,side-.016,.133,.21,.047)
      if(!royal){
        box(pad,s*side*.5,.64,.281,side-.014,.469,.143,.071,-.20)
        box(m.suede,s*(side-.211),.601,.428,.315,.328,.147,.072,-.29,-s*.29,s*.089)
      }else{
        box(m.wool,s*side*.5,.636,.294,side-.016,.463,.142,.071,-.2)
        box(m.brown,s*(side-.21),.604,.451,.34,.329,.154,.073,-.282,s*-.27,s*.053)
      }
    }
    return end()
  }
  function seat(x,z,a=0,w=.78,color){
    start('Armchair',x,z,a);shadow(0,0,w*1.38,1.1)
    const pad=m[color]||(royal?m.terracotta:m.ochre)
    for(let s of sides)for(let q of sides)rod(royal?m.brown:m.iron,[s*w*.421,.009,q*.337],[s*w*.323,.319,q*.247],royal?.029:.012)
    box(pad,0,.322,.025,w,.136,.693,.055)
    box(pad,0,.427,.071,w-.145,.12,.621,.057,.058)
    box(pad,0,.61,-.281,w-.061,.57,.172,.078,-.18)
    // A compressed seat and taut, softly rounded upholstered back.
    meshGrid(pad,22,16,(u,v)=>{
      const x=2*u-1,z=2*v-1
      return [x*(w*.5-.130),.485-.016*z+.014*(1-x*x)*(1-z*z)+.004*sin(16*x)*z*z,.071+.255*z]
    })
    pillow(0,.599,-.126,w*.63,4,m.wool,.254)
    for(let h of [.375,.478]){
      const ring=Array.from({length:48},(_,j)=>{
        const t=j*PI/24,corner=v=>Math.sign(v)*abs(v)**.22
        let z=.071+.287*corner(sin(t))
        return V((w*.5-.095)*corner(cos(t)),h-.058*(z-.071),z)
      })
      put(new T.TubeGeometry(new T.CatmullRomCurve3(ring,true),52,.006,5,true),pad,0,0,0)
    }
    for(let s of sides){
      box(pad,s*(w*.5-.084),.531,.028,.11,.31,.61,.052,.17,s*-.044,-s*.062)
      if(royal)box(m.brown,s*(w*.5-.025),.275,0,.044,.071,.676,.02)
    }
    return end()
  }
  function table(x,z,a=0,w=1.13){
    start('Coffee table',x,z,a)
    const d=min(.65,w*.59)
    shadow(0,0,w*1.48,d*1.52)
    if(royal||w<.732){
      const r=w/2
      cyl(m.stone,0,.423,0,r,.035,r,0,0,48)
      put(new T.TorusGeometry(r*.773,.012,8,40),royal?m.bronze:m.iron,0,.019,0,PI/2)
      for(let j=0,n=royal?24:3;j<n;j++){
        let t=j*2*PI/n
        cyl(royal?m.bronze:m.iron,r*.773*cos(t),.211,r*.773*sin(t),.009,.389)
      }
      if(royal)cyl(m.brown,0,.307,0,r*.80,.198)
    }else{
      box(m.stone,0,.417,0,w,.038,d,.011)
      for(let s of sides){
        box(m.iron,0,.02,(d/2-.02)*s,w,.03,.026)
        box(m.iron,(w/2-.02)*s,.02,0,.027,.03,d)
        for(let q of sides)box(m.iron,(w/2-.02)*s,.212,(d/2-.02)*q,.024,.395,.024)
      }
      cyl(m.stone,-w*.17,.455,0,.136,.025,.099)
      for(let j=0;j<6;j++)ball([m.yellow,m.sage,m.terracotta][j%3],-w*.17+.073*cos(j*1.25),j===5?.525:.485,.073*sin(j*1.25),.04,.038,.04)
    }
    return end()
  }
  function lamp(x,z,a=0,w=.48){
    start('Tripod floor lamp',x,z,a)
    shadow(0,0,w*1.61,w*1.61)
    for(let j=0;j<3;j++){
      let t=j*PI*2/3
      rod(m.iron,[w*.464*cos(t),.008,w*.464*sin(t)],[-.048*cos(t),1.39,-.048*sin(t)],.012)
    }
    put(new T.CylinderGeometry(w/2,w/2,.301,44,1,true),m.iron,0,1.527,0)
    cyl(m.brown,0,1.592,0,w/2-.005,.004)
    put(new T.TorusGeometry(w/2,.004,6,44),m.bronze,0,1.676,0,PI/2)
    cyl(m.light,0,1.6,0,.017,.022)
    cyl(m.light,0,1.376,0,w/2-.013,.004)
    return end()
  }
  function desk(x,z,a=0,w=1.33){
    start('Writing desk',x,z,a)
    shadow(0,.41,w*1.48,.916)
    for(let s of sides){
      let xx=(w/2-.018)*s
      for(let b of sides){
        rod(royal?m.bronze:m.iron,[xx,0,.334+.254*b],[xx,.852,.337+.187*b],.014)
      }
      box(royal?m.bronze:m.iron,xx,.851,.337,.026,.028,.407)
      box(m.iron,xx,.107,.34,.026,.022,.451)
    }
    box(m.stone,0,.722,.328,w-.041,.106,.497,.009)
    box(m.walnut,0,.715,.578,w-.082,.075,.009)
    box(m.brown,-w*.287,.782,.314,.269,.015,.201,.006,0,.093)
    box(m.stone,-w*.284,.792,.317,.247,.007,.173,.002,0,.093)
    rod(m.bronze,[-w*.285,.801,.289],[-w*.236,.801,.369],.007)
    shadow(0,.798,.73,.824)
    for(let s of sides)for(let q of sides){
      let X=s*.219,Z=.796+q*.217
      rod(m.brown,[X,.034,Z],[s*.187,.45,.796+q*.16],.017)
      cyl(m.bronze,X,.033,Z,.018,.061)
    }
    box(m.suede,0,.446,.787,.487,.123,.448,.05)
    box(m.suede,0,.652,.987,.492,.448,.081,.04,.147)
    return end()
  }
  function tv(x,z,a=0,w=1.83,variant='wall'){
    start('Media panel',x,z,a)
    let div=variant==='divider',H=div?2.37:2.19
    if(div&&royal){
      box(m.brown,0,H*.5,.067,w,H,.11)
      let n=Math.ceil(w/.058)
      for(let j=0;j<n;j++)box(m.iron,(j+.5-n/2)*w/n,H*.5,.145,w/n*.66,H,.05)
    }else{
      box(m.walnut,0,.464,.048,w,.904,.096)
      for(let s of sides)box(m.walnut,(w/2-.046)*s,H/2,.062,.092,H,.12)
      box(m.walnut,0,H-.046,.062,w,.09,.123)
      box(m.light,0,H-.097,.069,w-.19,.011,.052)
      if(!div)box(m.mirror,0,(H+.784)*.5,.028,w-.184,H-1,.05)
      else box(m.iron,0,1.94,.053,.034,.83,.049)
    }
    let tw=min(w-.244,royal?1.59:1.178),th=tw*.5625
    const front=div?.217:.115
    box(m.iron,0,1.475,front,tw+.043,th+.047,.068,.012)
    m.glass.roughness=.34
    box(m.glass,0,1.475,front+.035,tw,th,.007,.002)
    box(m.bronze,0,1.475-.28125*tw-.011,front+.037,.041,.006,.009)
    return end()
  }
  function wardrobe(x,z,a=0,w=1.62){
    start('Wardrobe',x,z,a)
    let n=max(1,Math.round(w/.549)),sw=(w-.063)/n
    shadow(0,.421,w*1.46,.861)
    box(m.brown,0,1.15,.274,w-.012,2.3,.536,.016)
    box(royal?m.brown:m.walnut,0,2.3,.286,w,.072,.571,.008)
    for(const s of sides)for(let k=0;k<11;k++)box(m.walnut,s*(w*.5-.001),1.15,.035+k*.049,.018,2.23,.033)
    for(let j=0;j<n;j++){
      let cx=(j-(n-1)*.5)*sw
      box(royal?m.brown:m.walnut,cx,1.157,.553,sw-.009,2.192,.042,.005)
      box(royal?m.brown:j===1?m.mirror:m.walnut,cx,1.161,.581,sw-.106,2.033,.015,.004)
      box(m.bronze,cx+(j%2?-.5:.5)*(sw-.103),1.153,.59,.018,.448,.019,.005)
    }
    return end()
  }
  function curtains(x,z,a=0,w=2.55){
    start('Pleated drapery',x,z,a)
    const h=2.74,b=min(.692,w*.245)
    for(let s of sides){
      let loopCount=max(4,Math.round(b*9))
      meshGrid(royal?m.base:m.curtain,loopCount*14,22,(u,v)=>{
        const t=u*loopCount*PI*2+.22*sin(v*6.9+u*2.6)+.43*cos(13*u+s+v*2)
        return [(w/2-b/2)*s+(u-.5)*b*(.935+.06*v)+.012*sin(v*7+s),h*(1-v)+.034+pow(v,6)*.015*sin(t),.12+(.068+.012*v)*cos(t)+.009*sin(2*t)+.012*cos(u*7+s)*sin(v*6)]
      })
      meshGrid(m.linen,32,13,(u,v)=>[(w/2-b)*s+(u-.5)*.116,h*(1-v)+.047,.05+.024*cos(u*18.85+.31*v)])
    }
    return end()
  }
  function plant(x,z,a=0,w=.49){
    start('Potted foliage',x,z,a)
    const h=w*1.42
    shadow(0,0,w*1.1,w*1.1)
    const shape=[[0,.01],[.18,.01],[.20,.022],[.22,.09],[.247,.353],[.244,.377],[.223,.377],[.221,.335]]
    put(new T.LatheGeometry(shape.map(([r,y])=>new T.Vector2(r*w,y*h)),36),m.wool,0,0,0)
    cyl(m.iron,0,h*.35,0,w*.224,.016)
    for(let j=0;j<31;j++){
      const t=j*2.4,r=w*(.074+.231*random()),H=h*(.485+.827*j/31+.116*random())
      const stem=[cos(t)*r,H,sin(t)*r]
      rod(m.pine,[.018*cos(t),h*.35,.018*sin(t)],stem,w*.006)
      const reach=w*(.33-.104*j/31),rise=h*(.024+.17*j/31)
      meshGrid(j%3?m.green:m.pine,6,10,(u,v)=>{
        const k=sin(pow(v,.83)*PI),p=(u-.5)*k*w*(.205+.03*cos(j)),R=v*reach+r
        const y=H+rise*v+(.093*k-.063*v)*h-abs(p)*.45+p*sin(t+v)
        return [cos(t)*R+sin(t)*p,y,sin(t)*R-cos(t)*p]
      })
    }
    return end()
  }
  // Continuous ceramic shells with rolled rims, sloping sides and visible drains
  function vessel(w,d,h,y,z,round=false){
    const exponent=round?1:.326
    const edge=v=>Math.sign(v)*pow(abs(v),exponent)
    const profile=[[.46,.05],[.5,.884],[.496,.978],[.485,1],[.451,1],[.443,.978],[.425,.872],[.359,.21],[.332,.141],[.313,.112],[.198,.103],[.001,.101]]
    meshGrid(m.china,88,profile.length-1,(u,v)=>{
      let [k,b]=profile[Math.round(v*(profile.length-1))]
      return [w*k*edge(cos(u*2*PI)),y+h*b,z+d*k*edge(sin(u*2*PI))]
    })
    cyl(m.metal,0,y+h*.109,z,w*.027,.011)
  }
  function tub(x,z,a=0,w=1.84,circle=false){
    start('Whirlpool bath',x,z,a)
    const d=circle?w:.93
    shadow(0,0,w*1.41,d*1.46)
    if(circle){
      put(new T.CylinderGeometry(w*.497,w*.497,.534,68,1,true),m.walnut,0,.267,0)
      for(let j=0;j<66;j++){
        let t=j*PI/33
        cyl(m.brown,.497*w*sin(t),.27,.497*w*cos(t),.005,.493,.005,0,0,6)
      }
    }else{
      for(let s of sides)box(m.stone,0,.26,.46*s,w-.11,.397,.013)
      for(let s of sides){
        box(m.walnut,0,.265,.433*s,w,.53,.061)
        box(m.walnut,(w/2-.032)*s,.265,0,.063,.53,.92)
      }
    }
    const L=w-.091,D=d-.087
    meshGrid(m.oak,88,1,(u,v)=>{
      let X=cos(u*2*PI),b=sin(u*2*PI),f=circle?1:max(abs(X),abs(b)),edge=t=>circle?t:Math.sign(t)*pow(abs(t),.326)
      return v===0?[w*.499*X/f,.528,d*.499*b/f]:[L*.479*edge(X),.528,D*.479*edge(b)]
    })
    vessel(L,D,.473,.081,0,circle)
    for(let j=0;j<10;j++){
      let t=(j+.5)*PI/5,k=circle?1:.326,edge=a=>Math.sign(a)*pow(abs(a),k)
      ball(m.metal,.396*L*edge(cos(t)),.357,.396*D*edge(sin(t)),.031,.031,.031)
    }
    if(!circle){
      // Stone ledge and folded linens against the long tiled wall.
      const back=.462
      box(m.stone,0,1.018,back-.072,w*.69,.036,.16,.007)
      for(let s of sides)box(m.bronze,s*w*.266,.987,back-.072,.023,.038,.132)
      for(let j=0;j<3;j++){
        const x=w*(.113+j*.059),h=.132+j*.023
        cyl(j===2?m.walnut:m.iron,x,1.036+h*.5,back-.081,.032,h,.032,0,0,24)
        cyl(m.china,x,1.045+h*.5,back-.081,.0325,h*.42)
        cyl(m.bronze,x,1.051+h,back-.081,.014,.033)
      }
      for(let j=0;j<3;j++){
        const x=-w*.184
        box(j===1?m.wool:m.linen,x,1.061+.047*j,back-.083,.302,.047,.154,.018)
        for(let s of sides)box(m.wool,x+.103*s,1.061+.047*j,back-.161,.009,.034,.003)
      }
    }
    let fx=circle?0:-w*.251,fz=-d*.457
    rod(m.metal,[fx,.529,fz],[fx,.72,fz],.023)
    rod(m.metal,[fx,.72,fz],[fx,.727,fz+.21],.023)
    for(let s of sides)cyl(m.metal,fx+s*.121,.561,fz,.031,.061)
    return end()
  }
  function bathroom(x,z,a=0,w=1.25){
    start('Vanity and mirror',x,z,a)
    shadow(0,.271,w*1.46,.95)
    const ring=style===2||style===3
    for(let s of sides)for(let q of sides){
      let u=(w/2-.091)*s
      rod(m.bronze,[u,.01,.303+q*.223],[u,.616,.303-q*.213],.019)
    }
    box(m.walnut,0,.635,.292,w-.022,.18,.536,.012)
    box(m.stone,0,.747,.292,w,.052,.573,.009)
    box(m.stone,0,.678,.566,w,.098,.041,.006)
    box(m.stone,0,.841,.035,w,.155,.044,.007)
    vessel(min(w*.636,.675),.363,.114,.753,.352)
    cyl(m.metal,0,.895,.129,.02,.26)
    rod(m.metal,[0,1.004,.129],[0,1.004,.287],.015)
    rod(m.metal,[0,1.025,.129],[.064,1.051,.122],.009)
    if(ring){
      let r=min(.443,w*.414)
      cyl(m.iron,0,1.616,.041,r,.065,r,PI/2,0,64)
      cyl(m.light,0,1.616,.077,r-.019,.01,r-.019,PI/2,0,64)
      cyl(m.mirror,0,1.616,.088,r-.052,.014,r-.052,PI/2,0,64)
    }else{
      box(m.panel,0,1.656,.022,w-.048,1.05,.036)
      box(m.bronze,0,1.656,.052,w-.073,1.026,.029,.005)
      box(m.mirror,0,1.656,.066,w-.086,1.013,.012)
    }
    for(let j=0;j<3;j++){
      const xx=-w*.438+j*.015,z=.208+j*.054
      cyl(m.iron,xx,.823+.009*j,z,.022,.097+.018*j)
      cyl(m.china,xx,.822+.009*j,z,.0226,.04)
      cyl(m.bronze,xx,.88+.018*j,z,.015,.018)
    }
    rod(m.iron,[-w*.308,.683,.586],[w*.308,.683,.586],.011)
    for(let s of sides){
      rod(m.iron,[w*.308*s,.683,.586],[w*.308*s,.683,.531],.011)
      box(m.linen,s*.137,.521,.58,.254,.353,.039,.017)
      const towel=(u,v)=>[s*.137+(u-.5)*.251,.677-.324*v+.005*sin(u*7+s)*v,
        .603+.004*cos(7*PI*u+s)*v+.007*sin(v*4+u*3)]
      meshGrid(m.linen,24,8,towel)
      for(const k of [.82,.865])meshGrid(m.wool,24,1,(u,v)=>{
        const p=towel(u,k+v*.013);p[2]+=.001;return p
      })
    }
    return end()
  }
  return {bed,sofa,seat,desk,table,plant,tv,wardrobe,curtains,tub,bathroom,lamp}
}



