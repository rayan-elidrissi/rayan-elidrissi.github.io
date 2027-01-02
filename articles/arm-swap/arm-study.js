(() => {
  const results = document.querySelector('[data-results="arm_swap"]');
  const geometry = document.querySelector('[data-key="arm_swap"]');
  const colors = ['#94beff','#fff','#a7aeb9'];
  const fmt = n => Number(n.toFixed(1));
  const tabs = names => '<div class="modes">'+names.map(n=>'<button type="button">'+n+'</button>').join('')+'</div>';
  const swatch = (i,name) => '<span style="--tone:'+colors[i]+'">'+name+'</span>';
  const svg = (w,h,name,content) => '<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+name+'">'+content+'</svg>';
  const line = (x,y,X,Y,c,width=1,dash='') => `<line x1="${x}" y1="${y}" x2="${X}" y2="${Y}" stroke="${c}" stroke-width="${width}" stroke-dasharray="${dash}"/>`;
  const dot = (x,y,r,c) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
  const text = (x,y,s,anchor='middle') => `<text x="${x}" y="${y}" text-anchor="${anchor}">${s}</text>`;
  function bind(root,select){
    const buttons=[...root.querySelectorAll('.modes button')];
    buttons.forEach((b,i)=>b.onclick=()=>{
      buttons.forEach(el=>el.setAttribute('aria-pressed',el===b));
      select(i);
    });
    buttons[0].click();
  }
  const grid=(x,y,X,Y)=>line(x,y,X,Y,'#38414d',1,'1 5');
  const header=(title,names)=>'<header><div>'+title+'</div>'+tabs(names)+'</header>';
  function chart(root,bend){
    const data=window.LAB[root.dataset.results];
    const names=bend?['12 mm grip','6 mm grip']:['Calibration','27 cm arm','33 cm arm'];
    root.querySelector('.plate').outerHTML=header(bend?'Elbow bend and grasp success':'Policy transfer',names)+
      '<div class="key"></div><div class="canvas"></div><div class="adjust"><span></span><div class="stepper"><button type="button" aria-label="Previous sample">‹</button><output></output><button type="button" aria-label="Next sample">›</button></div></div><div class="stats" aria-live="polite"></div>';
    const canvas=root.querySelector('.canvas'), [prev,next]=root.querySelectorAll('.stepper button');
    let t,k,at,labels;
    function draw(){
      const xs=t.xs,w=canvas.clientWidth,h=Math.max(236,Math.min(420,w*.42)),left=51,right=w-16,bottom=h-36;
      if(!w)return;
      at=i=>left+(right-left)*xs[i]/xs.at(-1);
      const y=v=>bottom-(bottom-20)*Math.max(0,Math.min(100,v))/100;
      let g=[0,25,50,75,100].map(v=>grid(left,y(v),right,y(v))+text(left-10,y(v)+5,v+'%','end')).join('');
      let last=-100;
      xs.forEach((v,i)=>{
        const x=at(i);
        g+=grid(x,20,x,bottom);
        if(i!==k&&(x-last<32||Math.abs(x-at(k))<32))return;
        last=x;
        g+=text(x,h-10,v);
      });
      g+=line(left,bottom,right,bottom,'#535965')+line(at(k),20,at(k),bottom,'#819abb',1,'4 5');
      let rows='';
      t.series.forEach((r,j)=>{
        const c=colors[j],p=r.v.map((v,i)=>v==null?null:[at(i),y(v)]);
        if(t.series.length===1){
          const id='hatch-'+root.dataset.results;
          g+='<defs><pattern id="'+id+'" width="6" height="6" patternUnits="userSpaceOnUse">'+line(0,0,0,6,'#31435b',1.5)+'</pattern></defs><polygon points="'+left+','+bottom+' '+p.join(' ')+' '+right+','+bottom+'" fill="url(#'+id+')"/>';
          g+=line(left,y(r.v[k]),at(k),y(r.v[k]),c,1,'3 4');
        }
        p.forEach((a,i)=>{
          if(!a)return;
          const [x,Y]=a,e=r.e?.[i];
          if(p[i-1])g+=line(...p[i-1],x,Y,c,2.4,['','6 4','2 5'][j]);
          if(e){
            const top=y(r.v[i]+e),low=y(r.v[i]-e);
            g+=line(x,top,x,low,c)+line(x-4,top,x+4,top,c)+line(x-4,low,x+4,low,c);
          }
          if(i===k)g+='<circle cx="'+x+'" cy="'+Y+'" r="10" fill="none" stroke="'+c+'"/>';
          g+=dot(x,Y,i===k?7:4.5,'black')+dot(x,Y,i===k?5:3,c);
        });
        const value=r.v[k],err=r.e?.[k];
        rows+='<div>'+swatch(j,labels[j])+'<b>'+(value==null?'Not tested':fmt(value)+'%')+'</b><span>'+(err==null?'': '± '+fmt(err)+' pp')+'</span></div>';
      });
      canvas.innerHTML=svg(w,h,t.name+' · success rate',g);
      root.querySelector('.stats').innerHTML=rows;
      const val=xs[k]+(bend||t===data[0]?' mm':' demos');
      root.querySelector('output').value=val;
      prev.disabled=k===0; next.disabled=k===xs.length-1;
    }
    function choose(i){
      k=Math.min(t.xs.length-1,Math.max(0,i));
      draw();
    }
    const nearest=(v,x)=>t.xs.reduce((best,_,i)=>Math.abs(x(i)-v)<Math.abs(x(best)-v)?i:best,0);
    prev.onclick=()=>choose(k-1);
    next.onclick=()=>choose(k+1);
    canvas.tabIndex=0;
    canvas.onkeydown=e=>{
      if(e.key==='Home'||e.key==='End'){e.preventDefault();choose(e.key==='Home'?0:t.xs.length-1);return}
      const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:1,ArrowDown:-1}[e.key];
      if(step){e.preventDefault();choose(k+step)}
    };

    canvas.onclick=e=>choose(nearest(e.clientX-canvas.getBoundingClientRect().left,at));
    canvas.onpointermove=e=>{
      if(e.pointerType!=='mouse')return;
      const i=nearest(e.clientX-canvas.getBoundingClientRect().left,at);
      if(i!==k)choose(i);
    };
    bind(root,i=>{
      t=data[i];
      labels=bend?['Exact length','10 touches','Length + bend']:i?['Pretrained','From scratch','Old model']:['Pretrained policy'];
      root.querySelector('.key').innerHTML='<b>Success rate ↑</b>'+labels.map((s,j)=>swatch(j,s)).join('');
      const label=bend?'Tool deflection':i?'New demonstrations':'Calibration error';
      root.querySelector('.adjust span').textContent=label;
      canvas.setAttribute('aria-label',label+'. Use arrow keys to select a measurement.');
      choose(t.start);
    });
    new ResizeObserver(draw).observe(canvas);
  }

  function arm(){
    // SO-101 follower, new calibration. All coordinates below are millimetres.
    const rad=Math.PI/180, A=Math.hypot(28,112.57), B=Math.hypot(134.9,5.2);
    const a0=Math.atan2(-112.57,28), b0=Math.atan2(-5.2,134.9);
    const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
    const image=(i,x,y,w,h)=>`<image href="assets/so101/${i}.png" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
    const metric=(name,id)=>'<div><dt>'+name+'</dt><dd id="'+id+'"></dd></div>';
    geometry.innerHTML=`<header>Why does the gripper miss?<button type="button" class="reset-arm">Reset</button></header>
      <p id="drag-tip"></p>
      <div class="rig"><svg class="robot" viewBox="-116 -260 590 426" aria-label="SO-101 follower, side elevation">
        <defs><marker id="tip" viewBox="0 0 10 8" refX="10" refY="4" markerWidth="5" markerHeight="4" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
        <path d="M0 0L10 4L0 8Z" fill="#eee"/></marker></defs>
        <path d="M-110 119H420" stroke="#555" stroke-width=".5"/>
        ${image(0,-103,-13,126,134)}
        <g class="upper">${image(1,-15,-133,56,147)}</g>
        <g class="forearm"><g class="modified">${image(2,-15,-24,163,41)}</g></g>
        <g class="tool">${image(3,-14,-59,182,97)}</g>

        <path class="miss" stroke="white" stroke-width="1.8" stroke-dasharray="3 2"/>
        <circle class="tip-dot" r="4" fill="white"/>
        <g class="grasp length-dot blue" tabindex="0" role="slider" aria-label="Forearm length in millimetres" aria-valuemin="100" aria-valuemax="170">
          <circle r="14" fill="currentColor" fill-opacity=".18" stroke="currentColor"/><circle r="6" fill="currentColor"/>
          <path d="M-19 0h-9l5 -4m-5 4 5 4M19 0h9l-5 -4m5 4 -5 4" stroke="currentColor" stroke-width="1.6" fill="none"/>
          <circle r="34" fill="transparent"/>
        </g>
        <g class="grasp target-dot green" tabindex="0" role="group" aria-label="Gripper target. Use arrow keys to move.">
          <circle r="12" fill="currentColor" fill-opacity=".12" stroke="currentColor" stroke-width="2"/>
          <path d="M-19 0h11M8 0h11M0 -19v11M0 8v11" stroke="currentColor" stroke-width="2"/>
          <circle r="3" fill="currentColor"/><circle r="34" fill="transparent"/>
        </g>
        <g class="annotations" aria-hidden="true">
          <g class="size-label blue"><path d="M0 -17V-46"/><text y="-59"></text></g>
          <g class="goal-label green"><path/><text/></g>
          <g class="actual-label"><path/><text/></g>
        </g>
      </svg>
      <div class="comparison"><dl aria-live="polite">${metric('Actual length','arm-length')}${metric('Controller length','arm-model')}${metric('Distance to target','arm-error')}</dl>
      <button type="button" class="calibrate">Recalibrate</button><p class="explanation"></p></div></div>
      <figcaption>Drag the blue point to resize the forearm or the green cross to move the target. <br>Adapted from the <a href="https://github.com/TheRobotStudio/SO-ARM100/tree/main/Simulation/SO101">SO-101</a>. The adjustable link is hypothetical. The simulations above use a different arm. <a href="https://cad.onshape.com/documents/7715cc284bb430fe6dab4ffd/w/4fd0791b683777b02f8d975a/e/826c553ede3b7592eb9ca800">CAD</a> · <a href="assets/so101/LICENSE.txt">License</a></figcaption>`;
    const q=s=>geometry.querySelector(s),scene=q('.robot');
    // Fixed tool orientation and a reference point between the jaws.
    const phi=44*rad, tx=145*Math.cos(phi)+8*Math.sin(phi), ty=145*Math.sin(phi)-8*Math.cos(phi);
    let length,model,previous,X,Y,drag=null,pose;
    const position=(el,x,y,t=0)=>q(el).setAttribute('transform',`translate(${x} ${y}) rotate(${t/rad})`);
    function solve(l){
      const b=Math.acos(clamp((X*X+Y*Y-A*A-l*l)/(2*A*l),-1,1));
      const a=Math.atan2(Y,X)-Math.atan2(l*Math.sin(b),A+l*Math.cos(b));
      const f=a+b;
      return {a,f,ex:A*Math.cos(a),ey:A*Math.sin(a),dx:Math.cos(f),dy:Math.sin(f)};
    }
    function paint(){
      pose=solve(model);
      const {a,f,ex,ey,dx,dy}=pose;
      const x=ex+length*dx,y=ey+length*dy;
      position('.upper',0,0,a-a0);
      position('.forearm',ex,ey,f);
      q('.modified').setAttribute('transform',`scale(${length/B} 1) rotate(${-b0/rad})`);
      position('.tool',x,y,phi);
      position('.length-dot',x,y);
      position('.target-dot',X+tx,Y+ty);
      position('.tip-dot',x+tx,y+ty);
      const ref=solve(previous);
      const before=Math.hypot(ref.ex+length*ref.dx-X,ref.ey+length*ref.dy-Y);
      const label=(sel,px,py,dx,dy,name)=>{
        position(sel,px,py);
        q(sel+' path').setAttribute('d',`M0 0l${dx} ${dy}`);
        const t=q(sel+' text');
        t.setAttribute('x',dx);t.setAttribute('y',dy+Math.sign(dy)*14);t.textContent=name;
      };
      position('.size-label',x,y);
      q('.size-label text').textContent='Resize';
      const hit=Math.hypot(x-X,y-Y)<.05;
      const side=x>=X?1:-1;
      label('.goal-label',X+tx,Y+ty,-side*53,54,hit?'On target':'Target');
      label('.actual-label',x+tx,y+ty,Math.min(side*42,415-x-tx),-54,'Gripper');
      q('.actual-label').style.display=hit?'none':'';
      q('.miss').setAttribute('d',`M${x+tx} ${y+ty} L${X+tx} ${Y+ty}`);
      const error=Math.hypot(x-X,y-Y);
      const calibrated=Math.abs(length-model)<.001;
      q('#arm-length').textContent=length.toFixed(1)+' mm';
      q('#arm-model').textContent=model.toFixed(1)+' mm';
      q('#arm-error').textContent=error.toFixed(1)+' mm';
      q('#arm-error').style.color=error<.05?'#8fe0bf':'#fff';
      const original=calibrated && Math.abs(model-previous)<.001;
      q('#drag-tip').textContent=calibrated?
        'The controller now uses the actual forearm length.':
        'The forearm is '+fmt(Math.abs(length-model))+' mm '+(length>model?'longer':'shorter')+' than the controller assumes.';
      q('.calibrate').textContent=original?'Calibrated':calibrated?'Undo calibration':'Recalibrate to '+fmt(length)+' mm';
      q('.calibrate').disabled=original;
      q('.explanation').textContent=original?'Drag the blue point to try a longer arm.':calibrated?
        'Miss before calibration: '+fmt(before)+' mm. '+(hit?'The gripper now hits the target.':'The target is out of reach. Move it closer.'):
        'Recalibration updates the length the controller uses to aim.';
      q('.length-dot').setAttribute('aria-valuenow',length.toFixed(1));
    }
    function target(x,y){
      const r=clamp(Math.hypot(x,y),150,248), t=clamp(Math.atan2(y,x),-42*rad,-21*rad);
      X=r*Math.cos(t);Y=r*Math.sin(t);
    }
    const resize=v=>{length=Math.abs(v-B)<.5?B:clamp(Math.round(v),100,170)};
    const point=e=>new DOMPoint(e.clientX,e.clientY).matrixTransform(scene.getScreenCTM().inverse());
    const reset=()=>{previous=B;model=B;length=160;target(184,-88);paint()};
    q('.reset-arm').onclick=reset;
    q('.calibrate').onclick=()=>{if(model===length)model=previous;else{previous=model;model=length}paint()};
    for(const el of geometry.querySelectorAll('.grasp')){
      const sizing=el.matches('.length-dot');
      el.onpointerdown=e=>{
        if(drag||e.button!==0)return;
        const p=point(e);
        drag={id:e.pointerId,x:p.x,y:p.y,X,Y,length};
        el.setPointerCapture(e.pointerId);
      };
      el.onpointermove=e=>{
        if(drag?.id!==e.pointerId)return;
        const p=point(e),u=p.x-drag.x,v=p.y-drag.y;
        if(sizing)resize(drag.length+u*pose.dx+v*pose.dy);
        else target(drag.X+u,drag.Y+v);
        paint();
      };
      el.onlostpointercapture=()=>{drag=null};
      el.onkeydown=e=>{
        const keys={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
        if(e.key==='Home'){e.preventDefault();reset()}
        if(!keys[e.key])return;
        e.preventDefault();
        const [dx,dy]=keys[e.key],step=e.shiftKey?10:1;
        if(sizing)resize(length+(dx-dy)*step);
        else target(X+dx*step,Y+dy*step);
        paint();
      };
    }
    reset();
  }

  arm();
  if(window.LAB?.arm_swap){chart(results,false);chart(document.querySelector('[data-results="arm_swap-bend"]'),true)}
})();
