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
      <p>Click a project title or its model. The highlighted row follows the two grippers.</p>
      <p>The two Panda arms lift a model directly off the moving belt and place it in the green slot. The spot it leaves becomes the next target.</p>
      <p>Drag to orbit, use + and − to zoom or select View for cameras, render modes and speed. Space pauses playback. The red button or D switches the transfer motion.</p>
      <p>This is a kinematic simulation. Each gripper adjusts its opening to the depth of the model.</p>
    </div>`;
  const projects = [...original.querySelectorAll('a')].map((a,i) => ({id:Number(a.dataset.model??i),
    name: a.getAttribute('aria-label'), href: a.getAttribute('href')
  }));

  if (!projects.length) return;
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
    <canvas class="scene loading" tabindex="0" aria-label="Select a model or a title to open its project. Drag to orbit, use plus or minus to zoom, or press Space to play."></canvas>
    <canvas class="axes" width="144" height="144" aria-hidden="true"></canvas>
    </div>
    <div class="transport" id="playback-tools">
      <button type="button" class="restart" title="Rewind" aria-label="Rewind"></button>
      <button type="button" class="previous" title="Previous frame" aria-label="Previous frame"></button>
      <button type="button" class="play" title="Play conveyor" aria-label="Play conveyor"></button>
      <button type="button" class="next" title="Next frame" aria-label="Next frame"></button>
      <span class="phase"></span>
      <select class="grip-force" aria-label="Conveyor speed" title="Conveyor speed">
        <option value=".5">0.5×</option><option value=".75">0.75×</option><option selected value="1">1×</option>
      </select>
    </div>
  </div>`;
  const space=map.firstChild;
  const pairing=document.createElement('div');
  pairing.className='pairing';
  pairing.setAttribute('aria-live','polite');
  pairing.setAttribute('aria-atomic','true');
  const activity=document.createElement('span');activity.style.flex='1';pairing.append(activity);
  const play=space.querySelector('.play');
  pairing.prepend(play);
  const speed=space.querySelector('.grip-force');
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
  // Free decay after a push. The pivot is 2.115 m above the table,
  // the centre of the pendant is at 0.674 m. No continuous forcing.
  const gravityOverLength=9.81/1.441,decay=.52;
  const frequency=Math.sqrt(gravityOverLength-decay*decay);
  let stopAngle=0,stopSpeed=0;
  function advanceSwitch(dt){
    if(reduced.matches){stopAngle=stopSpeed=0;return}
    const c=Math.cos(frequency*dt),s=Math.sin(frequency*dt)/frequency;
    const envelope=Math.exp(-decay*dt),x=stopAngle,v=stopSpeed;
    stopAngle=envelope*(x*c+(v+decay*x)*s);
    stopSpeed=envelope*(v*c-(gravityOverLength*x+decay*v)*s);
    if(Math.hypot(stopAngle,stopSpeed/frequency)<.0002)stopAngle=stopSpeed=0;
  }
  function pushSwitch(){
    if(!reduced.matches)stopSpeed=Math.max(-.19,stopSpeed-.155);
  }
  function labelSwitch(){
    party.title=show<0?'Wave on transfer (D)':'Normal transfer (D)';
    party.setAttribute('aria-label',party.title);
    party.setAttribute('aria-pressed',String(show>=0));
  }
  function info(i){return pandaCell.props[i].name}
  let hitMap=null,held=-1;
  function pickProject(e){
    const rect=canvas.getBoundingClientRect();
    let w=canvas.width,h=canvas.height;
    let x=Math.floor((e.clientX-rect.left)*w/rect.width);
    let y=Math.floor((e.clientY-rect.top)*h/rect.height);
    if(x<0||x>=w||y<0||y>=h)return -1;
    const radius=Math.ceil((e.pointerType==='touch'?9:4)*w/rect.width);
    if(studio){
      hitMap=studio.pick({x,y,r:radius});
      w=h=radius*2+1;x=y=radius;
    }
    if(!hitMap)return -1;
    const hit=hitMap[y*w+x];
    if(hit===2)return -2;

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
  const home={yaw:.15,pitch:.37,dist:2.04};
  const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
  const canvas=space.querySelector('.scene'),surface=canvas.getContext('2d',{alpha:false});
  const axes=space.querySelector('.axes').getContext('2d');
  const camera=space.querySelector('select');
  const modes=[...space.querySelectorAll('[data-mode]')];
  let view={...home},mode='rgb',step=0,playing=false,drag;
  const list=document.createElement('ul');
  list.className='folder-list';list.setAttribute('aria-label','Projects');
  const rows=new Map();
  projects.forEach(p=>{const i=p.id;
    const item=document.createElement('li'),link=document.createElement('a');
    link.href=p.href;link.textContent=p.name;
    link.style.setProperty('--project-icon',(i*100/15)+'%');
    item.append(link);list.append(item);rows.set(i,item);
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
  let displayed=0,refine,serial=0,visibleID=-1,pending=null,local,pausedAt=0,wave=0;
  step=.30*period;playing=!reduced.matches;labelSwitch();
  function status(c){
    displayed=c.time;
    if(held!==c.id){
      rows.get(held)?.classList.remove('selected');
      held=c.id;rows.get(held)?.classList.add('selected');
    }
    const title=rows.get(held)?.textContent;
    const message=c.stage+' · '+(title||'Green slot marks the destination');
    if(activity.textContent!==message)activity.textContent=message;
    if(phase.textContent!==c.stage)phase.textContent=c.stage;
    play.title=playing?'Pause conveyor':'Resume conveyor';
    play.setAttribute('aria-label',play.title);
    play.classList.toggle('paused',playing);
  }
  let screen;
  function present({image,mask,canvas:source,request}){
    // An earlier high-resolution frame can finish after a new camera move.
    if(request.id<=visibleID||request.id<pausedAt)return;
    visibleID=request.id;
    const {width,height}=request;
    if(width!==canvas.width||height!==canvas.height){
      canvas.width=width;canvas.height=height;
    }
    // Composite the native canvas directly. Avoid a WebGPU to 2D copy.
    if(source!==screen){
      screen?.remove();screen=source;
      if(screen){
        screen.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
        canvas.before(screen);
      }
      canvas.style.opacity=screen?'0':'';
    }
    if(!source)surface.putImageData(new ImageData(image,width,height),0,0);
    hitMap=mask;
    canvas.classList.remove('loading');
    drawAxes(request);status(request.cycle);
  }
  // Two bounded queues allow the physics clock to advance while a higher
  // resolution still is in flight. Only the newest pending sample is useful.
  let studio;
  try{
    studio=createRobotCell({...pandaCell,studio:true});
    canvas.dataset.engine='webgl2';

  }catch(error){console.warn('Studio unavailable',error)}
  const lanes=[];
  if(navigator.gpu)(async()=>{
      const adapter=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});
      if(!adapter)return;
      const device=await adapter.requestDevice();
      const previousStudio=studio;
      const active=studio||createRobotCell({...pandaCell,studio:'native'});
      function fallback(e){
        if(studio!==active)return;
        console.warn('WebGPU fallback',e);
        try{
          studio=createRobotCell({...pandaCell,studio:true});
          canvas.dataset.engine='webgl2';
        }catch{
          studio=null;canvas.dataset.engine='cpu';
          if(!lanes.length)lanes.push({busy:false});
        }
        redraw();
      }
      device.lost.then(fallback);
      device.addEventListener('uncapturederror',e=>fallback(e.error.message));
      await active.upgrade(device);
      if(studio===previousStudio){
        studio=active;pending=null;pausedAt=serial+1;
        for(const lane of lanes)lane.worker?.terminate();
        lanes.length=0;
        canvas.dataset.engine='webgpu';redraw();
      }
    })().catch(e=>console.warn('WebGPU unavailable',e.message));
  function complete(lane,data){
    lane.busy=false;
    present(data);
    if(pending){const request=pending;pending=null;submit(request)}
  }
  // Never queue a backlog of obsolete camera or animation frames.
  let busy=false,queued=null,slow=0,fastFrames=0,scale=1.5;
  function release(){
    busy=false;
    if(queued){const next=queued;queued=null;if(next.id>=pausedAt)submit(next)}
  }
  function submit(request){
    if(busy){queued=request;return}
    if(studio){
      try{
        const started=performance.now();
        const result=studio(request);
        present({...result,request});
        if(result.finished){
          busy=true;
          result.finished.then(()=>{
            // Hysteresis avoids repeatedly allocating different target sizes.
            if(request.autoScale){
              const ms=performance.now()-started;
              slow=ms>48?slow+1:0;fastFrames=ms<19?fastFrames+1:0;
              if(slow>=3||fastFrames>=45){
                scale=clamp(scale+(slow>=3?-.25:.25),1,1.5);
                slow=fastFrames=0;
              }
            }
            release();
          },release);
        }
        return;
      }
      catch(error){console.warn(error);studio=null;canvas.dataset.engine='cpu';lanes.push({busy:false})}
    }
    if(!lanes.length)startWorkers();
    const lane=lanes.find(l=>!l.busy);
    if(!lane){pending=request;return}
    lane.busy=true;
    if(lane.worker)lane.worker.postMessage({request});
    else{
      if(!local)local=createRobotCell(pandaCell);
      requestAnimationFrame(()=>complete(lane,{...local(request),request}));
    }
  }
  function startWorkers(){
  lanes.length=0;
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
  if(!studio&&!lanes.length)lanes.push({busy:false});
  }
  function draw(motion){
    const moving=drag?.moved;
    const width=studio?clamp(Math.round(space.clientWidth*(motion?(moving?1:scale):2)),motion?400:640,motion?(moving?880:1240):1600):motion?clamp(space.clientWidth,300,414):clamp(Math.round(space.clientWidth*1.95),690,1460);
const cycle=sample(step,wave);
    submit({...view,autoScale:motion&&!moving,id:++serial,width,height:Math.round(width*310/360),mode,step:0,motion,show:-1,cycle,stopAngle:reduced.matches?0:stopAngle});
  }
  function finish(){
    clearTimeout(refine);
    if(!playing)refine=setTimeout(()=>{if(!playing&&!drag)draw(false)},115);
  }
  function redraw(){draw(true);finish()}
  function seek(n,resume=false){
    playing=resume;step=(n+total)%total;pending=null;pausedAt=serial+1;
    clock=performance.now();redraw();wake();
  }
  function setPlay(active){seek(displayed,active)}
  function toggleShow(){pushSwitch();show=show<0?0:-1;labelSwitch();wake()}
  party.onclick=toggleShow;
  let frameId=0;
  function wake(){
    if(!frameId&&visible&&!document.hidden&&(playing||stopSpeed||stopAngle))
      frameId=requestAnimationFrame(tick);
  }
  function tick(now){
    frameId=0;
    if(!visible||document.hidden)return;
    const dt=Math.min(250,now-clock);
    if(dt>=1000/36){
      clock=now;advanceSwitch(dt/1000);
      if(playing){
        step=(step+dt/50*Number(speed.value))%total;
        wave=clamp(wave+(show<0?-1:1)*dt/1200,0,1);
      }
      draw(true);
    }
    wake();
  }
  document.addEventListener('visibilitychange',()=>{clock=performance.now();wake()});
  if('IntersectionObserver' in window)new IntersectionObserver(([e])=>{
    visible=e.isIntersecting;clock=performance.now();wake()
  }).observe(space);
  else{visible=true;wake()}
  play.onclick=()=>setPlay(!playing);
  rewind.onclick=()=>seek(0);
  function jog(delta){seek(displayed+delta)}
  previous.onclick=()=>jog(-1);
  next.onclick=()=>jog(1);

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
    view={yaw,pitch:clamp(pitch,.085,Math.PI/2),dist:clamp(dist,.87,2.55)};
    camera.value='custom';redraw();
  }

  canvas.onpointerdown=e=>{
    if(e.button!==0||drag)return;
    canvas.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,...view,id:e.pointerId,picked:playing||show>=0||stopSpeed?pickProject(e):null,moved:false};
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
    const {moved,picked:pressed,x,y}=drag;drag=null;
    if(moved||Math.hypot(e.clientX-x,e.clientY-y)>=5){finish();return}
    // The pendant may have moved away from the pointer since press-down.
    const picked=pressed??pickProject(e);
    if(picked===-2){toggleShow();return}
    if(picked>=0){
      const link=rows.get(picked).firstElementChild;
      if(e.ctrlKey||e.metaKey)window.open(link.href,'_blank','noopener');
      else link.click();
    }
  };
  canvas.onlostpointercapture=canvas.onpointercancel=e=>{
    if(drag&&drag.id===e.pointerId){drag=null;finish()}
  };
  canvas.onkeydown=e=>{
    if(e.key.toLowerCase()==='d'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();if(!e.repeat)toggleShow();return}

    if(e.key===','||e.key==='.'){e.preventDefault();jog(e.key==='.'?1:-1);return}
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
  status(sample(step));
  draw(true);
  finish();
  if('ResizeObserver' in window)new ResizeObserver(finish).observe(space);
})();


