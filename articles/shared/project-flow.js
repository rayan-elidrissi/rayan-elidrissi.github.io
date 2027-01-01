(() => {
  // Labels follow the experiment in each article. Animation timing is illustrative.
  const studies = {
    pulsar: {
      input:'ARM STATE', source:'Joint angles', extra:'ARM MODEL', detail:'Forearm length',
      a:['KINEMATICS','Compute the wrist position','from the joint angles and','link lengths.','3 joints'],
      edge:'Wrist pose', b:['POLICY','Use the wrist, part and','gripper state to choose','the next movement.','2 × 128 units'],
      result:'Grasp attempt', note:'12 mm tolerance'
    },
    vibe: {
      input:'DETECTIONS',source:'Two hands',extra:'TRACK HISTORY',detail:'Position + velocity',
      a:['PREDICT','Estimate where each hand','will appear in the next','frame.','Kalman filter'],
      edge:'Prediction', b:['ASSOCIATE','Match boxes to tracks','using motion and visual','similarity.','Appearance cue on'],
      result:'Identity after crossing',note:'Simulated example'
    },
    hand: {
      input:'CAMERA',source:'120 frames/s',extra:'WORKER',detail:'Ready for a frame',
      a:['SCHEDULE','Take the newest frame.','Discard older frames','still waiting in the queue.','Latest frame only'],
      edge:'Frame',b:['INFER','Estimate a 3D hand pose','and send the result to','the display.','9 ms mean latency'],
      result:'Displayed pose',note:'60 Hz display'
    },
    memory: {
      input:'HOST RAM',source:'Activation',extra:'GPU MEMORY',detail:'Space available',
      a:['PREFETCH','Start copying the tensor','before the backward pass','needs it.','96 MB example'],
      edge:'Tensor',b:['OVERLAP','Run other GPU work','while the activation','moves back to the GPU.','≈ 7 ms transfer'],
      result:'Backward pass',note:'Copy hidden by compute'
    },
    cache: {
      input:'REQUEST',source:'One file',extra:'LOCAL STORAGE',detail:'Cached files',
      a:['LOCAL LOOKUP','Check whether the file','is available on the','requesting node.','8 edge nodes'],
      edge:'Miss',b:['PEER LOOKUP','Ask the other seven','nodes before contacting','the origin server.','Example with a peer hit'],
      result:'File served by a peer',note:'No origin request'
    }
  };
  const seq=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
  const rect=(x,y,w,h,r,fill,stroke='none')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}"/>`;
  const label=(x,y,s,size=14,color='#fff',weight=400,anchor='middle')=>
    `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" font-weight="${weight}" text-anchor="${anchor}">${s}</text>`;
  const stroke=(d,c='#b1afff',w=1.5)=>`<path d="${d}" stroke="${c}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  const dot=(x,y,r,c)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
  const signal=(d,delay=0,time=1.5)=>stroke(d,'#aaaaba',1.15)+
    `<circle r="3" fill="white" opacity="0"><animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.08;.92;1" dur="${time}s" begin="${delay}s" repeatCount="indefinite"/><animateMotion path="${d}" dur="${time}s" begin="${delay}s" repeatCount="indefinite"/></circle>`;
  const motion=(x,y,t=3)=>`<animateTransform attributeName="transform" type="translate" values="0 0;${x} ${y};0 0" dur="${t}s" repeatCount="indefinite"/>`;
  const ink='#e8e9ff', violet='#a8a5ff', mint='#85e3ce';
  function scene(key,output){
    if(key==='pulsar'){
      const elbow=output?69:60, wrist=output?120:102;
      return stroke('M15 87H145','#646573')+rect(19,78,26,8,2,ink)+
        stroke(`M32 77L${elbow} 19L${wrist} 45`,'#626278',11)+
        stroke(`M32 77L${elbow} 19L${wrist} 45`,ink,6)+
        [[32,77],[elbow,19],[wrist,45]].map(([x,y])=>dot(x,y,8,violet)+dot(x,y,4,'#252535')).join('')+
        stroke(`M${wrist} 53v9m-14 0h28`,ink,3)+
        [-1,1].map(k=>`<g>${output?motion(-k*5,0):''}${stroke('M'+(wrist+k*14)+' 62v17',ink,3)}</g>`).join('')+rect(113,70,14,16,2,mint);
    }
    if(key==='vibe'){
      return [mint,violet].map((c,i)=>{
        const x=i?105:17,y=i?33:15;
        return `<g>${motion(i?-88:88,0,5)}${rect(x,y,38,48,3,c+'20',c)}${stroke(`M${x+6} ${y+35}l6 -8v-13m0 12l6 -15m-4 16l10 -14m-7 16l12 -10m-11 13l13 -6`,c,2)}${output?label(x+19,y+62,i?'B':'A',12,c,700):''}</g>`;
      }).join('');
    }
    if(key==='hand'){
      const fingers=[[[57,70],[45,64],[35,53],[25,50]],[[59,50],[54,34],[49,23],[44,14]],[[75,46],[76,31],[77,18],[78,8]],[[91,49],[96,35],[100,25],[102,16]],[[104,56],[114,46],[121,40],[127,34]]];
      return `<g>${motion(7,-2)}${stroke('M57 70L59 50L75 46L91 49L104 56',violet)}${fingers.map((pts,i)=>stroke('M80 89L'+pts.map(p=>p.join(' ')).join('L'),output?violet:ink,output?2:5)+pts.map(([x,y])=>dot(x,y,output?3:2,output?mint:violet)).join('')).join('')}${dot(80,89,4,ink)}</g>`;
    }
    if(key==='memory'){
      if(!output)return seq(4,i=>`<g transform="translate(0 ${-i*12})">${stroke('M24 65L80 43L136 65L80 87Z',violet,2)}${seq(4,k=>stroke(`M${35+k*11} ${61-k*4.4}l56 22`,ink,1))}</g>`);
      return label(16,22,'Copy',12,ink,400,'start')+label(16,62,'Compute',12,ink,400,'start')+
        [92,126].map((w,i)=>rect(16,29+i*40,w,10,2,'#44445a')+`<rect x="16" y="${29+i*40}" width="${w}" height="10" rx="2" fill="${i?mint:violet}"><animate attributeName="width" values="0;${w};${w}" keyTimes="0;${i ? .85 : .62};1" dur="3s" repeatCount="indefinite"/></rect>`).join('');
    }
    if(!output)return stroke('M58 15H90L108 33V85H58ZM90 15V33H108M68 48H98M68 58H98M68 68H87',ink,2);
    return seq(7,i=>{let x=80+60*Math.cos(i*2*Math.PI/7),y=50+38*Math.sin(i*2*Math.PI/7);
      return (i===6?signal(`M${x} ${y}L80 50`,0,1.2):stroke(`M${x} ${y}L80 50`,'#57576c'))+dot(x,y,6,i===6?mint:violet)})+dot(80,50,8,ink);
  }
  function diagram(key,mobile){
    const data=studies[key];
    const panel=(x,y,arr)=>`<g transform="translate(${x} ${y})">${rect(0,0,212,144,9,'#6363d1','#aeaaff')}${label(14,25,arr[0],15,'white',700,'start')}${arr.slice(1,4).map((s,i)=>label(14,51+18*i,s,14,'#fff',400,'start')).join('')}${label(14,125,arr[4],12,'#f0efff',400,'start')}</g>`;
    const [ax,ay,bx,by]=mobile?[64,198,64,426]:[208,127,537,127];
    const [ix,iy,ox,oy]=mobile?[10,35,90,627]:[16,43,784,119];
    const [ex,ey]=mobile?[175,70]:[16,278];
    const [cx,cy]=mobile?[170,384]:[478,199];
    return `<svg viewBox="0 0 ${mobile?'340 792':'960 390'}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      ${mobile?rect(42,173,256,419,12,'#404078','#8686db'):rect(190,75,578,245,12,'#404078','#8686db')}
      ${mobile?signal('M90 135V198')+signal('M250 126V198',.3)+signal('M170 342V372',.4,.65)+signal('M170 396V426',1.05,.65)+signal('M170 570V627',.6):
        signal('M176 93H270V127')+signal('M166 306H270V271',.2)+signal('M420 199H434',.35,.7)+signal('M522 199H537',1.05,.7)+signal('M749 199H784',.5,1)}
      ${label(ix+80,iy-10,mobile?data.input+' / '+data.source:data.input,11,'#d0d0da',500)}
      ${label(ex+75,ey-10,data.extra,11,'#d0d0da',500)}
      ${rect(ex,ey,150,56,8,'#232326','#616168')}${label(ex+75,ey+33,data.detail,13)}
      ${rect(ix,iy,160,100,9,'#1b1b20','#505055')}
      <g transform="translate(${ix} ${iy})">${scene(key,false)}</g>
      ${mobile?'':label(ix+80,iy+124,data.source,14)}
      ${panel(ax,ay,data.a)}${panel(bx,by,data.b)}
      ${rect(cx-44,cy-12,88,24,10,'#58599c','#b9baff')}${label(cx,cy+4,data.edge,12)}
      ${rect(ox,oy,160,100,9,'#1b1b20','#505055')}
      <g transform="translate(${ox} ${oy})">${scene(key,true)}</g>
      ${label(ox+80,oy+121,data.result,14)}${label(ox+80,oy+139,data.note,12,'#bebec7')}
    </svg>`;
  }
  const host=document.querySelector('project-flow');
  if(!host || !studies[host.dataset.study])return;
  const root=host.attachShadow({mode:'open'});
  const narrow=matchMedia('(max-width:768px)'), reduce=matchMedia('(prefers-reduced-motion:reduce)');
  let visible=false;
  function playback(){
    const svg=root.querySelector('svg');
    if(visible && !reduce.matches && !document.hidden)svg.unpauseAnimations();
    else svg.pauseAnimations();
  }
  function draw(){
    root.innerHTML=`<style>
      :host{display:block;background:#0c0c0c;margin:30px 0;color-scheme:dark}
      svg{display:block;width:100%;font-family:Arial,sans-serif}
      @media(min-width:1040px){:host{width:min(1060px,94vw);margin-inline:calc((100% - min(1060px,94vw))/2)}}
      @media(max-width:768px){:host{max-width:400px;margin:24px auto}}
      @media print{:host{break-inside:avoid;print-color-adjust:exact}}
    </style>${diagram(host.dataset.study,narrow.matches)}`;
    playback();
  }
  draw();
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;playback()}).observe(host);
  narrow.addEventListener('change',draw);
  reduce.addEventListener('change',playback);
  document.addEventListener('visibilitychange',playback);
})();
