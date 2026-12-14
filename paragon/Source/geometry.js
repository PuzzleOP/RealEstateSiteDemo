import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
// Both the worker and the local builder keep the transforms, names and
// dimensions from all.js. Work in the same uncentred, metre-based space.
const finished = new WeakSet()
const {sin,cos,PI}=Math

// A grid can be appended repeatedly to the same indexed surface, so the
// individual folds, leaves and stems don't each add another draw call.
function surface(T) {
  const positions=[], colours=[], uv=[], index=[]
  function grid(nx,ny,point){
    const offset=positions.length/3
    for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
      const u=i/nx,v=j/ny
      const [x,y,z,c,light=1]=point(u,v)
      positions.push(x,y,z)
      colours.push(c.r*light,c.g*light,c.b*light)
      uv.push(u,1-v)
      if(i<nx&&j<ny){
        const a=offset+j*(nx+1)+i,b=a+nx+1
        index.push(a,b,a+1,b,b+1,a+1)
      }
    }
  }
  function build(){
    const g=new T.BufferGeometry()
    g.setIndex(index)
    for(const [name,data,n] of [['position',positions,3],['uv',uv,2],['color',colours,3]])
      g.setAttribute(name,new T.Float32BufferAttribute(data,n))
    g.computeVertexNormals()
    return g
  }
  return {grid,build}
}

function tintable(src){
  const m=src.clone()
  m.customProgramCacheKey=src.customProgramCacheKey
  m.onBeforeCompile=src.onBeforeCompile
  m.color.set(0xffffff)
  m.vertexColors=true
  m.side=2
  return m
}

// Keep the pot footprint and plant height from the furniture kit. Its two
// green batches are replaced locally so the shared worker buffers stay intact.
function foliage(T,group){
  const pick=colour=>group.children.find(m=>m.material?.color.getHex()===colour)
  const leaves=pick(0x637347), stems=pick(0x385239), pot=pick(0xcab9ae)
  if(!leaves||!stems||!pot)return
  pot.geometry.computeBoundingBox()
  const w=pot.geometry.boundingBox.max.x/.247, h=w*1.42
  const phase=group.position.x*4.6+group.position.z*3
  const white=new T.Color(0xfffaf3), ceramic=surface(T)
  // Slender wheel-thrown rim and shallow ribs just below the lip.
  const profile=[[.178,.01],[.198,.023],[.211,.072],[.231,.218],[.244,.352],[.244,.363],
    [.245,.37],[.243,.376],[.238,.379],[.226,.379],[.222,.375],[.221,.348]]
  ceramic.grid(180,profile.length-1,(u,v)=>{
    const [r,y]=profile[Math.round(v*(profile.length-1))],a=u*2*PI
    const rib=v>.08&&v<.43?1:0
    const R=w*(r+.0038*cos(a*36)*rib)
    return [R*sin(a),y*h,R*cos(a),white,(.83+.105*rib*cos(a*36))*(v>.8?.55:1)]
  })
  pot.geometry=ceramic.build()
  pot.material=tintable(pot.material)
  pot.material.name='Fluted stoneware'
  pot.material.roughness=.54
  const plant=surface(T)
  const palette=[0x395639,0x587145,0x6a8044,0x354f34,0x536734].map(n=>new T.Color(n))
  const petiole=new T.Color(0x546636)
  for(let j=0;j<19;j++){
    const k=j/18,a=phase+j*2.39996+.22*sin(3*j),c=cos(a),s=sin(a)
    const radius=w*(.082+.198*(1-k)+.053*sin(j*5.1))
    const y=h*(.535+.64*k+.057*sin(phase+j*9.3))
    const root=h*.35
    plant.grid(7,5,(u,t)=>{
      const r=radius*(.19+.81*t*t),b=w*(.0085-.004*t)
      return [c*r+b*cos(2*PI*u),root+(y-root)*t,s*r+b*sin(2*PI*u),petiole,.51+.49*t]
    })
    const rise=h*(.06+.25*k), reach=w*(.31-.11*k+.023*sin(j))
    const tilt=.5*sin(phase+j*7.2),leaf=palette[j%palette.length]
    plant.grid(14,20,(u,t)=>{
      const m=2*u-1,span=.006+sin(PI*t**.91)**.68
      const x=w*m*span*(.092+.022*cos(4*j)+.005*sin(26*t+j))
      const r=radius+reach*t, twist=tilt+.29*sin(j+4*t)
      const fall=h*(.128-.092*k)*t*t*t
      const Y=y+rise*t+h*.064*sin(PI*t)-fall+x*twist-Math.abs(x)*.37
        +w*.007*m*m*span*sin(t*23+j)
      const offset=x+w*.032*sin(PI*t)*cos(j)
      const midrib=Math.abs(m)<.01?.36:0
      const tone=(.66+.32*t+midrib+.08*cos(55*t-8*Math.abs(m)))*(.91+.09*m)
      return [c*r-s*offset,Y,s*r+c*offset,leaf,tone]
    })
  }
  leaves.geometry=plant.build()
  leaves.material=tintable(leaves.material)
  leaves.material.name='Waxed foliage'
  leaves.material.roughness=.43
  leaves.material.envMap=pot.material.envMap
  stems.visible=false
}

