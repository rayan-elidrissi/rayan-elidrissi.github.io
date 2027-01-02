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
    const defs=`<defs>
      <marker id="tip" viewBox="0 0 10 8" refX="10" refY="4" markerWidth="10" markerHeight="8" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
        <path d="M0 0L10 4L0 8Z" fill="white" stroke="none"/>
      </marker>
      <g id="servo">
        <circle r="56" fill="#161616"/>
        ${[52,45,42,30,26,18].map(r=>`<circle r="${r}"/>`).join('')}
        ${Array.from({length:12},(_,i)=>`<g transform="rotate(${i*30}) translate(0 36)"><circle r="2.8"/><path d="M-1.5 0H1.5"/></g>`).join('')}
        <path class="axis" d="M-65 0H65M0 -65V65"/>
      </g>
      <g id="jaw"><path d="M-43 65H-19V85L-26 90V114H-36V91L-43 84Z" fill="#161616"/>
        <path d="M-39 68V82L-32 90V110H-27M-26 95H-21V114H-26"/>
        <circle cx="-31" cy="77" r="4"/></g>
    </defs>`;
    const housing=(x,y,w,h,rx=3)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="#171717"/>`;
    function link(l){
      const end=l-34;
      return `<path d="M15 -39 Q44 -68 88 -49 T${end} -36 M15 -45 Q44 -74 88 -55 T${end} -42"/>
        ${housing(0,-25,l,50,10)}
        ${housing(0,-34,l*.58,68,10)}
        ${housing(l*.58-14,-35,14,70)}
        ${housing(end-14,-29,22,58)}
        <path d="M42 -28H${l*.58-14}M42 28H${l*.58-14}M${l*.58} -20H${end-14}M${l*.58} 20H${end-14}"/>
        <path class="axis" d="M0 0H${l}"/>
        ${l>200?housing(64,-9,36,18,6)+'<path d="M70 0H94"/><circle cx="108" cy="20" r="2"/><circle cx="108" cy="-20" r="2"/>':''}`;
    }
    const tag=(n,x,y)=>`<g transform="translate(${x} ${y})"><circle r="20" fill="#343434" stroke="none"/><text y="1">${n}</text></g>`;
    function dimension(l,rotation){
      const flip=rotation>90?180:0;
      return `<path class="witness" d="M0 -62V-112M${l} -48V-112"/>
        <path d="M0 -100H${l}" marker-start="url(#tip)" marker-end="url(#tip)"/>
        <text transform="translate(${l/2} -127) rotate(${flip})">${l/10} cm</text>`;
    }
    const metric=(name,id)=>'<div><dt>'+name+'</dt><dd id="'+id+'"></dd></div>';
    geometry.innerHTML=`<header>Arm geometry<button type="button" class="reset-arm">Reset</button></header>
      <p id="drag-tip">Drag the wrist above the gripper to change the length and angle of the forearm.</p>
      <div class="rig"><svg class="robot" viewBox="-15 -94 955 1060" aria-label="Dimensioned side view of an adjustable robotic arm">
        ${defs}
        <g fill="none" stroke="#dedede" stroke-width="1.5" stroke-linejoin="round">
        ${[150,300,450].map(r=>`<path d="M${330+r/Math.SQRT2} ${365-r/Math.SQRT2} A${r} ${r} 0 0 1 ${330+r*Math.cos(105*Math.PI/180)} ${365+r*Math.sin(105*Math.PI/180)}" class="axis"/>`).join('')}
        <path d="M25 731H850M118 510V731M330 120V790" class="axis"/>
        <g transform="translate(117.868 577.132)">
          ${housing(-96,120,192,26)}${housing(-85,111,170,13)}
          ${housing(-65,66,130,45,8)}${housing(-69,55,138,16)}
          ${housing(-54,-7,108,65)}
          <path d="M-94 139H94M-62 64H62M-54 75H54M-54 105H54"/>
          ${[-76,76].map(x=>`<circle cx="${x}" cy="132" r="3"/>`).join('')}
          <g transform="rotate(-45)">${link(300)}${dimension(300,-45)}</g><use href="#servo"/>
        </g>
        <path class="reach-line" stroke="#aaa" stroke-dasharray="7 8"/>
        <g class="forearm"></g><use href="#servo" transform="translate(330 365) scale(.91)"/>
        <path d="M300 320L258 268H228"/>${tag(2,208,268)}
        <g class="grasp" tabindex="0" role="button" aria-label="Wrist. Left and right change length. Up and down change angle. Home resets." aria-describedby="drag-tip">
          ${housing(-24,0,48,62)}${housing(-44,40,88,30,6)}
          ${housing(-38,54,76,6)}<use href="#jaw"/><use href="#jaw" transform="scale(-1 1)"/>
          <use href="#servo" transform="scale(.67)"/>
          <circle r="50" stroke-dasharray="5 6"/>
          <path d="M44 23L68 42H88"/>${tag(3,108,42)}
          <circle r="74" fill="transparent" stroke="none"/>
        </g></g>
      </svg>

      <dl aria-live="polite">${metric('Forearm length','arm-length')}${metric('Elbow flexion','arm-angle')}${metric('Wrist offset','arm-offset')}${metric('Original reach','arm-before')}${metric('New reach','arm-after')}</dl></div>
      <figcaption>Both links start at 30 cm. The dashed line measures shoulder-to-wrist reach. Offset compares wrist positions at the same angle. The illustrated gripper stays vertical.</figcaption>`;
    const q=s=>geometry.querySelector(s), wrist=q('.grasp'), scene=q('.robot');
    let length=330,angle=65,drag=null;
    function paint(l,a){
      length=Math.min(450,Math.max(150,Math.round(l)));
      angle=Math.min(150,Math.max(0,Math.round(a)));
      const theta=(angle-45)*Math.PI/180,x=330+length*Math.cos(theta),y=365+length*Math.sin(theta);
      q('.forearm').setAttribute('transform','translate(330 365) rotate('+(angle-45)+')');
      q('.forearm').innerHTML=link(length)+dimension(length,angle-45)+
        '<g transform="translate('+length/2+' 0) rotate('+(45-angle)+')">'+tag(1,0,0)+'</g>';
      wrist.setAttribute('transform','translate('+x+' '+y+')');
      q('.reach-line').setAttribute('d','M117.868 577.132L'+x+' '+y);
      const reach=r=>fmt(Math.sqrt(90000+r*r+600*r*Math.cos(angle*Math.PI/180))/10)+' cm';
      for(const [name,v] of Object.entries({length:length/10+' cm',angle:angle+'°',offset:Math.abs(length-300)+' mm',before:reach(300),after:reach(length)}))q('#arm-'+name).textContent=v;
    }
    const point=e=>new DOMPoint(e.clientX,e.clientY).matrixTransform(scene.getScreenCTM().inverse());
    wrist.onpointerdown=e=>{
      if(drag||e.button!==0)return;
      const p=point(e),m=wrist.transform.baseVal[0].matrix;
      drag={id:e.pointerId,x:p.x-m.e,y:p.y-m.f};
      wrist.setPointerCapture(e.pointerId);
    };
    wrist.onpointermove=e=>{
      if(drag?.id!==e.pointerId)return;
      const p=point(e),x=p.x-drag.x-330,y=p.y-drag.y-365;
      let a=Math.atan2(y,x)*180/Math.PI+45;
      if(a < -105)a+=360;
      paint(Math.hypot(x,y),a);
    };
    wrist.onlostpointercapture=()=>{drag=null};
    const reset=()=>paint(330,65);
    q('.reset-arm').onclick=reset;
    wrist.onkeydown=e=>{
      const keys={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
      if(['Home','Enter',' '].includes(e.key)){e.preventDefault();reset()}
      if(!keys[e.key])return;
      e.preventDefault();
      const [dl,da]=keys[e.key],step=e.shiftKey?10:1;
      paint(length+dl*step,angle+da*step);
    };
    reset();
  }

  arm();
  if(window.LAB?.arm_swap){chart(results,false);chart(document.querySelector('[data-results="arm_swap-bend"]'),true)}
})();
