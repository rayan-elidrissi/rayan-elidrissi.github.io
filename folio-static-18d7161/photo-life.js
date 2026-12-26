(() => {
  const original=document.querySelector('#projects .project-path');
  if(!original)return;
  const host=document.createElement('div');
  host.className='project-life';
  host.setAttribute('role','group');
  host.setAttribute('aria-label','Project Explorer');
  host.innerHTML=`
    <div class="explorer-title">
      <strong>Project Explorer</strong>
      <button type="button" class="view-tools" aria-expanded="false" aria-controls="camera-tools playback-tools" title="Camera and playback controls">View</button>
      <button type="button" class="homeview"  title="Reset camera" aria-label="Reset camera">↺</button>
      <button type="button" class="expand-map" title="Enlarge viewport" aria-label="Enlarge viewport"></button>
      <button type="button" popovertarget="explorer-help" title="How to use Project Explorer" aria-label="How to use Project Explorer">?</button>
    </div>
    <div id="explorer-help" popover role="dialog" aria-labelledby="explorer-help-title">
      <div class="explorer-title"><strong id="explorer-help-title">Project Explorer help</strong>
        <button type="button" popovertarget="explorer-help" popovertargetaction="hide" aria-label="Close help">×</button>
      </div>
      <p>Click a title or its model to open a project. The blue row follows the object held by the gripper when its project is available.</p>
      <p>Drag to look around. Select View for camera, zoom, depth and playback controls. Choose ↺ to reset the camera. Grip reruns this pick in MuJoCo at the selected force per finger. A dropped object pauses the trial. Play retries at 5 N.</p>
      <p>Press the red switch or D in the scene to sweep the table and dance. Press again to reset. The simulated Franka Emika Panda tracks the conveyor, selects opposing contact points on each model, turns it to show the sides and underside to the tripod camera (View → Scan camera) and puts it back on the moving belt.</p>
      <p>Dimensions describe the scaled models. The D405 nominal mass is 58 g. Other masses and friction coefficients are estimates, except the Crazyflie mass from its robot model.</p>
      <p>Space pauses or resumes the conveyor. Use the arrow keys to orbit and + or − to zoom.</p>
    </div>`;
  const projects = [...original.querySelectorAll('a')].map(a => ({
    id:Number(a.dataset.model), name:a.getAttribute('aria-label'), href:a.getAttribute('href')
  }));
  if (!projects.length) return;
  const rows=new Map();
  const map=document.createElement('div');
  map.className='vector-map';
  map.innerHTML=`<div class="space">
    <div class="views" id="camera-tools">
      <select aria-label="Viewport camera">
        <option value="perspective">Perspective</option><option value="overhead">Overhead</option>
        <option value="scan">Scan camera</option><option value="side">Side</option><option value="custom" hidden>Orbit</option>
      </select>
      <div class="channels" role="group" aria-label="Render view">
        <button type="button" data-mode="rgb" aria-pressed="true" title="Rendered color">RGB</button>
        <button type="button" data-mode="depth" aria-pressed="false" title="Relative camera depth">Depth</button>
        <button type="button" data-mode="ids" aria-pressed="false" aria-label="Segmentation" title="Object segmentation">Seg</button>
      </div>
    <div class="lens"><button type="button" data-zoom="-.13" aria-label="Zoom in">+</button><button type="button" data-zoom=".13" aria-label="Zoom out">−</button></div>
    </div>
    <div class="stage">
    <canvas class="scene loading" tabindex="0" aria-label="Select a project from the list or the 3D scene. Drag to orbit, use plus or minus to zoom, or press Space to play."></canvas>
    <canvas class="axes" width="144" height="144" aria-hidden="true"></canvas>
    </div>
    <div class="transport" id="playback-tools">
      <button type="button" class="restart" title="Rewind" aria-label="Rewind"></button>
      <button type="button" class="previous" title="Previous frame" aria-label="Previous frame"></button>
      <button type="button" class="play" title="Play conveyor" aria-label="Play conveyor"></button>
      <button type="button" class="next" title="Next frame" aria-label="Next frame"></button>
      <span class="phase"></span>
      <select class="grip-force" aria-label="Test grip force per jaw" title="Run MuJoCo for this pick, in newtons per finger">
        <option value="">Grip · 5 N</option><option value=".15">0.15 N</option><option>1 N</option><option>3 N</option><option>5 N</option><option>8 N</option>
      </select>
    </div>
  </div>`;
  const space=map.firstChild;
  const pairing=document.createElement('div');
  pairing.className='pairing';
  pairing.setAttribute('aria-live','off');
  pairing.setAttribute('aria-atomic','true');
  const activity=document.createElement('span');activity.style.flex='1';pairing.append(activity);
  const play=space.querySelector('.play');
  pairing.prepend(play);
  const tools=host.querySelector('.view-tools');
  tools.onclick=()=>{
    const open=host.classList.toggle('controls-open');
    tools.setAttribute('aria-expanded',String(open));
  };
  const party=document.createElement('button');
  party.type='button';party.className='stage-switch';party.textContent='●';
  host.querySelector('.view-tools').before(party);
  let show=-1,clock=0,elapsed=0,visible=false;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  // One physical clock for both workers. The 1.72 m drop sets the period.
  // A weak alternating load sustains a little movement after a push decays.
  const gravityOverLength=9.81/1.72;
  let stopAngle=0,stopSpeed=.082,stopTime=0;
  function advanceSwitch(seconds){
    if(reduced.matches){stopAngle=stopSpeed=0;return}
    const count=Math.ceil(seconds*120),dt=seconds/count;
    for(let i=0;i<count;i++){
      stopTime+=dt;
      const load=.018*Math.cos(2.35*stopTime)+.006*Math.cos(1.81*stopTime);
      stopSpeed+=(load-gravityOverLength*Math.sin(stopAngle)-.38*stopSpeed)*dt;
      stopAngle+=stopSpeed*dt;
    }
  }
  function pushSwitch(){
    if(reduced.matches)return;
    // Bound the swing energy even when the button is pressed repeatedly.
    const limit=Math.sqrt(Math.max(0,2*gravityOverLength*(Math.cos(stopAngle)-Math.cos(.053))));
    stopSpeed=-Math.min(limit,.105+Math.abs(stopSpeed)*.35);
  }
  function labelSwitch(){
    party.title=show<0?'Sweep the table & dance (D)':'Restore the table (D)';
    party.setAttribute('aria-label',party.title);
    party.setAttribute('aria-pressed',String(show>=0));
  }
  labelSwitch();
  function info(i){
    const {name,g,mu,mm}=pandaCell.props[i],cellScale=pandaCell.catalog[i].scale;
    return (name+' · '+g+' g')+'\n'+mm.map(v=>Math.round(v*cellScale)).join(' × ')+' mm · μ '+mu+' (sim)';
  }
  let hitMap=null,held=-1;
  function pickProject(e){
    const rect=canvas.getBoundingClientRect();
    let w=canvas.width,h=canvas.height;
    let x=Math.floor((e.clientX-rect.left)*w/rect.width);
    let y=Math.floor((e.clientY-rect.top)*h/rect.height);
    if(x<0||x>=w||y<0||y>=h)return -1;
    const radius=Math.ceil((e.pointerType==='touch'?9:4)*w/rect.width);
    if(!hitMap)return -1;
    const hit=hitMap[y*w+x];
    if(hit===2)return -2;
    if(show>=pandaCell.lead)return -1;
    if(rows.has(hit-8))return hit-8;
    if(hit!==0&&hit!==6)return -1;
    let nearest=-1,best=radius*radius;
    for(let v=Math.max(0,y-radius);v<=Math.min(h-1,y+radius);v++){
      for(let u=Math.max(0,x-radius);u<=Math.min(w-1,x+radius);u++){
        const id=hitMap[v*w+u]-8,d=(u-x)**2+(v-y)**2;
        if(rows.has(id)&&d<best){nearest=id;best=d}
      }
    }
    return nearest;
  }
  const home={yaw:.305,pitch:.598,dist:1.69};
  const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
  const canvas=space.querySelector('.scene'),surface=canvas.getContext('2d',{alpha:false});
  const axes=space.querySelector('.axes').getContext('2d');
  const camera=space.querySelector('select');
  const modes=[...space.querySelectorAll('[data-mode]')];
  let view={...home},mode='rgb',step=0,playing=false,drag;
  const list=document.createElement('ul');
  list.className='folder-list';list.setAttribute('aria-label','Projects');
  projects.forEach(p=>{
    const i=p.id;
    const item=document.createElement('li'),link=document.createElement('a');
    link.href=p.href;link.textContent=p.name;
    link.style.setProperty('--project-icon',(i*100/15)+'%');
    rows.set(i,item);item.append(link);list.append(item);
    link.setAttribute("aria-description",info(i));
  });
  function drawAxes({yaw,pitch}){
    const c=Math.cos(yaw),s=Math.sin(yaw),a=Math.cos(pitch),b=Math.sin(pitch);
    axes.clearRect(0,0,144,144);axes.font='bold 24px Arial';axes.textAlign='center';
    const lines=[[c,s*b,s*a,'#f45344','X'],[s,-c*b,-c*a,'#82ce49','Y'],[0,-a,b,'#499af8','Z']];
    for(const [u,v,,color,label] of lines.sort((x,y)=>x[2]-y[2])){
      const x=72+u*48,y=72+v*48;
      axes.beginPath();axes.moveTo(72,72);axes.lineTo(x,y);
      axes.lineWidth=6;axes.strokeStyle=color;axes.stroke();
      axes.beginPath();axes.arc(x,y,16,0,Math.PI*2);axes.fillStyle=color;axes.fill();
      axes.fillStyle='#10131b';axes.fillText(label,x,y+8);
    }
    axes.beginPath();axes.arc(72,72,7,0,Math.PI*2);axes.fillStyle='#ddd';axes.fill();
  }
  const phase=space.querySelector('.phase');
  const previous=space.querySelector('.previous'),next=space.querySelector('.next'),rewind=space.querySelector('.restart');
  // One clock keeps the belt and the scan cycle in sync.
  const {sample,total,period}=createBeltPolicy(pandaCell);
  let displayed=0,refine,serial=0,visibleID=-1,pending=null,local,pausedAt=0;
  playing=!reduced.matches;
  function status(c){
    displayed=c?c.time:0;
    grip.disabled=testing||!c;
    const id=c?.id??-1;
    if(held!==id){
      rows.get(held)?.classList.remove('selected');
      rows.get(id)?.classList.add('selected');
      held=id;
    }
    const stage=c?c.stage:show<pandaCell.lead?'Reach':show<pandaCell.clear?'Sweep':show<pandaCell.beat?'Return':'Dance';
    const message=c?.failed?'Grip lost · Play to retry at 5 N':show>=0?stage:rows.has(id)?stage+' · '+rows.get(id).textContent:'Click an object or title to open a project';
    if(activity.textContent!==message)activity.textContent=message;
    if(phase.textContent!==stage)phase.textContent=stage;
    play.title=playing?'Pause conveyor':'Resume conveyor';
    play.setAttribute('aria-label',play.title);
    play.classList.toggle('paused',playing);
  }
  function present({image,mask,request}){
    // An earlier high-resolution frame can finish after a new camera move.
    if(request.id<=visibleID||request.id<pausedAt)return;
    visibleID=request.id;
    const {width,height}=request;
    if(width!==canvas.width||height!==canvas.height){
      canvas.width=width;canvas.height=height;
    }
    surface.putImageData(new ImageData(image,width,height),0,0);
    hitMap=mask;
    canvas.classList.remove('loading');
    drawAxes(request);status(request.cycle);
  }
  // Two bounded queues allow the physics clock to advance while a higher
  // resolution still is in flight. Only the newest pending sample is useful.
  const lanes=[];
  function complete(lane,data){
    lane.busy=false;
    present(data);
    if(pending){const request=pending;pending=null;submit(request)}
  }
  function submit(request){
    const lane=lanes.find(l=>!l.busy);
    if(!lane){pending=request;return}
    lane.busy=true;
    if(lane.worker)lane.worker.postMessage({request});
    else{
      if(!local)local=createRobotCell(pandaCell);
      requestAnimationFrame(()=>complete(lane,{...local(request),request}));
    }
  }
  try{
    const code=createTrack.toString()+'\n'+createRobotCell.toString()+'\nlet render;onmessage=({data})=>{if(data.model){render=createRobotCell(data);return}const request=data.request,{image,mask}=render(request);postMessage({image,mask,request},[image.buffer,mask.buffer])}';
    const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
    for(let i=0;i<(navigator.hardwareConcurrency>=4?2:1);i++){
      const worker=new Worker(url),lane={worker,busy:false};
      worker.onmessage=event=>complete(lane,event.data);
      worker.onerror=()=>{
        worker.terminate();lane.worker=null;lane.busy=false;
        pending=null;redraw();
      };
      worker.postMessage(pandaCell);lanes.push(lane);
    }
    URL.revokeObjectURL(url);
  }catch{}
  if(!lanes.length)lanes.push({busy:false});
  function draw(motion){
    const width=motion?clamp(space.clientWidth,300,414):clamp(Math.round(space.clientWidth*1.95),690,1460);
    const cycle=show<0?sample(step):null;
    submit({...view,id:++serial,width,height:Math.round(width*310/360),mode,step:cycle?cycle.n:0,motion,show,cycle,beltTime:(step+Math.max(0,show))/total,stopAngle:reduced.matches?0:stopAngle});
  }
  // Baseline rolls are cached for instant playback and deterministic scrubbing.
  // Changing the force computes a fresh free-body trajectory in a local worker.
  const grip=space.querySelector('.grip-force');
  let engineLoad,testing=false;
  function loadEngine(){
    if(!engineLoad)engineLoad=new Promise((ok,fail)=>{
      const script=document.createElement('script');
      script.src='folio-static-18d7161/assets/grip-engine.js?v=contact1';
      script.onload=()=>ok(window.gripEngine);
      script.onerror=()=>{engineLoad=null;fail(new Error('MuJoCo unavailable'))};
      document.head.append(script);
    });
    return engineLoad;
  }
  grip.onchange=async()=>{
    if(testing||show>=0)return;
    const force=parseFloat(grip.value)||5,start=displayed-displayed%period;step=displayed;
    playing=false;testing=true;grip.disabled=true;pending=null;pausedAt=serial+1;
    phase.textContent='Solving…';
    let worker,url;
    try{
      const engine=await loadEngine();
      const frames=Array.from({length:period+1},(_,i)=>sample(start+i,true));
      const id=frames[100].id;
      url=URL.createObjectURL(new Blob([engine.worker],{type:'text/javascript'}));
      worker=new Worker(url);
      const result=await new Promise((ok,fail)=>{
        worker.onmessage=({data})=>data.error?fail(new Error(data.error)):ok(data);
        worker.onerror=e=>fail(new Error(e.message+' at '+e.lineno+':'+e.colno));
        worker.postMessage({id,force,frames,bytes:engine.bytes});
      });
      if(show<0&&step-step%period===start){
        if(!result.lost&&(!result.landed||result.landing>.012||result.bilateral!==result.air))result.lost=period-1;
        pandaCell.trial={start,...result};
        seek(start,true);
      }
    }catch(error){
      console.error(error);phase.textContent='Test unavailable';grip.selectedIndex=0;
    }finally{
      worker?.terminate();if(url)URL.revokeObjectURL(url);
      testing=false;grip.disabled=show>=0;
    }
  };
  function checkTrial(){
    const trial=pandaCell.trial;
    if(!trial)return;
    const t=step-trial.start;
    if(t<0||t>=period){delete pandaCell.trial;grip.selectedIndex=0}
    else if(trial.lost&&t>=trial.lost){step=trial.start+trial.lost;playing=false}
  }
  function finish(){
    clearTimeout(refine);
    if(!playing)refine=setTimeout(()=>{if(!playing&&!drag&&show<0)draw(false)},160);
  }
  function redraw(){draw(true);finish()}
  function seek(n,resume=false){
    playing=resume;show=-1;elapsed=0;labelSwitch();
    step=(n+total)%total;checkTrial();pending=null;pausedAt=serial+1;
    clock=performance.now();redraw();
  }
  function setPlay(active){
    const trial=pandaCell.trial;
    if(active&&trial?.lost&&displayed>=trial.start+trial.lost){
      delete pandaCell.trial;grip.selectedIndex=0;seek(trial.start,true);
    }else seek(displayed,active)
  }
  let resumeAfterShow=false;
  function toggleShow(){
    pushSwitch();
    if(show>=0){seek(step+show,resumeAfterShow);return}
    resumeAfterShow=playing;playing=false;show=0;elapsed=0;labelSwitch();clearTimeout(refine);
    view={...home};camera.value='perspective';mode='rgb';
    modes.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
    pending=null;pausedAt=serial+1;clock=performance.now();draw(true);
  }
  party.onclick=toggleShow;
  function animate(now){
    if(!visible||document.hidden||(show<0&&!playing)){clock=now;return}
    const dt=Math.min(120,now-clock);
    if(dt<50)return;
    clock=now;elapsed+=dt;
    const frames=Math.floor(elapsed/50);elapsed-=frames*50;
    advanceSwitch(frames*.05);
    if(show>=0){
      show+=frames;
      if(show>=pandaCell.dance.length){seek(step+show,resumeAfterShow);return}
    }else {step=(step+frames)%total;checkTrial()}
    draw(true);
  }
  if('IntersectionObserver' in window)new IntersectionObserver(([e])=>{visible=e.isIntersecting;clock=performance.now()}).observe(space);
  else visible=true;
  setInterval(()=>animate(performance.now()),25);
  play.onclick=()=>setPlay(!playing);
  rewind.onclick=()=>seek(0);
  previous.onclick=()=>seek(displayed-1);
  next.onclick=()=>seek(displayed+1);
  modes.forEach(b=>b.onclick=()=>{
    pausedAt=serial+1;mode=b.dataset.mode;
    modes.forEach(l=>l.setAttribute('aria-pressed',String(b===l)));
    redraw();
  });
  camera.onchange=()=>{
    view={...({perspective:home,scan:scanCamera(),overhead:{yaw:0,pitch:Math.PI/2,dist:1.64},
      side:{yaw:1.09,pitch:.52,dist:1.66}}[camera.value]||view)};
    redraw();
  };
  function orbit(yaw,pitch,dist){
    view={yaw,pitch:clamp(pitch,.085,Math.PI/2),dist:clamp(dist,.87,2.06)};
    camera.value='custom';redraw();
  }

  canvas.onpointerdown=e=>{
    if(e.button!==0||drag)return;
    canvas.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,...view,id:e.pointerId,picked:pickProject(e),moved:false};
  };
  canvas.onpointermove=e=>{
    if(!drag)return;
    if(drag.id!==e.pointerId)return;
    if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5)return;
    drag.moved=true;
    orbit(drag.yaw-(e.clientX-drag.x)*4/space.clientWidth,
      drag.pitch+(e.clientY-drag.y)*2.35/space.clientWidth,drag.dist);
  };

  canvas.onpointerup=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const {moved,picked,x,y}=drag;drag=null;
    if(moved||Math.hypot(e.clientX-x,e.clientY-y)>=5){finish();return}
    // The pendant may have moved away from the pointer since press-down.
    if(picked===-2){toggleShow();return}
    const link=rows.get(picked)?.firstElementChild;
    if(link){
      if(e.ctrlKey||e.metaKey)window.open(link.href,'_blank','noopener');
      else link.click();
    }
  };
  canvas.onlostpointercapture=canvas.onpointercancel=e=>{
    if(drag&&drag.id===e.pointerId){drag=null;finish()}
  };
  canvas.onkeydown=e=>{
    if(e.key.toLowerCase()==='d'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();if(!e.repeat)toggleShow();return}
    if(e.key===','||e.key==='.'){e.preventDefault();seek((playing?displayed:step)+(e.key==='.'?1:-1));return}
    if(e.key===' '){e.preventDefault();if(!e.repeat)setPlay(!playing);return}
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-','='].includes(e.key))return;
    e.preventDefault();
    orbit(view.yaw+.11*((e.key==='ArrowRight')-(e.key==='ArrowLeft')),
      view.pitch+.08*((e.key==='ArrowUp')-(e.key==='ArrowDown')),
      view.dist+.09*((e.key==='-')-['+','='].includes(e.key)));
  };
  space.querySelectorAll('[data-zoom]').forEach(b=>b.onclick=()=>orbit(view.yaw,view.pitch,view.dist+Number(b.dataset.zoom)));
  host.querySelector('.homeview').onclick=()=>{view={...home};camera.value='perspective';redraw()};
  const expand=host.querySelector('.expand-map');
  const dialog=document.createElement('dialog');
  dialog.className='bench-dialog';
  dialog.setAttribute('aria-label','Project Explorer');
  const marker=document.createComment('Project Explorer');
  expand.onclick=()=>{
    if(dialog.open){dialog.close();return}
    host.before(marker);dialog.append(host);dialog.showModal();
    expand.title='Restore window';expand.setAttribute('aria-label',expand.title);
    canvas.focus({preventScroll:true});
  };
  dialog.onclose=()=>{
    marker.replaceWith(host);
    expand.title='Enlarge viewport';expand.setAttribute('aria-label',expand.title);
    expand.focus({preventScroll:true});
  };
  host.append(map,list,pairing);
  original.replaceWith(host);document.body.append(dialog);
  drawAxes(view);
  status(sample(0));
  draw(true);
  finish();
  if('ResizeObserver' in window)new ResizeObserver(finish).observe(space);
})();


