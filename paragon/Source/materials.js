// Real-world surface scales in metres. The same three small texture sets serve
// all the residences, including meshes that arrived from the geometry worker.
const libraries=new WeakMap(), finished=new WeakSet()

// The colour maps are generated once at scene startup. Keep all randomness
// local so the offline viewer and independent room exports have identical grain.
export function makeFinishes(T,renderer){
  let seed=251378
  const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)|0)/4294967296+.5)
  const n=1024,mask=n-1
  function sheet(name,draw,w=n,h=n){
    const canvas=document.createElement('canvas')
    canvas.width=w;canvas.height=h
    draw(canvas.getContext('2d'))
    const t=new T.CanvasTexture(canvas)
    t.colorSpace=T.SRGBColorSpace
    t.wrapS=t.wrapT=T.RepeatWrapping
    t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy())
    t.name=name
    return t
  }
  function field(...layers){
    const a=new Float32Array(n*n)
    for(const [w,h,amount] of layers)layer(a,n,w,h,amount,random)
    return a
  }
  // Cut the veneer across slightly curved growth rings. Stagger both joints
  // and colour along the oak boards, with a narrow bevel along every edge.
  const figure=field([8,3,19],[34,6,6],[124,13,1.8],[303,55,.68])
  const fibre=field([35,3,14],[88,8,12],[330,18,19],[721,67,17])
  const tones=Array.from({length:24},()=>random()*20-10)
  const panel=new Uint8Array(n),offset=new Uint16Array(n),edge=new Float32Array(n)
  for(let x=0;x<n;x++){
    const plank=x*12/n,i=Math.floor(plank),u=plank-i
    panel[x]=i;offset[x]=(i*183+i*i*13)&mask
    edge[x]=u<.011?-49:u<.021?12:u>.991?-24:0
  }
  function timber(c,oak){
    const im=c.createImageData(n,n),p=im.data
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const v=oak?(y+offset[x])&mask:y
      const j=x+n*v,k=(x+n*y)*4
      const ring=x+figure[j],ix=(Math.round(ring)&mask)+n*v
      const phase=ring*(oak?81:112)/n
      const u=phase-Math.floor(phase)
      const latewood=1-u*u
      const seam=oak?(v%512===0?-43:v%512===1?8:edge[x]):0
      const tone=oak?tones[panel[x]*2+(v>>9)]:0
      const grain=1.26*fibre[ix]+.73*fibre[j]+10*(random()-.5)+
        8*(u-.5)-14*latewood**9+1.15*figure[j]
      const q=seam+tone+grain*(oak?.67:1.02)
      p[k]=(oak?204:133)+q
      p[k+1]=(oak?163:86)+.91*q
      p[k+2]=(oak?117:56)+.74*q
      p[k+3]=255
    }
    c.putImageData(im,0,0)
  }
  const boards=sheet('Staggered white oak',c=>timber(c,true))
  const walnut=sheet('Quarter-cut walnut',c=>timber(c,false))
  // Calacatta veins are contour lines in a warped, periodic mineral field.
  // A second, displaced fracture supplies intermittent amber inclusions.
  const folds=field([4,3,125],[8,7,53],[21,25,24],[59,55,11],[153,137,5],[367,320,3])
  const clouds=field([6,6,25],[23,19,12],[81,63,6],[273,215,4])
  const stone=sheet('Ivory marble',c=>{
    const im=c.createImageData(n,n),p=im.data
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const k=y*n+x,j=k*4,m=clouds[k],d=folds[k],v=x+2*y+d*2.35
      const a=Math.abs(v-Math.round(v/n)*n)
      const branch=x+y+216+d*1.36+3.6*m
      const b=Math.abs(branch-Math.round(branch/n)*n)
      const crack=a+8.1*m+1.47*d
      const fracture=.26+.74*Math.min(1,Math.abs(m)*.114)
      const silver=fracture*(75/(1+a*a*.19)+55/(1+a*a*.0032)+24/(1+a*a*.00018)+
          47/(1+crack*crack*.05)+32/(1+b*b*.021))
      const honey=(.54+.4*Math.max(-1,Math.min(1,d*.035)))*68/(1+b*b*.41)
      const q=.53*m+5*(random()-.5)-silver
      p[j]=244+q-.38*honey;p[j+1]=237+q-.79*honey;p[j+2]=225+q-honey;p[j+3]=255
    }
    c.putImageData(im,0,0)
  })
  const layers=field([4,41,22],[15,171,28],[46,472,18],[152,616,12])
  const slab=sheet('Vein-cut travertine',c=>{
    const im=c.createImageData(n,n),p=im.data
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const k=y*n+x,j=k*4
      const s=layers[x+n*((y+Math.round(folds[k]*.18))&mask)]
      const q=s+.8*clouds[k]+15*(random()-.5)
      p[j]=206+q;p[j+1]=180+q;p[j+2]=155+.94*q;p[j+3]=255
    }
    c.putImageData(im,0,0)
    for(let i=0;i<6800;i++){
      const x=Math.floor(n*random()),y=Math.floor(n*random()),size=.35+random()**5*2.35
      c.fillStyle='#74563a83';c.beginPath();c.ellipse(x,y,size*1.65,size*.71,0,0,6.2832);c.fill()
      c.fillStyle='#fff9e99d';c.fillRect(x-size,y+size*.65,size*2,.8)
    }
  })
  const grout=sheet('Honed stone tile',c=>{
    const w=n/4
    for(let x=0;x<n;x+=w)for(let y=0;y<n;y+=w){
      c.drawImage(slab.image,Math.floor(random()*3)*w,Math.floor(random()*3)*w,w,w,x,y,w,w)
      c.fillStyle='#776b5db0';c.fillRect(x,y,w,1.45);c.fillRect(x,y,1.45,w)
      c.fillStyle='#fff6e949';c.fillRect(x,y+1.45,w,.96);c.fillRect(x+1.45,y,.96,w)
    }
  })
  function print(c,cool){
    const colours=cool?['#ede2cf','#779998','#425864','#d3a778','#263842','#b3b49e']:
      ['#e9d9c1','#b47145','#5f6251','#d19c68','#292c2a','#c6b8a5']
    c.fillStyle=colours[0];c.fillRect(0,0,1024,512)
    const shape=(i,path)=>{c.fillStyle=colours[i];c.fill(new Path2D(path))}
    if(cool){
      shape(1,'M0 188 Q192 29 416 161 T1024 104 V512 H0Z')
      shape(2,'M0 396 C272 224 566 306 1024 155 V512 H0Z')
      shape(5,'M0 422 Q406 302 624 407 T1024 310 V512 H0Z')
      shape(4,'M460 512 Q890 338 1024 383 V512Z')
      c.fillStyle=colours[3];c.beginPath();c.arc(738,115,62,0,6.284);c.fill()
    }else{
      shape(1,'M0 0 H422 C372 185 295 174 244 237 Q145 304 0 268Z')
      shape(3,'M0 512 V370 C269 137 540 147 586 295 Q610 440 424 512Z')
      shape(2,'M622 0 C499 142 657 311 853 206 L1024 83 V0Z')
      shape(4,'M1024 132 Q822 218 715 512 H1024Z')
      shape(5,'M614 512 Q686 256 854 285 Q728 331 739 512Z')
    }
    c.strokeStyle='#32291ee0';c.lineWidth=2.1;c.stroke(new Path2D(cool?
      'M-20 329 Q268 216 517 266 T1090 122':'M90 540 Q266 176 511 239 T1060 20'))
    const im=c.getImageData(0,0,1024,512),p=im.data
    for(let j=0;j<p.length;j+=4){
      const k=j>>2,q=clouds[k]+12*(random()-.5)+((k&1)?2:-2)
      p[j]+=q;p[j+1]+=q;p[j+2]+=q
    }
    c.putImageData(im,0,0)
  }
  const clay=sheet('Earth forms',c=>print(c,false),1024,512)
  const river=sheet('Tidal study',c=>print(c,true),1024,512)
  return {boards,walnut,stone,slab,grout,clay,river}
}

