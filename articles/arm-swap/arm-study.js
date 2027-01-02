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
    const dim=(l)=>`<path d="M0 -20V-39M${l} -20V-39" stroke="#858585" stroke-width=".45"/>
      <path d="M0 -35H${l}" stroke="#ddd" stroke-width=".5" marker-start="url(#tip)" marker-end="url(#tip)"/>
      <text x="${l/2}" y="-46">${l.toFixed(1)} mm</text>`;
    const metric=(name,id)=>'<div><dt>'+name+'</dt><dd id="'+id+'"></dd></div>';
    geometry.innerHTML=`<header>SO-101 · Follower arm<button type="button" class="reset-arm">Reset</button></header>
      <p id="drag-tip">Drag the wrist to move the arm. Dimensions are measured between joint axes.</p>
      <div class="rig"><svg class="robot" viewBox="-116 -250 552 390" aria-label="SO-101 follower, side elevation">
        <defs><marker id="tip" viewBox="0 0 10 8" refX="10" refY="4" markerWidth="5" markerHeight="4" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
        <path d="M0 0L10 4L0 8Z" fill="#eee"/></marker></defs>
        <path d="M-110 119H420" stroke="#555" stroke-width=".5"/>
        <path class="reach-line" stroke="#898989" stroke-width=".55" stroke-dasharray="3 4"/>
        ${image(0,-103,-13,126,134)}
        <g class="upper">${image(1,-15,-133,56,147)}</g>
        <g class="forearm">${image(2,-15,-24,163,41)}</g>
        <g class="tool">${image(3,-14,-59,182,97)}</g>
        <g class="first-dim">${dim(A)}</g><g class="second-dim">${dim(B)}</g>
        <g class="grasp" tabindex="0" role="button" aria-label="Wrist. Use arrow keys to move. Home resets." aria-describedby="drag-tip">
          <circle r="14" fill="#8fbfff" fill-opacity=".15" stroke="#a4caff" stroke-width=".9"/>
          <circle r="5" fill="#a4caff"/><circle r="29" fill="transparent" stroke="none"/>
        </g>
      </svg>
      <dl aria-live="polite">${metric('Shoulder lift','arm-lift')}${metric('Elbow flex','arm-angle')}${metric('Shoulder to wrist','arm-reach')}${metric('Wrist flex','arm-flex')}${metric('Wrist height','arm-height')}</dl></div>
      <figcaption>SO-101 reference geometry from <a href="https://github.com/TheRobotStudio/SO-ARM100/tree/main/Simulation/SO101">TheRobotStudio</a>. The experiment uses a separate simulated arm with two 300 mm links. <a href="https://cad.onshape.com/documents/7715cc284bb430fe6dab4ffd/w/4fd0791b683777b02f8d975a/e/826c553ede3b7592eb9ca800">Open CAD</a> · <a href="assets/so101/LICENSE.txt">License</a></figcaption>`;
    const q=s=>geometry.querySelector(s), wrist=q('.grasp'), scene=q('.robot');
    let x,y,drag=null;
    function paint(X,Y){
      // Planar inverse kinematics on the elbow-up branch, with a reduced display workspace.
      X=clamp(X,100,243);Y=clamp(Y,-178,-59);
      const b=Math.acos(clamp((X*X+Y*Y-A*A-B*B)/(2*A*B),-1,1));
      const a=clamp(Math.atan2(Y,X)-Math.atan2(B*Math.sin(b),A+B*Math.cos(b)),-87*rad,-14*rad);
      const ex=A*Math.cos(a),ey=A*Math.sin(a), f=a+b;
      x=ex+B*Math.cos(f);y=ey+B*Math.sin(f);
      const lift=a-a0, elbow=b-b0+a0, flex=clamp(49*rad-lift-elbow,-95*rad,95*rad);
      const position=(el,X,Y,t)=>q(el).setAttribute('transform',`translate(${X} ${Y}) rotate(${t/rad})`);
      position('.upper',0,0,lift);
      position('.forearm',ex,ey,lift+elbow);
      position('.tool',x,y,lift+elbow+flex);
      position('.first-dim',0,0,a);
      position('.second-dim',ex,ey,f);
      position('.grasp',x,y,0);
      q('.reach-line').setAttribute('d','M0 0L'+x+' '+y);
      for(const [name,v] of Object.entries({lift:fmt(lift/rad)+'°',angle:fmt(elbow/rad)+'°',reach:fmt(Math.hypot(x,y))+' mm',flex:fmt(flex/rad)+'°',height:fmt(119-y)+' mm'}))q('#arm-'+name).textContent=v;
    }
    const point=e=>new DOMPoint(e.clientX,e.clientY).matrixTransform(scene.getScreenCTM().inverse());
    wrist.onpointerdown=e=>{
      if(drag||e.button!==0)return;
      const p=point(e);
      drag={id:e.pointerId,x:p.x-x,y:p.y-y};
      wrist.setPointerCapture(e.pointerId);
    };
    wrist.onpointermove=e=>{
      if(drag?.id!==e.pointerId)return;
      const p=point(e);paint(p.x-drag.x,p.y-drag.y);
    };
    wrist.onlostpointercapture=()=>{drag=null};
    const reset=()=>paint(184,-88);
    q('.reset-arm').onclick=reset;
    wrist.onkeydown=e=>{
      const keys={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
      if(['Home','Enter',' '].includes(e.key)){e.preventDefault();reset()}
      if(!keys[e.key])return;
      e.preventDefault();
      const [dx,dy]=keys[e.key],step=e.shiftKey?10:1;
      paint(x+dx*step,y+dy*step);
    };
    reset();
  }

  arm();
  if(window.LAB?.arm_swap){chart(results,false);chart(document.querySelector('[data-results="arm_swap-bend"]'),true)}
})();