function drape(T,group,view){
  const upholstery=group.children.find(m=>m.material?.color.getHex()===0xe6d8bf)
  if(!upholstery)return
  upholstery.geometry.computeBoundingBox()
  const edge=upholstery.geometry.boundingBox.max.x
  const arm=.152*edge
  // Follow the rounded armrest into the crease rather than extending out
  // onto the rug. The outside hem finishes well above the floor.
  const curve=new T.CatmullRomCurve3([
    [-arm-.021,.483],[-arm-.009,.565],[-arm-.006,.628],[-arm+.019,.677],
    [-arm+.067,.697],[-.063,.697],[-.022,.683],[.001,.656],
    [.012,.595],[.018,.435],[.024,.271],[.044,.162]
  ].map(([x,y])=>new T.Vector3(x,y,0)))
  const eye=view.stops[0].eye.clone().sub(group.parent.position).sub(group.position)
    .applyQuaternion(group.quaternion.clone().invert())
  const side=eye.x<0?-1:1
  const cloth=surface(T), rows=56
  const path=curve.getPoints(rows)
  const colour=new T.Color(0xb1987e), trim=new T.Color(0xe9dbc3), line=new T.Color(0x755841)
  cloth.grid(48,rows,(u,t)=>{
    const p=path[Math.round(t*rows)]
    const hang=Math.max(0,(t-.65)/.35)
    const f=sin(19*u+1.72*t)+.47*cos(34*u-t*2.71)+.22*sin(52*u+t*4.3)
    const outward=1/(1+Math.exp(-26*(t-.564)))
    const fold=(.008+.004*f)*(.84+.8*hang)
    const x=edge+p.x+fold*Math.tanh((t-.38)*9)
    const y=p.y+fold*(1-outward)+hang*hang*(.033*(u-.5)+.018*f)
    const z=.415+.357*u+.012*sin(5*t+u)+.01*f*hang
    const accent=t>.91&&t<.934||t>.96&&t<.98||u<.025||u>.975
    return [side*x,y,z,accent?trim:t>.88&&t<.90?line:colour,.93+.058*f]
  })
  const m=tintable(upholstery.material)
  const throwMesh=new T.Mesh(cloth.build(),m)
  throwMesh.name='Woven sofa throw'
  throwMesh.castShadow=throwMesh.receiveShadow=true
  group.add(throwMesh)
}

