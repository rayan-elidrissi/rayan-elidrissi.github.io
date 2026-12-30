// Native WebGPU backend for the articulated cell. Metres, Z up.
async function createKitchenGPU(device,scene){
 const {world,normal,indices,groups,materials,palette,ground,deckFinish}=scene;
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('webgpu');
 const format=navigator.gpu.getPreferredCanvasFormat();
 ctx.configure({device,format,alphaMode:'opaque'});
 const code=`
 struct Params {
  eye:vec4f, right:vec4f, up:vec4f, front:vec4f, settings:vec4f, anim:vec4f
 }
 @group(0) @binding(0) var<uniform> u:Params;
 @group(0) @binding(1) var shadows:texture_depth_2d;
 @group(0) @binding(2) var compare:sampler_comparison;
 @group(0) @binding(3) var mirror:texture_2d<f32>;
 @group(0) @binding(4) var linearSampler:sampler;
 struct Surface{
  @builtin(position) pos:vec4f,
  @location(0) point:vec3f,@location(1) normal:vec3f,@location(2) color:vec3f,
  @location(3) @interpolate(flat) ids:vec2f
 }
 struct Mesh{
  @location(0) p:vec3f,@location(1) n:vec3f,@location(2) c:vec3f,@location(3) ids:vec2f
 }
 fn project(m:Mesh,signZ:f32)->Surface{
  let delta=m.p*vec3f(1,1,signZ)-u.eye.xyz;
  let d=dot(delta,u.front.xyz);
  var p=vec4f(dot(delta,u.right.xyz)*u.right.w,dot(delta,u.up.xyz)*u.up.w,d*1.001-.01001,d);
  if(u.anim.z>.5 && m.ids.y>=8.){p=vec4f(2,2,2,1);}
  return Surface(p,m.p,m.n,m.c,m.ids);
 }
 @vertex fn vs(m:Mesh)->Surface{return project(m,1.);}
 @vertex fn reflected(m:Mesh)->Surface{return project(m,-1.);}
 fn sun(p:vec3f)->vec3f{
   return vec3f((p.xy+vec2f(.43,.56)*p.z-vec2f(.25,0))*.98,.5-p.z*.4);
 }
 @vertex fn caster(m:Mesh)->@builtin(position) vec4f{
  if(m.ids.y==0.||m.ids.y==6.||(u.anim.z>.5&&m.ids.y>=8.)){return vec4f(2,2,2,1);}
  return vec4f(sun(m.p),1);
 }
 fn shadow(p:vec3f,n:vec3f)->f32{
  let coord=sun(p+n*.0014);
  let uv=coord.xy*vec2f(.5,-.5)+.5;
  let z=coord.z-.00055;
  var amount=0.;
  for(var i=0;i<16;i++){
   let a=f32(i)*2.4;
   let off=vec2f(cos(a),sin(a))*sqrt(f32(i)+.1)*.00082;
   amount+=textureSampleCompareLevel(shadows,compare,uv+off,z);
  }
  return .48+.52*amount/16.;
 }
 fn hash(p:vec2f)->f32{return fract(52.982*fract(dot(p,vec2f(.06711056,.00583715))));}
 fn sky(r:vec3f)->vec3f{
  let p=r.xy/max(.01,r.z);
  let panel=(1.-smoothstep(.085,.245,abs(abs(p.y)-.61)))*(1.-smoothstep(.78,1.7,abs(p.x)))*smoothstep(.13,.52,r.z);
  let horizon=smoothstep(-.24,.62,r.z);
  return mix(vec3f(.15,.14,.13),vec3f(.76,.78,.82),horizon)+.17*cos(15.*r.z+2.*r.y)+panel*1.95+.55*smoothstep(.87,1.,abs(r.x));
 }
 fn light(f:Surface,eye:vec3f)->vec3f{
  let p=f.point;let v=normalize(eye-p);
  var n=normalize(f.normal);if(dot(n,v)<0.){n=-n;}
  let r=reflect(-v,n);
  let l=normalize(vec3f(-.43,-.56,1.));
  let nl=saturate(dot(n,l));let nv=saturate(dot(n,v));
  let m=i32(f.ids.x);let g=i32(f.ids.y);
  let noise=hash(f.pos.xy)-.5;
  let ambient=.82+.18*n.z;
  var rgb=f.color;
  // Half-metre grid, antialiased in screen space and faded at the horizon.
  let grid=p.xy*2.;
  let footprint=max(fwidth(grid),vec2f(.00001));
  if(m==${ground}){
   let dist=abs(fract(grid-.5)-.5)/footprint;
   let line=1.-smoothstep(.05,1.25,min(dist.x,dist.y));
   let q=p.xy-vec2f(.246,0);
   let fade=1.-smoothstep(.9,6.,length(q));
   let contact=exp(-dot(q*q,vec2f(3.1,5.2)));
   let tile=fract((floor(grid.x)+floor(grid.y))*.5)*2.;
   return vec3f(.047,.078,.071)+fade*(vec3f(.039*tile-.031*contact)+vec3f(.028,.65,.28)*line);
  }
  var vis=1.;
  if(g>0){vis=shadow(p,n);}
  let shine=pow(saturate(dot(r,l)),36.);
  var lit=rgb*(vec3f(.68,.68,.675)*ambient+vec3f(.43,.42,.405)*nl*vis);
  lit+=.065*shine+.095*pow(1.-nv,4.)+.046*sky(r);
  if(g==1||g==7||g>=8){
    lit*=.84+.16*smoothstep(.0,.046,p.z);
    lit+=.037*pow(saturate(dot(r,normalize(vec3f(.85,.3,.52)))),16.);
  }
  let metal=m==10||m==11||m==25;
  if(metal||m==${deckFinish}){
   let grain=hash(vec2f(floor(p.x*6.),floor((p.z+p.y*.83)*1740.)))-.5;
   var env=sky(normalize(r+vec3f(0,.014*grain,.017*grain)));
   if(g==0){env*=.8+.24*saturate(p.z+.4)+.13*cos(p.x*3.+p.z*8.);}
   let weight=.69;
   lit=weight*(.33*ambient+.20*nl*vis+.52*env)+.022*grain;
   if(g==0){lit+=.075*cos(p.x*4.8+p.z*.54)+.09*smoothstep(.72,.98,cos(p.x*4.+3.*p.z));}
   if(m==${deckFinish}){
    lit=vec3f(.275,.315,.335)*(.55+.27*n.z+.18*vis)+env*.105+.019*grain;
   }
  }
  let party=.55+.45*cos(vec3f(0,2.1,4.2)+u.anim.y+p.x*5.+p.y*2.);
  lit=mix(lit,lit*(.32+1.15*party)+.38*party*shine,u.anim.x);
  return mix(lit,vec3f(dot(lit,vec3f(.299,.587,.114))),.095)+.008*noise;
 }
 @fragment fn reflectColor(f:Surface)->@location(0) vec4f{
  let col=light(f,u.eye.xyz*vec3f(1,1,-1));
  if(f.point.z<.001){discard;}
  return vec4f(col,1);
 }
 @fragment fn sceneColor(f:Surface)->@location(0) vec4f{
  var lit=light(f,u.eye.xyz);
  let z=1./f.pos.w;
  if(u.settings.w==1.){return vec4f(vec3f(saturate(.67-(z-u.eye.w)*.57)),z);}
  if(u.settings.w==2.){return vec4f(select(.55+.42*cos(f.ids.y*2.41+vec3f(0,2.1,4.2)),vec3f(.12),f.ids.y<.5),z);}
  if(i32(f.ids.x)==${deckFinish}&&f.normal.z>.85){
   let uv=f.pos.xy/u.settings.xy;
   var refl=vec3f(0);
   for(var i=0;i<6;i++){
    let a=f32(i)*2.4;
    let off=vec2f(cos(a),sin(a)*1.6)*sqrt(f32(i)+.1)*.00185;
    refl+=textureSampleLevel(mirror,linearSampler,uv+off,0.).rgb;
   }
   let contact=1.-.40*(1.-smoothstep(.069,.16,length((f.point.xy-vec2f(.295,.29))*vec2f(.75,1.1))));
   lit=mix(lit,refl/6.,.23+.14*(1.-normalize(u.eye.xyz-f.point).z))*contact*(.78+.22*shadow(f.point,f.normal));
  }
  return vec4f(lit,z);
 }
 @vertex fn screen(@builtin(vertex_index) i:u32)->@builtin(position) vec4f{
   return vec4f(f32((i<<1)&2u)*2.-1.,f32(i&2u)*2.-1.,0,1);
 }
 @group(0) @binding(5) var frame:texture_2d<f32>;
 @fragment fn finish(@builtin(position) p:vec4f)->@location(0) vec4f{
  let uv=p.xy/u.settings.xy;
  let src=textureSampleLevel(frame,linearSampler,uv,0.);
  if(u.settings.w>0.){return vec4f(src.rgb,1);}
  let z=src.w;
  let coc=clamp((abs(1.-u.eye.w/z)-.205)*10.,0.,6.)*u.settings.y/740.;
  var acc=src.rgb*3.;var ao=0.;
  for(var i=0;i<16;i++){
   let a=f32(i)*2.4;
   let q=vec2f(cos(a),sin(a))*sqrt((f32(i)+.5)/16.);
   acc+=textureSampleLevel(frame,linearSampler,uv+q*(.36+coc)/u.settings.xy,0.).rgb;
   let dz=z-textureSampleLevel(frame,linearSampler,uv+q*.012*u.eye.w/max(z,.25),0.).w;
   ao+=smoothstep(.004,.022,dz)*(1.-smoothstep(.025,.105,dz));
  }
  ao*=1.-smoothstep(.46,.92,z-u.eye.w);
  var col=acc/19.*(1.-.031*ao);
  col=(col-.45)*1.055+.45;
  col*=1.028-.21*dot(uv-.5,uv-.5);
  return vec4f(col,1);
 }`;
 const quick=device.createShaderModule({code:code
  .replaceAll('i<16','i<4').replaceAll('/16.','/4.').replace('amount/16.','amount/4.')
  .replace('i<15','i<4').replace('refl/15.','refl/4.')
  .replace('acc/19.','acc/7.').replace('.031*ao','.115*ao')
  .replace('*.00082','*.00155').replace('*.00185','*.0032')});
 const module=device.createShaderModule({code});
 const errors=(await module.getCompilationInfo()).messages.filter(m=>m.type==='error');
 if(errors.length)throw Error(errors.map(e=>e.lineNum+': '+e.message).join('\n'));
 const usage=GPUBufferUsage;
 function buf(data,use=usage.VERTEX){
   const buffer=device.createBuffer({size:data.byteLength,usage:use|usage.COPY_DST});
   device.queue.writeBuffer(buffer,0,data);return buffer;
 }
 const attr=new Float32Array(groups.length*5);
 for(let i=0;i<groups.length;i++){
  const m=materials[i];for(let j=0;j<3;j++)attr[5*i+j]=palette[m][j]/255;
  attr[5*i+3]=m;attr[5*i+4]=groups[i];
 }
 const buffers=[buf(world),buf(normal),buf(attr)],ib=buf(indices.map(i=>i/3),usage.INDEX);
 const params=buf(new Float32Array(24),usage.UNIFORM);
 const layouts=[0,1,2].map(i=>({arrayStride:i===2?20:12,attributes:[{format:'float32x3',offset:0,shaderLocation:i},...(i===2?[{format:'float32x2',offset:12,shaderLocation:3}]:[])]}));
 const hdr='rgba16float';
 function pipeline(v,f,samples=1,fast=false){
  const post=v==='screen';
  return device.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoint:v,buffers:post?[]:layouts},
    fragment:f?{module:fast?quick:module,entryPoint:f,targets:[{format:post?format:hdr}]}:undefined,
    depthStencil:post?undefined:{format:'depth24plus',depthWriteEnabled:true,depthCompare:'less'},
    multisample:{count:samples}});
 }
 const [sun,reflect,main,post,rapid,composite,gloss]=await Promise.all([pipeline('caster'),pipeline('reflected','reflectColor'),pipeline('vs','sceneColor',4),pipeline('screen','finish'),pipeline('vs','sceneColor',1,true),pipeline('screen','finish',1,true),pipeline('reflected','reflectColor',1,true)]);
 const linear=device.createSampler({magFilter:'linear',minFilter:'linear'});
 const compare=device.createSampler({compare:'less-equal',magFilter:'linear',minFilter:'linear'});
 function texture(w,h,depth=false,sampleCount=1){
  return device.createTexture({size:[w,h],format:depth?'depth24plus':hdr,sampleCount,
   usage:GPUTextureUsage.RENDER_ATTACHMENT|(sampleCount===1?GPUTextureUsage.TEXTURE_BINDING:0)});
 }
 const shadow=texture(1536,1536,true);
 let targets=[],sets,ready=false;
 const cache=new Map();
 function resize(w,h,fast){
  canvas.width=w;canvas.height=h;
  const key=[w,h,fast].join(':');
  if(cache.has(key)){[targets,sets]=cache.get(key);return}
  if(cache.size>=3){
   const oldest=cache.keys().next().value;
   for(const t of cache.get(oldest)[0])t?.destroy();
   cache.delete(oldest);
  }
  const shift=1;

  targets=[texture(w>>shift,h>>shift),texture(w>>shift,h>>shift,true),fast?null:texture(w,h,false,4),texture(w,h,true,fast?1:4),texture(w,h)];
  const resources=[{buffer:params},shadow.createView(),compare,targets[0].createView(),linear,targets[4].createView()];
  const bind=(p,keys)=>device.createBindGroup({layout:p.getBindGroupLayout(0),entries:keys.map(binding=>({binding,resource:resources[binding]}))});
  sets=[bind(sun,[0]),bind(fast?gloss:reflect,[0,1,2]),bind(fast?rapid:main,[0,1,2,3,4]),bind(fast?composite:post,[0,4,5])];
  cache.set(key,[targets,sets]);
 }
 let wasFast;
 return function render({width:w,height:h,yaw,pitch,dist,eye,mode,cycle,motion:fast},phase,stage,cleared,moved,swung){
  if(!sets||canvas.width!==w||canvas.height!==h||fast!==wasFast)resize(w,h,fast);
  wasFast=fast;
  const c=Math.cos(yaw),s=Math.sin(yaw),a=Math.cos(pitch),b=Math.sin(pitch),f=eye?5.2:2.86;
  const pos=eye||[.246+dist*s*a,0-dist*c*a,.399+dist*b];
  device.queue.writeBuffer(params,0,new Float32Array([...pos,dist,c,s,0,f*h/w,-s*b,c*b,a,f,-s*a,c*a,-b,0,w,h,0,mode==='rgb'?0:mode==='depth'?1:2,stage,phase,+cleared,cycle?.arm[3]||0]));
  // Only the animated vertices change. Camera moves update the uniform alone.
  const upload=(start,end)=>{
   device.queue.writeBuffer(buffers[0],4*start,world,start,end-start);
   device.queue.writeBuffer(buffers[1],4*start,normal,start,end-start);
  };
  if(moved||!ready)upload(0,scene.dynamicEnd);
  if(swung||!ready)upload(scene.switchStart,scene.switchEnd);
  const enc=device.createCommandEncoder();
  function pass(p,i,color,depth,resolve){
   const pass=enc.beginRenderPass({
    colorAttachments:color?[{view:color.createView(),resolveTarget:resolve?.createView(),clearValue:[.047,.078,.071,1],loadOp:'clear',storeOp:resolve?'discard':'store'}]:[],
    depthStencilAttachment:depth?{view:depth.createView(),depthClearValue:1,depthLoadOp:'clear',depthStoreOp:i?'discard':'store'}:undefined});
   pass.setPipeline(p);pass.setBindGroup(0,sets[i]);
   if(i===3)pass.draw(3);
   else{buffers.forEach((b,j)=>pass.setVertexBuffer(j,b));pass.setIndexBuffer(ib,'uint32');if(i===1&&fast){
     pass.drawIndexed(scene.beltStart);
     pass.drawIndexed(scene.benchIndices-scene.beltEnd,1,scene.beltEnd);
   }else pass.drawIndexed(i===0?scene.benchIndices:indices.length)}
   pass.end();
  }
  if(!ready||moved||swung)pass(sun,0,null,shadow);
  ready=true;
  pass(fast?gloss:reflect,1,targets[0],targets[1]);
  pass(fast?rapid:main,2,fast?targets[4]:targets[2],targets[3],fast?null:targets[4]);
  pass(fast?composite:post,3,ctx.getCurrentTexture());
  device.queue.submit([enc.finish()]);
  return {canvas,finished:device.queue.onSubmittedWorkDone()};
 }
}