// Smooth periodic noise with independent counts along each axis. Long, narrow
// cells give wood vessels and natural irregularities along individual yarns.
function layer(field,n,nx,ny,amount,random){
  const seeds=new Float32Array(nx*ny)
  for(let k=0;k<seeds.length;k++)seeds[k]=amount*(random()-.5)
  const row=new Float32Array(nx+1)
  const index=new Uint16Array(n),blend=new Float32Array(n)
  for(let x=0;x<n;x++){
    const u=x*nx/n,i=Math.floor(u),t=u-i
    index[x]=i;blend[x]=t*t*(3-2*t)
  }
  for(let y=0;y<n;y++){
    const v=y*ny/n,b=Math.floor(v),a=b*nx,c=((b+1)%ny)*nx
    let f=v-b;f*=f*(3-2*f)
    for(let x=0;x<nx;x++)row[x]=seeds[a+x]+f*(seeds[c+x]-seeds[a+x])
    row[nx]=row[0]
    for(let x=0;x<n;x++){
      const i=index[x]
      field[y*n+x]+=row[i]+blend[x]*(row[i+1]-row[i])
    }
  }
}

function swatch(T,renderer,kind,n){
  let state=314159
  const random=()=>((state=(Math.imul(state,1664525)+1013904223)|0)/4294967296+.5)
  const height=new Float32Array(n*n),tone=new Float32Array(n*n)
  const layers=(plane,...terms)=>{for(const [x,y,s] of terms)layer(plane,n,x,y,s,random)}
  if(kind==='weave'){
    layers(tone,[12,14,.16],[113,17,.34],[21,122,.32],[287,264,.21])
    // An eight-texel thread rises above its neighbour on alternate crossings.
    // Offset the fibres to soften the regularity of the loom.
    const strand=new Float32Array(8),jitter=new Float32Array(n)
    for(let i=0;i<8;i++)strand[i]=Math.sin(Math.PI*(i+.5)/8)
    for(let i=0;i<n;i++)jitter[i]=Math.round(1.2*Math.sin(i*6*Math.PI/n)+.64*Math.cos(i*24*Math.PI/n))
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const k=y*n+x,u=x+jitter[y],v=y+jitter[x]
      const warp=strand[u&7],weft=strand[v&7],over=((u^v)&8)!==0
      const thread=over?warp*(.66+.34*weft):weft*(.66+.34*warp)
      height[k]=thread-.56+.22*(random()-.5)+tone[k]*.44
      tone[k]+=.72*height[k]+.25*(random()-.5)
    }
  }else if(kind==='grain'){
    layers(tone,[34,4,.26],[152,11,.34],[413,22,.27],[706,103,.23])
    layers(height,[318,23,.17],[770,100,.61])
    for(let k=0;k<n*n;k++){
      // Pinpricks of open grain interrupt the more even satin finish.
      const pore=Math.max(0,-height[k]-.19)*3.6
      tone[k]+=.48*height[k]-pore+.14*(random()-.5)
      height[k]+=tone[k]*.32-pore+.085*(random()-.5)
    }
  }else{
    layers(tone,[7,7,.33],[27,27,.25],[96,96,.24],[238,238,.29])
    for(let k=0;k<n*n;k++){
      const grit=random()-.5
      height[k]=.52*grit+.39*tone[k]-(random()<.018?.48:0)
      tone[k]+=.27*grit
    }
  }
  // RG contains signed surface slopes, B fibre colour and A roughness.
  // Mipmaps average the slopes back to a flat surface at long distances.
  const bytes=new Uint8ClampedArray(n*n*4),mask=n-1,plane=n*n-1
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const k=y*n+x,i=k*4
    bytes[i]=128+141*(height[y*n+((x-1)&mask)]-height[y*n+((x+1)&mask)])
    bytes[i+1]=128+141*(height[(k-n)&plane]-height[(k+n)&plane])
    bytes[i+2]=128+156*tone[k]
    bytes[i+3]=128-141*height[k]+46*tone[k]+36*(random()-.5)
  }
  const tex=new T.DataTexture(new Uint8Array(bytes.buffer),n,n)
  tex.name='Interior surface / '+kind
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.magFilter=T.LinearFilter
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.generateMipmaps=true
  tex.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy())
  tex.needsUpdate=true
  return tex
}

