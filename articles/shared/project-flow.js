(() => {
  // Labels follow the experiment in each article. Animation timing is illustrative.
  const studies = {
    pulsar: {
      input:'ARM STATE', source:'Joint angles', extra:'ARM MODEL', detail:'Forearm length',
      a:['KINEMATICS','Compute the wrist position','from the joint angles and','link lengths.','3 joints'],
      edge:'Wrist pose', b:['POLICY','Use the wrist, part and','gripper state to choose','the next movement.','2 × 128 units'],
      result:'Grasp and release', note:'Simulation · 12 mm tolerance'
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

  const rect=(x,y,w,h,r,fill,stroke='none')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}"/>`;
  const label=(x,y,s,size=14,color='#fff',weight=400,anchor='middle')=>
    `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" font-weight="${weight}" text-anchor="${anchor}">${s}</text>`;
  const stroke=(d,c='#b1afff',w=1.5)=>`<path d="${d}" stroke="${c}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  const signal=(d,delay=0,time=1.5)=>stroke(d,'#aaaaba',1.15)+
    `<circle r="3" fill="white" opacity="0"><animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.08;.92;1" dur="${time}s" begin="${delay}s" repeatCount="indefinite"/><animateMotion path="${d}" dur="${time}s" begin="${delay}s" repeatCount="indefinite"/></circle>`;
  function diagram(key,mobile){
    const data=studies[key];
    const panel=(x,y,arr)=>`<g transform="translate(${x} ${y})">${rect(0,0,212,144,9,'#6363d1','#aeaaff')}${label(14,25,arr[0],15,'white',700,'start')}${arr.slice(1,4).map((s,i)=>label(14,51+18*i,s,14,'#fff',400,'start')).join('')}${label(14,125,arr[4],12,'#f0efff',400,'start')}</g>`;
    const [ax,ay,bx,by]=mobile?[64,198,64,426]:[208,127,537,127];
    const [ix,iy,ox,oy]=mobile?[10,35,90,627]:[16,43,784,119];
    const [ex,ey]=mobile?[175,70]:[16,278];
    const [cx,cy]=mobile?[170,384]:[478,199];
    const clip=(x,y,id)=>{
      const base='../shared/loops/'+key+id;
      return `<video muted playsinline loop preload="none" poster="${base}.jpg" src="${base}.mp4"
        style="left:${100*x/(mobile?340:960)}%;top:${100*y/(mobile?792:390)}%;width:${16000/(mobile?340:960)}%"></video>`;
    };
    return `<div class="flow"><svg viewBox="0 0 ${mobile?'340 792':'960 390'}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      ${mobile?rect(42,173,256,419,12,'#404078','#8686db'):rect(190,75,578,245,12,'#404078','#8686db')}
      ${mobile?signal('M90 135V198')+signal('M250 126V198',.3)+signal('M170 342V372',.4,.65)+signal('M170 396V426',1.05,.65)+signal('M170 570V627',.6):
        signal('M176 93H270V127')+signal('M166 306H270V271',.2)+signal('M420 199H434',.35,.7)+signal('M522 199H537',1.05,.7)+signal('M749 199H784',.5,1)}
      ${label(ix+80,iy-10,mobile?data.input+' / '+data.source:data.input,11,'#d0d0da',500)}
      ${label(ex+75,ey-10,data.extra,11,'#d0d0da',500)}
      ${rect(ex,ey,150,56,8,'#232326','#616168')}${label(ex+75,ey+33,data.detail,13)}
      ${rect(ix,iy,160,100,9,'#1b1b20','#505055')}
      ${mobile?'':label(ix+80,iy+124,data.source,14)}
      ${panel(ax,ay,data.a)}${panel(bx,by,data.b)}
      ${rect(cx-44,cy-12,88,24,10,'#58599c','#b9baff')}${label(cx,cy+4,data.edge,12)}
      ${rect(ox,oy,160,100,9,'#1b1b20','#505055')}
      ${label(ox+80,oy+121,data.result,14)}${label(ox+80,oy+139,data.note,12,'#bebec7')}
    </svg>${clip(ix,iy,0)}${clip(ox,oy,1)}</div>`;
  }
  const host=document.querySelector('project-flow');
  if(!host || !studies[host.dataset.study])return;
  const root=host.attachShadow({mode:'open'});
  const narrow=matchMedia('(max-width:768px)'), reduce=matchMedia('(prefers-reduced-motion:reduce)');
  let visible=false;
  function playback(){
    const svg=root.querySelector('svg');
    const running=visible && !reduce.matches && !document.hidden;
    for(const video of root.querySelectorAll('video')){
      if(running)video.play().catch(()=>{});
      else video.pause();
    }
    if(running)svg.unpauseAnimations();
    else svg.pauseAnimations();
  }
  function draw(){
    root.innerHTML=`<style>
      :host{display:block;background:#0c0c0c;margin:30px 0;color-scheme:dark}
      .flow{position:relative}video{position:absolute;display:block;aspect-ratio:8/5;border-radius:6%;object-fit:cover}
      svg{display:block;width:100%;font-family:Arial,sans-serif}
      @media(min-width:1040px){:host{width:min(1164px,92vw);margin-inline:calc((100% - min(1164px,92vw))/2)}}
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
const demo = document.querySelector('.demo-reel');
if (demo && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) demo.play().catch(() => {});
    else demo.pause();
  }, { threshold: 0.3 }).observe(demo);
}
