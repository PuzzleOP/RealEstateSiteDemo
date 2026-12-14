// Interior views use the site's existing geographic frame, skyline, and
// glazing shader. Only the sky and the rooms behind nearby windows change.
function random(seed){
 return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
}

function dusk(T){
 // A repeatable scalar noise field, sampled on horizontal cloud layers.
 // Projecting along the world ray avoids a longitude seam and pole pinching.
 const rand=random(8471),field=new Uint8Array(256*256)
 for(let i=0;i<field.length;i++)field[i]=rand()*256
 const noise=new T.DataTexture(field,256,256,T.RedFormat)
 noise.wrapS=noise.wrapT=T.RepeatWrapping
 noise.generateMipmaps=true
 noise.minFilter=T.LinearMipmapLinearFilter
 noise.magFilter=T.LinearFilter
 noise.needsUpdate=true
 return new T.ShaderMaterial({
   name:'Long Island City • Evening sky',side:T.BackSide,depthWrite:false,
   uniforms:{clouds:{value:noise}},
   vertexShader:`
     varying vec3 ray;
     void main(){
       vec4 world=modelMatrix*vec4(position,1.);
       ray=transpose(mat3(modelMatrix))*(world.xyz-cameraPosition);
       gl_Position=(projectionMatrix*viewMatrix*world).xyww;
     }`,
   fragmentShader:`
     varying vec3 ray;
     uniform sampler2D clouds;
     float weather(vec2 p){
       float v=0.;
       for(int i=0;i<5;i++){
         vec2 f=fract(p);
         vec2 uv=(floor(p)+f*f*(3.-2.*f)+.5)/256.;
         v+=textureGrad(clouds,uv,dFdx(p)/256.,dFdy(p)/256.).r*exp2(-.87*float(i));
         p=mat2(1.83,.97,-.97,1.83)*p+17.5;
       }
       return v*.475;
     }
     void main(){
       vec3 n=normalize(ray);
       float h=max(n.y,0.);
       float west=clamp(.5+.5*dot(n.xz,vec2(-.9694,.2455)),0.,1.);
       float glow=exp(-h*7.5);
       vec3 horizon=mix(vec3(.97,.679,.593),vec3(1.,.823,.637),west);
       vec3 air=mix(horizon,vec3(.682,.601,.683),smoothstep(.012,.145,h));
       air=mix(air,vec3(.274,.408,.598),smoothstep(.062,.298,h));
       air=mix(air,vec3(.093,.164,.321),smoothstep(.26,.83,h));
       air+=vec3(.105,.048,.022)*west*glow;
       // Two cloud heights shear in the same wind. A brighter lower rim
       // picks up the sun just below the horizon.
       vec2 p=mat2(.872,.49,-.49,.872)*n.xz/(h+.115);
       float streaks=weather(p*vec2(1.65,5.7)+47.);
       float body=weather(p*vec2(3.3,4.2)+11.+streaks*.78);
       float coverage=smoothstep(.518,.733,body*.65+streaks*.35);
       float veil=smoothstep(.53,.746,streaks);
       float band=smoothstep(.006,.066,h)*(1.-smoothstep(.29,.61,h));
       vec3 silver=mix(vec3(.996,.633,.531),vec3(.573,.609,.736),smoothstep(.062,.29,h));
       vec3 shade=mix(vec3(.571,.419,.524),vec3(.272,.341,.536),smoothstep(.03,.32,h));
       vec3 sky=mix(air,silver,.29*veil*band);
       sky=mix(sky,mix(silver,shade,smoothstep(.13,.87,coverage)),.8*coverage*band);
       sky=mix(vec3(.378,.434,.533),sky,smoothstep(-.035,.012,n.y));
       gl_FragColor=sRGBTransferEOTF(vec4(clamp(sky,0.,1.),1.));
       #include <colorspace_fragment>
     }`
 })
}

// city.js indexes a four-by-four atlas. Its two upper rows hold lit
// rooms and the two lower rows hold rooms lit only by the evening sky.
function windows(T){
 const cv=document.createElement('canvas'),rand=random(769295)
 cv.width=cv.height=512
 const ctx=cv.getContext('2d')
 const fill=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h)}
 for(let i=0;i<16;i++){
   const lit=i<8,warm=i%3!==1
   const dark=lit?'#412e32':'#192132'
   ctx.save()
   ctx.translate(i%4*128,Math.floor(i/4)*128)
   const wall=ctx.createLinearGradient(0,0,0,128)
   wall.addColorStop(0,lit?'#805951':'#222d40')
   wall.addColorStop(.45,lit?(warm?'#d59862':'#bfa597'):'#525f74')
   wall.addColorStop(1,dark)
   fill(0,0,128,128,wall)
   fill(0,0,128,18,'#201d294f')
   fill(0,101,128,27,dark)
   const x=34+rand()*61,y=33+rand()*28
   if(lit){
     const lamp=ctx.createRadialGradient(x,y,4,x,y,59)
     lamp.addColorStop(0,warm?'#ffedb2':'#fff9ee')
     lamp.addColorStop(1,'#ffc27900')
     fill(0,0,128,128,lamp)
     fill(x-1,0,2,y,dark)
     fill(x-12,y,24,9,'#ffedbf')
   }
   const side=x>64?15:86
   fill(side,30,26,32,'#25202d96')
   fill(side+3,33,20,26,'#f2e5cc47')
   fill(11,86,105,5,dark)
   for(const end of [13,111])fill(end,91,3,20,dark)
   fill(22+rand()*40,75,48,28,'#211f2cbf')
   const width=12+rand()*33
   for(let j=0;j<width;j+=3)fill(j,0,3,128,j%2?'#28263887':'#c8b1a26b')
   if(i%4===3)fill(0,0,128,50,'#7a77849a')
   ctx.restore()
 }
 const texture=new T.CanvasTexture(cv)
 texture.colorSpace=T.SRGBColorSpace
 texture.anisotropy=2
 return texture
}

export function setupRealSky(T,site){
 const sky=site.group.getObjectByName('Sky • Dusk')
 const original=sky.material,order=sky.renderOrder
 let active=false,native
 const facades=[]
 return inside=>{
   if(active===inside)return
   if(!native){
     native=dusk(T)
     const atlas=windows(T)
     site.group.traverse(mesh=>{
       if(!/^Facades [0-7]$/.test(mesh.name))return
       const exterior=mesh.material,interior=exterior.clone()
       // Use separate materials so already compiled exterior passes and
       // reflection cameras cannot keep the old sampler bound inside.
       interior.onBeforeCompile=(shader,renderer)=>{
         exterior.onBeforeCompile(shader,renderer)
         shader.uniforms.interiors.value=atlas
       }
       facades.push({mesh,exterior,interior})
     })
   }
   active=inside
   sky.material=inside?native:original
   // Let the apartment and city fill depth first, avoiding sky shading
   // where opaque walls or furniture already cover the pixel.
   sky.renderOrder=inside?999:order
   for(const {mesh,exterior,interior} of facades)mesh.material=inside?interior:exterior
 }
}
