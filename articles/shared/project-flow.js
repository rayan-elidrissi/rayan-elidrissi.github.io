(() => {
  // Labels follow the experiment in each article. Animation timing is illustrative.
  const studies = {
    arm_swap: true,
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
      edge:'Tensor',b:['OVERLAP','Run other GPU work','while the activation','moves back to the GPU.','â‰ˆ 7 ms transfer'],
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
  function armDiagram(mobile){
    const W=mobile?340:1150,H=mobile?814:458;
    const text=(x,y,str,size=14,col='#fff',align='middle',weight=400)=>label(x,y,str,size,col,weight,align);
    const wire=(d,start=0)=>signal(d,start,2.6).replace('1.15','0.85').replace('r="3"','r="1.8"');
    const film=(x,y,w,h,i)=>{
      const src='../shared/loops/arm_swap'+i;
      return '<video muted playsinline loop preload="metadata" poster="'+src+'.jpg" src="'+src+'.mp4" style="left:'+x/W*100+'%;top:'+y/H*100+'%;width:'+w/W*100+'%;height:'+h/H*100+'%;border-radius:8px;box-shadow:0 0 0 1px #ffffff42;'+(i?'filter:grayscale(1)':'')+'"></video>';
    };
    function module(x,y,second){
      let pattern='';
      if(second){
        pattern=stroke('M109 148V115L154 79L129 24L145 17L177 83L128 125V148','#fff',1);
        for(const [a,b] of [[119,120],[165,81],[137,21]])for(const r of [8,12,16])pattern+='<circle cx="'+a+'" cy="'+b+'" r="'+r+'" fill="none" stroke="white"/>';
      }else for(let i=0;i<24;i++)pattern+=stroke('M0 '+(115-i)+' Q45 '+(35+i*3)+' 88 '+(98-i)+' T188 '+(36+i*3),'white',.6);
      return '<g transform="translate('+x+' '+y+')">'+rect(0,0,188,146,9,'#7779f3','#bebeff')+'<g opacity=".13">'+pattern+'</g>'+
        text(14,23,second?'POLICY':'KINEMATICS',14,'white','start',600)+
        (second?['Predict motion and','gripper commands']:['Compute wrist position','from joint angles and','link lengths']).map((line,i)=>text(14,51+i*17,line,13,'white','start')).join('')+
        text(14,134,second?'2 × 128 hidden units':'3 revolute joints',12,'white','start')+'</g>';
    }
    const [x,y]=mobile?[76,219]:[235,199], [u,v]=mobile?[76,437]:[619,199];
    const [cx,cy]=mobile?[170,400]:[520,243];
    let svg=mobile?rect(48,164,244,436,10,'#424380','#8385fa'):rect(222,129,624,232,10,'#424380','#8385fa');
    svg+='<g letter-spacing="2.6">'+text(mobile?170:773,mobile?195:159,'ARM SWAP',mobile?15:16)+'</g>';
    svg+=mobile?wire('M245 137V154H90V219')+wire('M316 104H326V510H264',.4)+wire('M170 365V388')+wire('M170 412V437',.7)+wire('M170 583V621',1):
      wire('M157 86H649V199')+wire('M161 404H327V345',.6)+wire('M327 389V345',.1)+wire('M161 389H649V345',.9)+wire('M423 243H475')+wire('M565 243H619',.45)+wire('M807 243H911',1);
    const tx=mobile?251:87,ty=mobile?32:214;
    const ex=mobile?181:25,ey=mobile?86:371;
    svg+=text(mobile?86:90,mobile?20:41,'WRIST VIEW · 30 FPS',10,'#b4b4b4')+
      text(tx,ty,'TASK',10,'#989aff')+text(tx,ty+20,'“Pick up the part',14)+text(tx,ty+37,'and release it.”',14)+
      text(ex+68,ey-7,mobile?'':'ARM STATE',10,'#b4b4b4')+rect(ex,ey,136,50,9,'#232323','#666')+
      text(ex+11,ey+21,'Joint angles',13,'white','start')+text(ex+11,ey+38,'Link lengths',13,'white','start')+
      module(x,y,false)+module(u,v,true)+rect(cx-45,cy-12,90,24,8,'#696bb4','#c4c6ff')+text(cx,cy+4,'Wrist position',11)+
      text(mobile?170:1027,mobile?802:369,'Pick and place',14);
    if(!mobile)svg+=text(267,78,'Part position + gripper state',11,'#aaa')+text(872,237,'Action',10,'#ccc')+text(180,384,'rad',10,'#aaa')+text(180,418,'cm',10,'#aaa');
    return '<div class="flow"><svg viewBox="0 0 '+W+' '+H+'" aria-hidden="true">'+svg+'</svg>'+(mobile?film(12,30,148,110,0)+film(66,621,208,156,1):film(25,49,132,96,0)+film(911,153,231,188,1))+'</div>';
  }

  function diagram(key,mobile){
    if(key==='arm_swap')return armDiagram(mobile);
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
      svg{display:block;width:100%;font-family:var(--text-face,Arial,sans-serif)}
      @media(min-width:1040px){:host{width:min(1164px,92vw);margin-inline:calc((100% - min(1164px,92vw))/2)}}
      @media(max-width:768px){:host{max-width:400px;margin:24px auto}}
      @media print{:host{break-inside:avoid;print-color-adjust:exact}}
    </style>${diagram(host.dataset.study,narrow.matches)}`;
    if(host.dataset.study==='arm_swap'){
      const [a,b]=root.querySelectorAll('video');
      a.ontimeupdate=()=>{if(!a.paused && b.readyState>=2 && Math.abs(a.currentTime-b.currentTime)>.1)b.currentTime=a.currentTime};
    }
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
