import * as T from 'three'

// Fit a Full HD frame in the available aspect without stretching the camera.
export function baseScale(w,h){
 return Math.max(1920/Math.max(w,h),1080/Math.min(w,h))
}

// Both viewing modes share a world-space projector. The second z-buffer
// rejects fragments that were occluded in the reference camera.
export function finish(renderer,scene){
 const target=(samples=0)=>new T.WebGLRenderTarget(1,1,{samples,colorSpace:T.SRGBColorSpace,depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType)})
 const movingTarget=target(),stillTarget=target(matchMedia("(pointer:coarse)").matches?0:4),depth=target(),screen=new T.Scene(),screenCam=new T.OrthographicCamera(-1,1,1,-1,0,1)
 const depthPass=new T.MeshDepthMaterial({side:T.DoubleSide})
 depthPass.colorWrite=false
 let last='',lastImg=null,texture=null,frozen=null
 const fields={
 beauty:stillTarget.texture,zmap:stillTarget.depthTexture,source:null,refz:depth.depthTexture,oldFrame:null,
 relight:null,useGlow:0,
 eyeToWorld:new T.Matrix4(),toRef:new T.Matrix4(),worldToClip:new T.Matrix4(),eye:new T.Vector3(),invSize:new T.Vector2(),
 lens:new T.Vector4(1,0,0,0),focusDir:0,type:0,uncover:0,weight:0,fading:0,refRange:1,range:1,room:new T.Vector2(),near:.05,far:1000
 }
 const uniforms=Object.fromEntries(Object.entries(fields).map(([k,value])=>[k,{value}]))
 const set=(name,v)=>uniforms[name].value=v
 const mat=new T.ShaderMaterial({uniforms,depthTest:false,depthWrite:false,
 vertexShader:`varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
 fragmentShader:`
 varying vec2 st;
 uniform sampler2D beauty,zmap,source,refz,oldFrame;
 uniform sampler2D relight;
 uniform float useGlow;
 uniform mat4 eyeToWorld,toRef,worldToClip;
 uniform vec3 eye;
 uniform vec2 invSize,room;
 uniform vec4 lens;
 uniform float focusDir,type,uncover,weight,fading,refRange,range,near,far;
 vec3 srgb(vec3 c){return mix(12.92*c,1.055*pow(max(c,vec3(.0)),vec3(.4166667))-.055,step(.0031308,c));}
 float linearZ(float d){
   if(type==0.||type==3.)return near*far/(far-d*(far-near));
   return d*range;
 }
 float ao(vec2 p,float d){
   float total=0.;
   vec2 v=vec2(.932,.362);
   for(int j=0;j<10;j++){
     if(lens.w>0.&&j>=6)break;
     vec2 r=v*invSize*(1.9+float(j)*1.72);
     float a=d-linearZ(texture2D(zmap,p+r).x),b=d-linearZ(texture2D(zmap,p-r).x);
     float k=type==0.||type==4.?2.2:1.;
     float radius=type==3.?clamp(d*float(j+2)*.0034,.045,.29):k;
     float occ=smoothstep(.006*k,.096*k,a+b)* (1.-smoothstep(.20*radius,1.55*radius,max(abs(a),abs(b))));
     total+=occ;
     v=mat2(-.73737,.67549,-.67549,-.73737)*v;
   }
   return 1.-(type==3.?mix(.023,.034,lens.w):mix(.041,.059,lens.w))*total;
 }
 // Follow the reflection ray from the mapped water plane through this frame's
 // depth buffer. Fade offscreen hits into the water instead of clamping them.
 vec3 river(vec3 p,vec3 base){
   float noise=fract(52.982*fract(dot(floor(st/invSize),vec2(.06711,.00584))));
   vec3 dir=reflect(p-eye,vec3(0.,1.,0.));
   float wave=sin(dot(p.xz,vec2(2.3,5.1)))+sin(dot(p.xz,vec2(3.8,-4.7)));
   dir.y+=(noise-.5)*1.15+wave*.65;
   vec4 start=worldToClip*vec4(p,1.),stepDir=worldToClip*vec4(dir,0.);
   vec3 result=base*vec3(.56,.65,.79);
   float stride=.014;
   float t=stride*(.65+.65*noise);
   for(int i=0;i<18;i++){
     vec4 clip=start+t*stepDir;
     vec2 hit=clip.xy/clip.w*.5+.5;
     vec2 edge=min(hit,1.-hit);
     float margin=min(edge.x,edge.y);
     if(margin<0.)break;
     float depth=linearZ(texture2D(zmap,hit).r);
     if(depth<clip.w-.12 && depth>start.w+.03){
       float lo=max(0.,t-stride/1.34),hi=t;
       for(int j=0;j<4;j++){
         float mid=.5*(lo+hi);
         vec4 probe=start+mid*stepDir;
         vec2 uv=probe.xy/probe.w*.5+.5;
         float d=linearZ(texture2D(zmap,uv).r);
         if(d<probe.w-.12&&d>start.w+.03){
           hi=mid;hit=uv;depth=d;clip=probe;
         }else lo=mid;
       }
       float conf=smoothstep(.0,.045,margin)*(1.-smoothstep(.045,.17,(clip.w-depth)/clip.w));
       vec3 ref=srgb(texture2D(beauty,hit).rgb);
       result=mix(result,ref*vec3(.82,.87,.96),conf*(.44+.15*noise));
       break;
     }
     t+=stride;stride*=1.34;
   }
   return result*(.95+.09*noise+.035*wave);
 }
 // 24 horizontal slices of the measured RGB residual in world space.
 vec3 volume(vec3 p){
   vec2 xz=clamp(p.xz/20.+.5,.005,.995);
   float level=clamp((p.y/4.+.1)*24.-.5,0.,22.99);
   vec2 layer=floor(level)+vec2(0.,1.);
   vec2 x=(mod(layer,6.)+xz.x)/6.,y=1.-(floor(layer/6.)+xz.y)/4.;
   return (mix(textureLod(relight,vec2(x.x,y.x),0.).rgb,
               textureLod(relight,vec2(x.y,y.y),0.).rgb,fract(level))-128./255.)*.5;
 }
 void main(){
   vec4 ndc=vec4(st*2.-1.,0.,1.);
   vec3 color,world=vec3(0.);
   float z=1.;
   bool studio=type==1.||type==2.;
   vec4 c=texture2D(beauty,st);
   z=texture2D(zmap,st).x;
   ndc.z=z*2.-1.;
   vec4 w=eyeToWorld*ndc;
   world=w.xyz/w.w;
   color=srgb(max(c.rgb,vec3(0.)));
   if(studio && (world.y<-.248 || z>=.999999)){
      color=vec3(.918,.898,.875)*(.32+.68*ao(st,linearZ(z)));
   }else if(z<.999999){
      color*=ao(st,linearZ(z));
      color=(color-.50)*1.047+.49;
      color*=vec3(1.,.991,.982);
   }
   if(type==0. && z<.999999){
     // The resolved multisample depth may come from the corner of the
     // pixel. Allow for its footprint at grazing angles across the basin.
     float waterBand=clamp(linearZ(z)*invSize.y*.84,.08,1.12);
     if(abs(world.y+1.9)<waterBand)color=river(world,color);
     // Small optical halo around bright windows, kept out of the open sky.
     vec2 d=invSize*mix(1.55,.61,lens.w);
     vec3 avg=.25*(texture2D(beauty,st+d).rgb+texture2D(beauty,st-d).rgb+
                   texture2D(beauty,st+vec2(d.x,-d.y)).rgb+texture2D(beauty,st+vec2(-d.x,d.y)).rgb);
     // Soften subpixel mullions on the single-sample pass while orbiting.
     if(lens.w>0.&&world.y>-.25)color+=.52*(srgb(avg)-srgb(c.rgb));
     color+=vec3(.145,.121,.108)*avg*smoothstep(.11,.46,avg.r);
   }
   if(useGlow>.5 && world.y>-.025 && world.y<3.2){
     vec3 gain=volume(world);
     color+=gain*.88*smoothstep(.025,.24,color.g)*(1.-smoothstep(.84,1.,color.g));
   }
   if(type==3.){
     // Preserve the blue-hour skyline and keep warm highlights on linens.
     vec2 px=invSize*2.25;
     vec3 shine=.25*(texture2D(beauty,st+px).rgb+texture2D(beauty,st-px).rgb+
                   texture2D(beauty,st+vec2(px.x,-px.y)).rgb+texture2D(beauty,st+vec2(-px.x,px.y)).rgb);
     color+=.055*shine*smoothstep(.48,.92,shine.r);
     color=mix(color,color*color*(3.-2.*color),.25);
     color*=vec3(1.026,1.013,1.)*(1.-.18*dot(st-.5,st-.5));
   }
   if(weight>0.){
     vec4 r=toRef*ndc;
     vec3 q=(r.xyz/r.w)*.5+.5;
     vec2 b=min(q.xy,1.-q.xy);
     float border=smoothstep(0.,studio?.045:.024,min(b.x,b.y))*step(0.,r.w);
     if(type==3.)border*=step(0.,min(b.x,b.y))*step(0.,r.w);
     if(type==0.)border=mix(step(0.,min(b.x,b.y))*step(0.,r.w),border,smoothstep(0.,.04,uncover));
     float match=1.;
     if(uncover>0. && type==0.){
       // A newly exposed surface has no image data. Reject it before
       // blending finishes, even during the first few pixels of a drag.
       float rd=texture2D(refz,q.xy).r;
       float d=linearZ(q.z);
       // Grazing views across the water span more depth per texel.
       float tol=max(.32,d*(world.y<.2?.014:.003));
       float visible=1.-smoothstep(tol,2.15*tol,abs(d-linearZ(rd)));
       // Use the continuous dusk sky across both old and newly revealed sky.
       if(z>=.999999)visible=step(.999999,rd)*(1.-smoothstep(0.,.001,uncover));
       // Filtered image texels can straddle a silhouette. Leave a guard
       // band on its far side so rooflines cannot leak onto the sky.
       vec2 px=3./vec2(textureSize(refz,0));
       float closest=min(min(texture2D(refz,q.xy+px).r,texture2D(refz,q.xy-px).r),
                         min(texture2D(refz,q.xy+vec2(px.x,-px.y)).r,
                             texture2D(refz,q.xy+vec2(-px.x,px.y)).r));
       visible*=1.-smoothstep(.03,.09,1.-linearZ(closest)/max(d,.01));
       border*=visible;
     }else if(uncover>0. && type==1.){
       float rd=texture2D(refz,q.xy).r;
       float delta=abs(linearZ(rd)-linearZ(q.z));
       match=1.-smoothstep(.047,.047*2.15,delta);
     }
     vec3 detail=texture2D(source,q.xy).rgb;
     float gap=length(color-detail);
     if(type==1.){
       // Prevent baked edges from cutting across a newly visible face.
       float loss=smoothstep(.12,.58,gap);
       match*=1.-.90*loss;
       if(world.y<-.248)match=0.;
       if(abs(world.x)>room.x-.063||abs(world.z)>room.y-.063)match*=.47;
       float span=max(length(dFdx(q.xy)),length(dFdy(q.xy)))*620.;
       match*=1.-.94*smoothstep(3.7,12.,span);
     }
     if(type==0.){
       // Front render registered to the mapped scene. Keep the tower at maximum detail.
       vec2 lot=mat2(-.604552,-.796565,.796565,-.604552)*world.xz;
       float tower=(1.-smoothstep(17.6,18.25,abs(lot.x)))*(1.-smoothstep(16.95,17.4,abs(lot.y)));
       float central=tower*smoothstep(15.7,17.3,world.y)*(1.-step(.999999,z));
       float lock=1.-smoothstep(.04,.93,uncover);
       border*=mix(mix(.89,1.,central),1.,lock);
       match*=mix(.36,.99,central)*(1.-smoothstep(.2,.75,gap)*.78);
     }
     if(type==4.){
       // Keep curbs, traffic markings and OSM shorelines in the underlying map.
       border=smoothstep(.0,.105,min(b.x,b.y));
       if(world.y<.1&&world.y>-.20)match*=.48;
       if(world.y<-.3)match*=.76;
     }
     float blend=weight*border*mix(1.,match,uncover);
     color=mix(color,detail,blend);
   }
   if(fading>0.){
     // Continue the outgoing lens motion right through the handoff.
     vec2 s=(st-.5)/lens.x+.5+vec2(lens.y,0.);
     vec2 r=lens.z/vec2(textureSize(oldFrame,0));
     vec3 prior=.28*texture2D(oldFrame,s).rgb;
     prior+=.12*(texture2D(oldFrame,s+r*vec2(.91,.5)).rgb+texture2D(oldFrame,s-r*vec2(.91,.5)).rgb);
     prior+=.12*(texture2D(oldFrame,s+r*vec2(.0,1.)).rgb+texture2D(oldFrame,s-r*vec2(.0,1.)).rgb);
     prior+=.12*(texture2D(oldFrame,s+r*vec2(.91,-.5)).rgb+texture2D(oldFrame,s-r*vec2(.91,-.5)).rgb);
     float reveal=fading;
     if(abs(focusDir)>.5){
       // A wide feather keeps the point of interest clear during the transition.
       float radial=length((st-.5)*vec2(1.,.8));
       reveal=smoothstep(.0,1.,fading+focusDir*(radial-.32)*2.55*fading*(1.-fading)*4.);
     }
     color=mix(color,prior,reveal);
   }
   gl_FragColor=vec4(color,1.);
 }`})
 const quad=new T.Mesh(new T.PlaneGeometry(2,2),mat);quad.frustumCulled=false;screen.add(quad)
 function freeze(){
   let w=renderer.domElement.width,h=renderer.domElement.height
   if(!frozen||frozen.image.width!==w||frozen.image.height!==h){
     frozen?.dispose();frozen=new T.FramebufferTexture(w,h);set('oldFrame',frozen)
   }
   renderer.copyFramebufferToTexture(frozen)
 }
 const vp=new T.Matrix4(),inv=new T.Matrix4(),project=new T.Matrix4()
 const textures=new Map()
 function preload(img){
   if(!img?.naturalWidth)return null
   if(textures.has(img))return textures.get(img)
   if(textures.size>=4){
     const victim=[...textures.keys()].find(x=>x!==lastImg)
     textures.get(victim).dispose();textures.delete(victim)
   }
   const tex=new T.Texture(img);tex.minFilter=T.LinearMipmapLinearFilter;tex.anisotropy=4;tex.needsUpdate=true
   renderer.initTexture(tex);textures.set(img,tex);return tex
 }
 let cached=false,used=null,previous=new T.Matrix4()
 function paint(cam,ref,img,key,type,weight,reveal,view,fade,film){
   const glow=(type===1||type===2)&&film.glow?.naturalWidth?film.glow:null
   set('useGlow',glow?1:0);set('relight',glow?preload(glow):null)
   fields.lens.set(film.scale,film.shift,film.soft,film.dynamic||film.moving?1:0)
   if(img&&!img.naturalWidth)img=null
   if(img!==lastImg){
     lastImg=img;texture=preload(img)
     set('source',texture)
   }
   // Navigation skips multisampling and limits supersampling to the base resolution.
   // The settled camera always receives full-quality shading and antialiasing.
   const quick=film.dynamic&&(type===0||type===3||type===4)
   const main=quick?movingTarget:stillTarget
   if(used!==main){used=main;cached=false;set('beauty',main.texture);set('zmap',main.depthTexture)}
   const size=renderer.domElement,ratio=quick?Math.min(1,baseScale(size.width,size.height)):1
   const w=Math.round(size.width*ratio),h=Math.round(size.height*ratio)
   if(main.width!==w||main.height!==h)cached=false
   main.setSize(w,h)
   fields.invSize.set(1/w,1/h)
   if(view)fields.room.set(view.W/2+.141,view.D/2+.141)
   set('focusDir',film.focus);set('fading',fade);set('near',cam.near);set('far',cam.far);set('range',cam.far-cam.near)
   set('type',type);set('weight',img?weight:0);set('uncover',reveal)
   inv.multiplyMatrices(cam.matrixWorld,cam.projectionMatrixInverse);set('eyeToWorld',inv)
   fields.worldToClip.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
   fields.eye.setFromMatrixPosition(cam.matrixWorld)
   if(ref&&img){
     ref.updateProjectionMatrix();ref.updateMatrixWorld()
     vp.multiplyMatrices(ref.projectionMatrix,ref.matrixWorldInverse)
     project.multiplyMatrices(vp,inv);set('toRef',project)
     if((type===0||type===1)&&last!==key){
       depth.setSize(img.naturalWidth,img.naturalHeight)
       renderer.setRenderTarget(depth)
       scene.overrideMaterial=depthPass
       const skip=[]
       scene.traverseVisible(m=>{if(m.isMesh&&m.material.depthWrite===false){skip.push(m);m.visible=false}})
       const shadows=renderer.shadowMap.enabled
       renderer.shadowMap.enabled=false
       renderer.render(scene,ref)
       renderer.shadowMap.enabled=shadows
       skip.forEach(m=>m.visible=true);scene.overrideMaterial=null
       last=key
     }
   }
   if(!cached||!previous.equals(inv)||renderer.shadowMap.needsUpdate){
     renderer.setRenderTarget(main);renderer.render(scene,cam)
     previous.copy(inv);cached=true
   }
   renderer.setRenderTarget(null);renderer.render(screen,screenCam)
 }
 function prime(room,building){
   // Warm up the room material programs offscreen before the first flight.
   const stage=new T.WebGLRenderTarget(64,64,{colorSpace:T.SRGBColorSpace})
   const camera=new T.OrthographicCamera(-6,6,6,-6,.05,1000)
   camera.position.set(9,22,14);camera.lookAt(0,0,0)
   const fog=scene.fog,background=scene.background,old=renderer.getRenderTarget()
   try{
     scene.fog=null;scene.background=new T.Color(0xeae5df)
     building.visible=false;room.group.visible=true
     renderer.setRenderTarget(stage);renderer.render(scene,camera)
   }finally{
     renderer.setRenderTarget(old);stage.dispose()
     building.visible=true;room.group.visible=false
     scene.fog=fog;scene.background=background
   }
 }
 return {paint,freeze,preload,prime}
}
