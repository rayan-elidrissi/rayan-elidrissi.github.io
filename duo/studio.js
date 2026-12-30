function makeStudio({world,normal,indices,groups,materials,palette,ground,deckFinish,collarMetal}){
 const canvas=document.createElement('canvas'),g=canvas.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true});
 if(!g)throw Error('WebGL2 unavailable');
 const V=`#version 300 es
 precision highp float;precision highp int;precision highp sampler2D;
 layout(location=0) in vec3 p;layout(location=1) in vec3 n;layout(location=2) in vec4 color;
 layout(location=3) in vec2 ids;
 uniform vec3 eye,right,up,front;uniform vec2 focal;uniform int pass;uniform bool cleared;
 out vec3 P,N,C;flat out int M,G;
 void main(){
 P=p;N=n;C=color.rgb;M=int(ids.x);G=int(ids.y);
 vec3 a=p;if(pass==1)a.z=-a.z;
 vec3 q=a-eye;float d=dot(front,q);
 gl_Position=vec4(dot(q,right)*focal.x,dot(q,up)*focal.y,d*1.002-0.02002,d);
 if(pass==2)gl_Position=vec4((p.xy+vec2(.43,.56)*p.z-vec2(.25,0.))*.94,-p.z*.8,1.);
 if((cleared&&G>=8)||(pass==2&&(G==0||G==6)))gl_Position=vec4(2,2,2,1);
 }`;
 const F=`#version 300 es
 precision highp float;precision highp int;precision highp sampler2D;
 in vec3 P,N,C;flat in int M,G;
 uniform vec3 eye;uniform int pass;uniform sampler2D shadowTex,mirrorTex;
 uniform vec2 size;uniform float stage,phase,mountX;
 out vec4 frag;
 float sat(float x){return clamp(x,0.,1.);}
 float rnd(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
 float windowLight(vec3 d){
 vec2 p=d.xy/max(.04,d.z);
 return (1.-smoothstep(.07,.26,abs(abs(p.y)-.61)))*(1.-smoothstep(.76,1.82,abs(p.x)))*smoothstep(.1,.42,d.z);
 }
 vec3 env(vec3 r){
 float f=smoothstep(-.24,.55,r.z);
 vec3 a=mix(vec3(.22,.21,.205),vec3(.74,.75,.76),f);
 a+=vec3(.47)*smoothstep(.85,1.,abs(r.x))+.16*cos(15.*r.z+2.*r.y);
 return a+windowLight(r)*1.7;
 }
 float visibility(){
 vec2 uv=(P.xy+vec2(.43,.56)*P.z-vec2(.25,0.))*.47+.5;
 float z=.5-P.z*.4;
 float delta=z-texture(shadowTex,uv).x;
 float sum=0.;
 for(int i=0;i<12;i++){
 float a=float(i)*2.4;
 vec2 offset=vec2(cos(a),sin(a))*sqrt(float(i)+.4)*(.00038+.005*clamp(delta*4.,0.,1.));
 sum+=smoothstep(.0005,.0019,z-texture(shadowTex,uv+offset).x);
 }
 return 1.-sum*.035;
 }
 void main(){
 if(pass==2){frag=vec4(1);return;}
 if(pass==1&&P.z<.0002)discard;
 vec3 e=eye;if(pass==1)e.z=-e.z;
 vec3 v=normalize(e-P),n=normalize(N);
 if(dot(v,n)<0.)n=-n;
 vec3 r=reflect(-v,n),l=normalize(vec3(-.43,-.56,1.));
 float nv=sat(dot(n,v)),nl=sat(dot(n,l));
 float noise=rnd(gl_FragCoord.xy)-.5;
 bool counter=M==${deckFinish};
 bool steel=counter||M==10||M==11||M==25;
 vec3 col=C;
 if(M==${ground}){
  vec2 grid=P.xy*2.;
  vec2 dist=abs(fract(grid-.5)-.5)/max(fwidth(grid),vec2(.00001));
  float line=1.-smoothstep(.05,1.25,min(dist.x,dist.y));
  vec2 q=P.xy-vec2(.246,0);
  float fade=1.-smoothstep(.9,6.,length(q));
  float contact=exp(-dot(q*q,vec2(3.1,5.2)));
  float tile=mod(floor(grid.x)+floor(grid.y),2.);
   vec3 surface=vec3(.047,.078,.071)+fade*(vec3(.039*tile-.031*contact)+vec3(.028,.65,.28)*line);
  frag=vec4(surface,0);return;
 }
 float occ=.83+.17*n.z;
 float vis=G>0?visibility():1.;
 float shine=pow(sat(dot(r,l)),36.);
 vec3 lit=col*(vec3(.68,.675,.665)*occ+vec3(.40,.392,.385)*nl*vis);
 lit+=vec3(.09*shine+.054*windowLight(r)+.095*pow(1.-nv,4.));
 if(G==1||G==7||G>=8){
 lit*=.88+.12*smoothstep(.0,.046,P.z);
 lit+=.045*pow(sat(dot(r,normalize(vec3(.85,.3,.52)))),13.);
 }
 if(steel){
 float grain=rnd(vec2(floor(P.x*5.),floor((P.z+P.y*.83)*2200.)))-.5;
 float base=.69;
 vec3 reflection=env(normalize(r+vec3(.0,.012*grain,.013*grain)));
 if(G==0)reflection*=.74+.32*sat(P.z+.4)+.11*cos(P.x*3.+P.z*8.);
 lit=base*(.32*occ+.22*nl*vis+.53*reflection)+.028*grain;
 if(counter){
  lit=vec3(.275,.315,.335)*(.55+.27*n.z+.18*vis)+reflection*.105+.019*grain;
  if(pass==0&&n.z>.85){
   vec2 uv=gl_FragCoord.xy/size;
   vec3 reflected=textureLod(mirrorTex,uv+vec2(0,grain*.003),2.0).rgb;
   lit=mix(lit,reflected,.23+.14*(1.-nv))*(.68+.32*vis);
   lit*=1.-.29*(1.-smoothstep(.07,.155,length((P.xy-vec2(.295,.29))*vec2(.75,1.1))));
  }
 }
 }
 vec3 party=.55+.45*cos(vec3(0,2.1,4.2)+phase+P.x*5.+P.y*2.);
 lit=mix(lit,lit*(.32+1.15*party)+.3*party*shine,stage);
 lit=mix(lit,vec3(dot(lit,vec3(.299,.587,.114))),.09);
 frag=vec4(clamp((lit-.45)*1.07+.45+.009*noise,0.,1.),float(G)/255.);
 }`;
 const quad=`#version 300 es
 out vec2 uv;void main(){uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(uv*2.-1.,0,1);}`;
 const post=`#version 300 es
 precision highp float;precision highp int;precision highp sampler2D;
 in vec2 uv;out vec4 frag;uniform sampler2D frame,depth;
 uniform vec2 size;uniform float focus;uniform int mode;
 float D(vec2 p){return .01001/(1.001-texture(depth,p).r);}
 void main(){
 vec4 src=texture(frame,uv);float z=D(uv);
 if(mode==1){frag=vec4(vec3(clamp(.67-(z-focus)*.57,0.,1.)),1);return;}
 if(mode==2){float id=round(src.a*255.);frag=vec4(id<.5?vec3(.12):.55+.42*cos(id*2.41+vec3(0,2.1,4.2)),1);return;}
 vec2 px=1./size;
 float coc=clamp((abs(1.-focus/z)-.20)*9.,0.,6.)*size.y/640.;
 vec3 acc=src.rgb*2.;float ao=0.;
 for(int i=0;i<12;i++){
 float a=float(i)*2.4;
 vec2 q=vec2(cos(a),sin(a))*sqrt((float(i)+.5)/12.);
 acc+=texture(frame,uv+q*px*(.63+coc)).rgb;
 float dz=z-D(uv+q*.009*focus/max(z,.25));
 ao+=smoothstep(.002,.019,dz)*(1.-smoothstep(.025,.097,dz));
 }
 ao*=1.-smoothstep(.46,.92,z-focus);
 vec3 col=acc/14.*(1.-.037*ao);
 col*=1.05-.19*dot(uv-.5,uv-.5);
 frag=vec4(col,1);
 }`;
 function program(v,f){
  const p=g.createProgram();
  for(const [type,src] of [[g.VERTEX_SHADER,v],[g.FRAGMENT_SHADER,f]]){
   const s=g.createShader(type);g.shaderSource(s,src);g.compileShader(s);
   if(!g.getShaderParameter(s,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(s));
   g.attachShader(p,s)
  }
  g.linkProgram(p);if(!g.getProgramParameter(p,g.LINK_STATUS))throw Error(g.getProgramInfoLog(p));return p;
 }
 const main=program(V,F),finish=program(quad,post);
 function buffer(k,data,n){
  const b=g.createBuffer();g.bindBuffer(g.ARRAY_BUFFER,b);g.bufferData(g.ARRAY_BUFFER,data,g.DYNAMIC_DRAW);
  g.enableVertexAttribArray(k);g.vertexAttribPointer(k,n,g.FLOAT,false,0,0);return b
 }
 const colors=new Float32Array(groups.length*4),ids=new Float32Array(groups.length*2);
 for(let i=0;i<groups.length;i++){
  const m=materials[i];ids.set([m,groups[i]],2*i);
  for(let j=0;j<3;j++)colors[i*4+j]=palette[m][j]/255;
 }
 const pos=buffer(0,world,3),norm=buffer(1,normal,3);
 buffer(2,colors,4);buffer(3,ids,2);
 g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,g.createBuffer());g.bufferData(g.ELEMENT_ARRAY_BUFFER,indices.map(x=>x/3),g.STATIC_DRAW);
 function target(){
  const fb=g.createFramebuffer(),color=g.createTexture(),depth=g.createTexture();
  return {fb,color,depth,resize(w,h){
   g.bindFramebuffer(g.FRAMEBUFFER,fb);
   for(const tex of [color,depth]){
    const d=tex===depth;
    g.bindTexture(g.TEXTURE_2D,tex);
    g.texImage2D(g.TEXTURE_2D,0,d?g.DEPTH_COMPONENT24:g.RGBA8,w,h,0,d?g.DEPTH_COMPONENT:g.RGBA,d?g.UNSIGNED_INT:g.UNSIGNED_BYTE,null);
    for(const a of [g.TEXTURE_MIN_FILTER,g.TEXTURE_MAG_FILTER])g.texParameteri(g.TEXTURE_2D,a,d?g.NEAREST:g.LINEAR);
    for(const a of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T])g.texParameteri(g.TEXTURE_2D,a,g.CLAMP_TO_EDGE);
    g.framebufferTexture2D(g.FRAMEBUFFER,d?g.DEPTH_ATTACHMENT:g.COLOR_ATTACHMENT0,g.TEXTURE_2D,tex,0)
   }
   if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)throw Error('Incomplete render target')
  }}
 }
 const shadow=target(),mirror=target(),frame=target();shadow.resize(1024,1024);
 let prog=main;
 const u=k=>g.getUniformLocation(prog,k),integer=(k,v)=>g.uniform1i(u(k),v);
 function texture(name,i,tex){integer(name,i);g.activeTexture(g.TEXTURE0+i);g.bindTexture(g.TEXTURE_2D,tex)}
 function render({width:w,height:h,yaw,pitch,dist,eye,mode,cycle},phase,stage,cleared){
  if(g.isContextLost())throw Error('WebGL context lost');
  if(canvas.width!==w||canvas.height!==h){
   canvas.width=w;canvas.height=h;frame.resize(w,h);mirror.resize(w>>1,h>>1);
  }
  for(const [b,a] of [[pos,world],[norm,normal]]){
   g.bindBuffer(g.ARRAY_BUFFER,b);g.bufferSubData(g.ARRAY_BUFFER,0,a);
  }
  g.useProgram(prog=main);g.enable(g.DEPTH_TEST);
  const c=Math.cos(yaw),s=Math.sin(yaw),a=Math.cos(pitch),b=Math.sin(pitch),f=eye?5.2:2.86;
  g.uniform3fv(u('eye'),eye||[.246+dist*s*a,0-dist*c*a,.399+dist*b]);
  g.uniform3f(u('right'),c,s,0);g.uniform3f(u('up'),-s*b,c*b,a);g.uniform3f(u('front'),-s*a,c*a,-b);
  g.uniform2f(u('focal'),f*h/w,f);g.uniform2f(u('size'),w,h);
  g.uniform1f(u('mountX'),cycle?.arm[3]||0);g.uniform1f(u('phase'),phase);g.uniform1f(u('stage'),stage);integer('cleared',cleared?1:0);
  function pass(out,width,height,k){
   integer('pass',k);g.bindFramebuffer(g.FRAMEBUFFER,out.fb);g.viewport(0,0,width,height);
   g.clearColor(.047,.078,.071,0);g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);
   g.drawElements(g.TRIANGLES,indices.length,g.UNSIGNED_INT,0);
  }
  texture('shadowTex',0,null);texture('mirrorTex',1,null);pass(shadow,1024,1024,2);
  texture('shadowTex',0,shadow.depth);pass(mirror,w>>1,h>>1,1);
  texture('mirrorTex',1,mirror.color);g.generateMipmap(g.TEXTURE_2D);
  g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR_MIPMAP_LINEAR);
  pass(frame,w,h,0);
  g.bindFramebuffer(g.FRAMEBUFFER,null);g.disable(g.DEPTH_TEST);g.useProgram(prog=finish);
  texture('frame',0,frame.color);texture('depth',1,frame.depth);integer('mode',mode==='rgb'?0:mode==='depth'?1:2);
  g.uniform1f(u('focus'),dist);g.uniform2f(u('size'),w,h);g.drawArrays(g.TRIANGLES,0,3);
  return {canvas}
 }
 render.pick=()=>{
  const w=canvas.width,h=canvas.height,a=new Uint8Array(w*h*4),mask=new Uint8Array(w*h);
  g.bindFramebuffer(g.FRAMEBUFFER,frame.fb);g.readPixels(0,0,w,h,g.RGBA,g.UNSIGNED_BYTE,a);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++)mask[j*w+i]=a[((h-j-1)*w+i)*4+3];
  return mask
 };
 return render
}