// Triplanar blending keeps the thread spacing continuous around a rounded
// armrest, on cushion piping and over the side of a folded duvet. Perturb the
// normal in its tangent plane before Three's direct and indirect light passes.
const surfaceGLSL=`
  vec3 surfaceN=inverseTransformDirection(normal,viewMatrix);
  vec3 weights=surfaceN*surfaceN;
  weights=weights*weights*weights;
  weights/=dot(weights,vec3(1.));
  vec3 metric=roomPosition*finishParams.x;
  vec4 alongX=texture2D(finishTexture,metric.zy);
  vec4 alongY=texture2D(finishTexture,metric.xz);
  vec4 alongZ=texture2D(finishTexture,metric.xy);
  vec2 channel=alongX.ba*weights.x+alongY.ba*weights.y+alongZ.ba*weights.z-128./255.;
  alongX.rg-=128./255.;alongY.rg-=128./255.;alongZ.rg-=128./255.;
  vec3 slope=vec3(0.,alongX.g,alongX.r)*weights.x+
             vec3(alongY.r,0.,alongY.g)*weights.y+
             vec3(alongZ.rg,0.)*weights.z;
  slope-=surfaceN*dot(surfaceN,slope);
  diffuseColor.rgb*=1.+channel.x*finishParams.y;
  roughnessFactor=clamp(roughnessFactor+channel.y*finishParams.z,.085,1.);
  normal=normalize(normal+mat3(viewMatrix)*slope*finishParams.w);
`

// Continuous metre-scale veneer and stone instead of repeating an entire
// slab over every drawer face, countertop edge and narrow piece of trim.
const cutGLSL=`
  vec3 pCut=roomPosition*cutScale;
  vec3 faceX=texture2D(map,pCut.zy+vec2(.28,.12)).rgb;
  vec3 faceY=texture2D(map,pCut.xz+vec2(.18,.46)).rgb;
  vec3 faceZ=texture2D(map,pCut.xy+vec2(.31,.12)).rgb;
  diffuseColor.rgb*=faceX*weights.x+faceY*weights.y+faceZ*weights.z;
`

