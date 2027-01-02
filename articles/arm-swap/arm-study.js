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
    const rad=Math.PI/180, A=Math.hypot(28,112.57);
    const a0=Math.atan2(-112.57,28);
    const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
    const image=(i,x,y,w,h)=>`<image href="assets/so101/${i}.png" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
    let actual=160;
    const old=135, phi=44*rad;
    let X=184,Y=-88;
    const tx=145*Math.cos(phi)+8*Math.sin(phi),ty=145*Math.sin(phi)-8*Math.cos(phi);
    geometry.innerHTML=`<header>Can the arm hit the target?</header>
      <p>Drag the <span class="resize-key">blue point</span> to change the forearm length. Move the <span class="target-key">green ring</span> to aim.</p>
      <div class="demo">
        <svg class="plan" viewBox="-110 -201 568 365" role="group" aria-label="The white dot is the gripper. The green ring is the target.">
          <path d="M-105 119H393" stroke="#444" stroke-width=".5"/>
          ${image(0,-103,-13,126,134)}
          <g class="upper">${image(1,-15,-133,56,147)}</g>
          <defs>
            <clipPath id="elbow-side"><rect x="-16" y="-25" width="76" height="44"/></clipPath>
            <clipPath id="wrist-side"><rect x="58" y="-25" width="130" height="44"/></clipPath>
          </defs>
          <g class="forearm">
            <g clip-path="url(#elbow-side)">${image(2,-15,-24,163,41)}</g>
            <g clip-path="url(#wrist-side)"><g class="distal">${image(2,-15,-24,163,41)}</g></g>
          </g>
          <g class="tool">${image(3,-14,-59,182,97)}</g>
          <g class="resize" tabindex="0" role="slider" aria-label="Forearm length in millimetres" aria-valuemin="110" aria-valuemax="170">
            <text y="-43"></text><path d="M0 -32V-15" stroke="#a4caff"/>
            <g class="direction"><path d="M-16 0H-30l6 -5m-6 5 6 5M16 0H30l-6 -5m6 5 -6 5" stroke="#a4caff" stroke-width="2" fill="none"/></g>
            <circle r="13" fill="#122338" stroke="#a4caff"/><circle r="6" fill="#a4caff"/>
            <circle r="43" fill="transparent"/>
          </g>
          <g class="goal" tabindex="0" role="group" aria-label="Move the target with the arrow keys. Home resets its position." transform="translate(${X+tx} ${Y+ty})">
            <path d="M0 13V62" stroke="#8fe0bf" stroke-width="1.3"/>
            <circle r="12" stroke="#8fe0bf" stroke-width="2.8" fill="#0a251b"/>
            <text y="87">Target</text><circle r="42" fill="transparent"/>
          </g>
          <circle class="tip" r="6" stroke="#111" stroke-width="1" fill="#fff"/>
        </svg>
        <div class="answer">
          <div aria-live="polite"><strong></strong><p></p></div>
          <button type="button"></button>
        </div>
      </div>
      <figcaption>Illustration based on the <a href="https://github.com/TheRobotStudio/SO-ARM100/tree/main/Simulation/SO101">SO-101</a> with a hypothetical adjustable forearm. The experiment above uses a different simulated arm. <a href="assets/so101/LICENSE.txt">License</a></figcaption>`;
    const q=s=>geometry.querySelector(s);
    const place=(el,x,y,t)=>q(el).setAttribute('transform',`translate(${x} ${y}) rotate(${t/rad})`);
    let axis,error;
    function draw(model){
      const bend=Math.acos(clamp((X*X+Y*Y-A*A-model*model)/(2*A*model),-1,1));
      const a=Math.atan2(Y,X)-Math.atan2(model*Math.sin(bend),A+model*Math.cos(bend));
      const f=a+bend,ex=A*Math.cos(a),ey=A*Math.sin(a);
      const x=ex+actual*Math.cos(f),y=ey+actual*Math.sin(f);
      place('.upper',0,0,a-a0);
      // Keep both mounts rigid. Slide the wrist-end drawing over the plain shaft.
      const longitudinal=Math.sqrt(actual*actual-5.2*5.2);
      place('.forearm',ex,ey,f+Math.atan2(5.2,longitudinal));
      place('.distal',longitudinal-134.9,0,0);
      place('.resize',x,y,0);
      place('.direction',0,0,f);
      axis=f;
      error=Math.hypot(x-X,y-Y);
      q('.resize text').textContent=actual+' mm';
      q('.resize').setAttribute('aria-valuenow',actual);
      place('.tool',x,y,phi);
      place('.tip',x+tx,y+ty,0);
    }
    let model=old,previous=old,frame;
    const goal=q('.goal'),plan=q('.plan');
    function move(x,y){
      X=clamp(x,112,218);
      Y=clamp(y,-119,-56);
      place('.goal',X+tx,Y+ty,0);
      draw(model);explain();
    }
    const point=e=>new DOMPoint(e.clientX,e.clientY).matrixTransform(plan.getScreenCTM().inverse());
    let drag;
    goal.onpointerdown=e=>{
      if(drag || e.button!==0)return;
      const p=point(e);
      drag={id:e.pointerId,x:p.x-X,y:p.y-Y};
      goal.setPointerCapture(e.pointerId);
    };
    goal.onpointermove=e=>{
      if(e.pointerId!==drag?.id)return;
      const p=point(e);
      move(p.x-drag.x,p.y-drag.y);
    };
    goal.onlostpointercapture=()=>{drag=null};
    goal.onkeydown=e=>{
      const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
      if(e.key==='Home'){e.preventDefault();move(184,-88)}
      if(!delta)return;
      e.preventDefault();
      const step=e.shiftKey?10:2;
      move(X+step*delta[0],Y+step*delta[1]);
    };
    const handle=q('.resize');
    function resize(value){
      cancelAnimationFrame(frame);
      actual=clamp(Math.round(value),110,170);
      draw(model);explain();
    }
    handle.onpointerdown=e=>{
      if(drag||e.button!==0)return;
      const p=point(e);
      drag={id:e.pointerId,x:p.x,y:p.y,start:actual,axis};
      handle.setPointerCapture(e.pointerId);
    };
    handle.onpointermove=e=>{
      if(e.pointerId!==drag?.id)return;
      const p=point(e);
      resize(drag.start+(p.x-drag.x)*Math.cos(drag.axis)+(p.y-drag.y)*Math.sin(drag.axis));
    };
    handle.onlostpointercapture=()=>{drag=null};
    handle.onkeydown=e=>{
      const step={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1}[e.key];
      if(step||['Home','End'].includes(e.key)){
        e.preventDefault();
        resize(step?actual+step*(e.shiftKey?10:1):e.key==='Home'?110:170);
      }
    };
    function explain(){
      const hit=error<.05, matched=model===actual;
      const outside=Math.hypot(X,Y)>A+actual+.05;
      q('.answer strong').textContent=hit?'On target':fmt(error)+' mm off target';
      q('.answer p').textContent=outside?'Out of reach. Move the green ring closer or extend the arm.':
        matched?'The robot uses the correct length. The white dot follows the target.':
        'The robot assumes '+fmt(model)+' mm. The forearm is '+actual+' mm long.';
      q('button').textContent=matched?(previous===actual?'Calibrated':'Use '+fmt(previous)+' mm again'):'Calibrate to '+actual+' mm';
      q('button').disabled=matched&&previous===actual;
      geometry.classList.toggle('corrected',hit);
    }
    q('button').onclick=()=>{
      cancelAnimationFrame(frame);
      const from=model,to=model===actual?previous:actual,start=performance.now();
      previous=from;
      q('button').disabled=true;
      const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
      function tick(now){
        const t=reduced?1:clamp((now-start)/650,0,1);
        model=t===1?to:from+(to-from)*t*t*(3-2*t);
        draw(model);
        if(t<1)frame=requestAnimationFrame(tick);
        else explain();
      }
      tick(start);
    };
    draw(model);explain();
  }
  arm();
  if(window.LAB?.arm_swap){chart(results,false);chart(document.querySelector('[data-results="arm_swap-bend"]'),true)}
})();