export function enhanceGeometry(T, view) {
  if (finished.has(view.group)) return
  const base = view.group.children[0], [high] = base.children
  // Cut a small radius into exposed timber and stone arrises. Work in
  // metres first so the highlight stays the same width on narrow panels.
  const edges=new Map()
  base.traverse(o=>{
    if(!o.isMesh||o.isInstancedMesh||o.geometry.attributes.position.count!==24||o.geometry.index?.count!==36)return
    const finish=o.material.name
    if(!['stone','walnut','slab'].includes(finish))return
    const {x:w,y:h,z:d}=o.scale
    if(Math.min(w,h,d)<.012||Math.max(w,h,d)>2.68||w===1&&h===1&&d===1)return
    const key=[finish,w,h,d].join('/')
    if(!edges.has(key)){
      const r=Math.min(finish==='stone'?.004:.0025,Math.min(w,h,d)*.15)
      edges.set(key,new RoundedBoxGeometry(w,h,d,2,r).scale(1/w,1/h,1/d))
    }
    o.geometry=edges.get(key)
  })
  const close = (a, b) => Math.abs(a - b) < .0001
  const halfPi = Math.PI / 2
  const dark = 0x393633, seal = 0x211f1e, brass = 0xb3986d
  const steel = 0xb9b7b0, porcelain = 0xf3eee6, bronze = 0x6e5643
  const probe = base.children.find(o => o.material?.envMap)?.material.envMap
  const satin = new T.MeshStandardMaterial({
    name: 'Satin hardware', roughness: .30, metalness: .62, envMap: probe || null, envMapIntensity: .72
  })
  const matte = new T.MeshStandardMaterial({
    name: 'Architectural trim', roughness: .60, metalness: .04, envMap: probe || null, envMapIntensity: .24
  })
  // Batch by shape and finish. All fittings are rigid, so no per-frame work
  // or individual matrix updates are needed after fitting the parts.
  const cube = new T.BoxGeometry()
  const drum = new T.CylinderGeometry(1, 1, 1, 28)
  const bead = new T.TorusGeometry(1, .052, 6, 40)
  const core = new T.CylinderGeometry(1, 1, 1, 8)
  const batches = new Map(), local = new T.Matrix4(), origin = new T.Matrix4()
  let parent
  function place(group, o) {
    parent = group
    origin.makeRotationFromQuaternion(o.quaternion).setPosition(o.position)
  }
  function part(shape, material, tint, x, y, z, sx, sy, sz, rx = 0, rz = 0) {
    const key = [parent.id, shape.id, material.id].join('/')
    if (!batches.has(key)) batches.set(key, {parent, shape, material, parts: []})
    local.makeRotationFromEuler(new T.Euler(rx, 0, rz))
    local.scale(new T.Vector3(sx, sy, sz)).setPosition(x, y, z).premultiply(origin)
    batches.get(key).parts.push([local.clone(), new T.Color(tint)])
  }
  const strip = (c, ...dims) => part(cube, matte, c, ...dims)
  const bar = (c, ...dims) => part(cube, satin, c, ...dims)
  const pin = (c, x, y, z, r, h, rx = 0, rz = 0) =>
    part(drum, satin, c, x, y, z, r, h, r, rx, rz)
  const ring = (c, x, y, z, r, rx = 0) => part(bead, satin, c, x, y, z, r, r, r, rx)

  const walls = base.children.filter(o => o.material?.name === 'limewash' && close(o.scale.y, .962))
  for (const o of walls) {
    place(base, o)
    // Slightly stepped edges catch the grazing light above the wood skirting.
    const {x: w, z: d} = o.scale
    strip(0x77553e, 0, -.392, 0, w + .015, .006, d + .015)
    strip(0x513a2b, 0, -.39, 0, w + .011, .006, d + .011)
  }

  for (const o of high.children) {
    if (o.name === 'window-pane') {
      const w = o.scale.x, panes = Math.max(2, Math.round(w / .96))
      // Keep the lower frame in the dollhouse. The curtain rail and the
      // operable hardware travel with the upper walls on entry.
      place(base, o)
      const door=w>4.8&&Math.abs(o.rotation.y-halfPi)<.001&&view.stops.some(s=>s.title==='Balcony')
      for(const [center,span] of door?[[-.4,.2],[.2,.6]]:[[0,1]]){
        strip(0xd9cdbb, center*w, .113 - o.position.y, .039, span*w, .026, .052)
        bar(bronze, center*w, .89 - o.position.y, .027, span*w, .019, .029)
        strip(seal, center*w, .825 - o.position.y, .023, span*w, .012, .022)
      }
      for (let i = 0; i <= panes; ++i) {
        const x = (i / panes - .5) * w
        for (const upper of [false, true]) {
          parent = upper ? high : base
          const y = (upper ? 1.827 : .504) - o.position.y
          const h = upper ? 1.735 : .912
          strip(seal, x, y, .016, .059, h, .012)
          bar(0x675e54, x, y, .036, .029, h, .009)
        }
      }
      parent = high
      // Continuous head channel closes the daylight gap above the glazing.
      strip(dark, 0, 2.822-o.position.y, .009, w+.012, .122, .089)
      bar(bronze, 0, 2.778-o.position.y, .058, w, .012, .013)
      const x = w * (1 / panes - .5)
      bar(dark, x, 1.217 - o.position.y, .05, .038, .184, .026)
      pin(bronze, x, 1.27 - o.position.y, .084, .017, .05, halfPi)
      pin(steel, x, 1.21 - o.position.y, .111, .011, .144)
      if (w > 1.52) {
        const b = Math.min(.692, (w + .1) * .245)
        const count = Math.max(4, Math.round(b * 9))
        for (const sign of [-1, 1]) for (let j = 0; j < count; j++)
          bar(bronze, sign * ((w + .1) * .5 - b * (j + .5) / count), 2.777 - o.position.y, .144, .022, .035, .037)
      }
    } else if (o.name === 'recessed-source') {
      place(high, o)
      ring(brass, 0, -.001, 0, .069, halfPi)
      ring(bronze, 0, -.003, 0, .055, halfPi)
    } else if (o.isMesh && close(o.scale.y, 2.19) && close(o.scale.z, .062)) {
      place(high, o)
      const w = o.scale.x, latch = w * .36
      // Replace the builder's axis-aligned placeholder even on rotated doors.
      const handle = high.children.find(p => close(p.position.y, 1.026) &&
        close(p.scale.x, .18) && close(p.position.x, o.position.x + latch))
      if (handle) handle.visible = false
      for (const side of [-1, 1]) {
        strip(0x432e22, side * (w / 2 - .038), 0, -.036, .009, 2.17, .014)
        strip(0x865d3e, side * (w / 2 + .034), .01, -.083, .025, 2.209, .016)
      }
      strip(0x865d3e, 0, 1.133, -.083, w + .093, .024, .016)
      for (const h of [-.875, 0, .875]) pin(bronze, -.5 * w + .034, h, -.058, .012, .106)
      for (const h of [-.069, .081]) {
        pin(dark, latch, h, -.038, .039, .014, halfPi)
        ring(brass, latch, h, -.046, .033)
      }
      pin(steel, latch, -.069, -.067, .017, .055, halfPi)
      pin(steel, latch - .058, -.069, -.096, .012, .151, 0, halfPi)
      bar(brass, latch, .081, -.054, .044, .012, .022)
      pin(brass, 0, .404, -.036, .017, .013, halfPi)
      pin(seal, 0, .404, -.044, .009, .005, halfPi)
      // Install a rocker on the latch side only if the adjacent wall is long
      // enough. Entry interiors all face local -Z.
      const sx = w / 2 + .202
      const point = new T.Vector3(sx, 0, 0).applyMatrix4(origin)
      if (walls.some(p => Math.abs(point.x - p.position.x) < p.scale.x / 2 - .05 &&
                          Math.abs(point.z - p.position.z) < p.scale.z / 2 - .05)) {
        strip(0x928878, sx, .065, -.071, .083, .13, .01)
        strip(porcelain, sx, .065, -.077, .081, .127, .006)
        strip(0xc2b9ab, sx, .065, -.081, .048, .084, .004)
        strip(porcelain, sx, .065, -.086, .043, .077, .009, -.06)
      }
    } else if (o.isMesh && close(o.scale.x, .149) && close(o.scale.y, .043)) {
      place(high, o)
      // Perforated rain head, recessed face and mixer on the existing feed.
      ring(steel, 0, -.022, 0, .138, halfPi)
      for (let i = 1; i <= 4; i++) for (let j = 0; j < i * 7; j++) {
        const a = j * 2 * Math.PI / (i * 7), r = i * .03
        part(core, matte, dark, r * Math.sin(a), -.023, r * Math.cos(a), .0036, .005, .0036)
      }
      const arm = high.children.find(p => close(p.position.y, 2.181) && close(p.position.x, o.position.x))
      if (arm) {
        const z = .078 - arm.scale.z
        pin(steel, 0, -1.04, z, .067, .038, halfPi)
        pin(dark, 0, -1.04, z + .022, .047, .012, halfPi)
        pin(steel, 0, -1.04, z + .048, .039, .057, halfPi)
        bar(steel, 0, -1.087, z + .083, .018, .125, .012)
      }
    }
  }
  for (const o of base.children) {
    if (!o.isGroup) continue
    place(base, o)
    if(o.name==='Potted foliage')foliage(T,o)
    else if(o.name==='Linen sofa')drape(T,o,view)
    else if (o.name === 'Vanity and mirror') {
      pin(steel, 0, .777, .129, .033, .011)
      pin(steel, 0, .988, .287, .016, .013)
      pin(dark, 0, .981, .287, .011, .003)
      ring(steel, 0, .774, .129, .032, halfPi)
    } else if (!o.name && close(o.position.y, .018)) {
      // Second half-flush button in the existing wall plate.
      strip(0x847d73, -.055, .84, .018, .055, .071, .008)
      strip(porcelain, -.055, .84, .023, .05, .064, .007)
    } else if (!o.name && close(o.position.y, .007)) {
      for (const y of [.45, 1.35]) {
        ring(steel, 0, y - .04, .371, .216)
        pin(dark, -.134, y + .33, .359, .035, .01, halfPi)
        pin(steel, -.134, y + .33, .371, .029, .025, halfPi)
        strip(seal, 0, y + .33, .356, .15, .051, .008)
        for (const x of [.116, .163, .21]) pin(steel, x, y + .33, .358, .011, .011, halfPi)
      }
    }
  }
  for (const {parent, shape, material, parts} of batches.values()) {
    const mesh = new T.InstancedMesh(shape, material, parts.length)
    mesh.name = 'Architectural fittings'
    parts.forEach(([matrix, color], i) => {
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, color)
    })
    mesh.receiveShadow = true
    parent.add(mesh)
  }
  finished.add(view.group)
}