function surface(T,mat,texture,span,colour,rough,relief,cut=0){
  // Preserve the unit's existing shaded light volume and contact shadows.
  const install=mat.onBeforeCompile,key=mat.customProgramCacheKey()
  mat.customProgramCacheKey=()=>key+'-surface-1-'+(cut?'cut':'uv')
  mat.onBeforeCompile=function(shader,renderer){
    install.call(this,shader,renderer)
    shader.uniforms.finishTexture={value:texture}
    shader.uniforms.finishParams={value:new T.Vector4(1/span,colour,rough,relief)}
    shader.uniforms.cutScale={value:cut?1/cut:0}
    if(cut)shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>','')
    shader.fragmentShader='uniform sampler2D finishTexture;\nuniform vec4 finishParams;\nuniform float cutScale;\n'+
      shader.fragmentShader.replace('#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\n{\n'+surfaceGLSL+(cut?cutGLSL:'')+'\n}\n')
  }
  mat.bumpMap=null
  mat.needsUpdate=true
  return mat
}

function finishMaterial(T,m,lib){
  const {grain,weave,mineral}=lib
  if(m.name==='boards'){
    m.roughness=.345;m.envMapIntensity=.38
    return surface(T,m,grain,.63,.36,.34,.22)
  }
  if(m.name==='walnut'){
    m.roughness=.388;m.envMapIntensity=.36
    return surface(T,m,grain,.39,.52,.38,.29,1.19)
  }
  if(m.name==='stone'){
    m.roughness=.218;m.envMapIntensity=.45
    return surface(T,m,mineral,.37,.068,.17,.044,1.64)
  }
  if(m.name==='tile'||m.name==='slab'){
    m.roughness=m.name==='tile'?.31:.42;m.envMapIntensity=.33
    return surface(T,m,mineral,.41,.23,.38,.21,m.name==='slab'?1.48:0)
  }
  if(m.name==='limewash')return surface(T,m,mineral,.53,.091,.14,.13)
  if(m.name==='artwork'||m.name.startsWith('canvas-'))return surface(T,m,weave,.185,.16,.13,.16)
  if(m.metalness>.25){
    m.metalness=Math.max(m.metalness,.68)
    m.envMapIntensity=.84
    return surface(T,m,grain,.129,.11,.26,.108)
  }
  if(m.name||m.roughness<.65||!m.map||m.map.image?.width>512)return m
  // The padded furniture and linens use shared 256 px tint swatches. Preserve
  // the runner and bedside rug's woven border, but replace generic grain.
  const cloth=new T.MeshPhysicalMaterial()
  T.MeshStandardMaterial.prototype.copy.call(cloth,m)
  cloth.defines.PHYSICAL=''
  cloth.customProgramCacheKey=m.customProgramCacheKey
  cloth.onBeforeCompile=m.onBeforeCompile
  const patterned=m.map.image.width===512&&m.roughness>.95
  const coarse=patterned||m.bumpScale===.007
  const fine=m.color.g>.95&&m.color.b>.95
  if(!patterned){
    cloth.map=null
    cloth.color.multiplyScalar(fine?.927:coarse?.71:.827)
  }
  cloth.roughness=fine?.77:coarse?.94:.86
  cloth.sheen=fine?.15:coarse?.21:.31
  cloth.sheenRoughness=fine?.56:.74
  cloth.sheenColor.copy(cloth.color).lerp(new T.Color(.87,.81,.76),.23)
  return surface(T,cloth,weave,coarse?.946:fine?.243:.516,coarse?1.09:fine?.49:.91,.28,coarse?.88:fine?.39:.72)
}

export function enhanceMaterials(T,view,images,renderer){
  if(finished.has(view))return
  let lib=libraries.get(renderer)
  if(!lib){
    lib={weave:swatch(T,renderer,'weave',1024),grain:swatch(T,renderer,'grain',1024),mineral:swatch(T,renderer,'mineral',512)}
    libraries.set(renderer,lib)
  }
  const materials=new Map()
  view.group.traverse(o=>{
    const m=o.material
    // Hardware added after the room bake has no roomPosition varying.
    if(o.isInstancedMesh||!m?.isMeshStandardMaterial||m.transparent||m.emissive.getHex()!==0)return
    if(!m.customProgramCacheKey().startsWith('paragon-room-'))return
    if(!materials.has(m))materials.set(m,finishMaterial(T,m,lib))
    o.material=materials.get(m)
  })
  finished.add(view)
}
