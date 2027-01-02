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
    const grad=(name,colors,dir='x2="0" y2="1"')=>
      '<linearGradient id="'+name+'" '+dir+'>'+colors.map((c,i)=>'<stop offset="'+i/(colors.length-1)+'" stop-color="'+c+'"/>').join('')+'</linearGradient>';
    const defs=`<defs>
      ${grad('shell',['#717d8c','#ecf1f4','#fff','#d8dfe6','#b8c3ce','#74808e','#384452'])}
      ${grad('steel',['#36404b','#a5b4c3','#fff','#677482','#26303d','#0e141a','#434e5c'])}
      ${grad('graphite',['#171d26','#4e5965','#252e39','#10151e','#06090f','#333c48'])}
      ${grad('rim',['#f1f6ff','#828e9a','#343e4b','#111822'],'x2=".55" y2="1"')}
      ${grad('upright',['#455263','#d4dbe2','#f9fbff','#929eab','#404b59'],'x2="1" y2="0"')}
      <pattern id="peg" width="26" height="26" patternUnits="userSpaceOnUse"><circle cx="1.5" cy="1.5" r="1.3" fill="#374351"/></pattern>
      <g id="servo">
        <circle r="57" fill="url(#rim)" stroke="#0a1017" stroke-width="3"/>
        <circle r="52" fill="url(#shell)"/><circle r="44" fill="#111720"/>
        <circle r="40" fill="url(#rim)"/><circle r="37" fill="url(#graphite)"/>
        ${Array.from({length:8},(_,i)=>`<g transform="rotate(${i*45}) translate(0 30)"><circle r="3.7" fill="#090e14" stroke="#748090"/><path d="M-1.8 0H1.8" stroke="#7a8594"/></g>`).join('')}
        <circle r="21" fill="url(#steel)"/><circle r="18" fill="#1a222c"/>
        <circle r="12" fill="none" stroke="#89baff" stroke-width="3" stroke-dasharray="52 24"/>
      </g>
      <g id="jaw"><path d="M-43 65H-19V85L-26 90V114H-36V91L-43 84Z" fill="url(#upright)" stroke="#111722" stroke-width="2"/><rect x="-27" y="94" width="6" height="22" rx="2" fill="#758494"/><circle cx="-31" cy="77" r="4" fill="#1a2129"/></g>
    </defs>`;
    const housing=(x,y,w,h,fill,rx=3)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="url(#${fill})"/>`;
    const link=(l)=>`
      <path d="M4 -30 Q15 -72 68 -49 T${l-8} -35" fill="none" stroke="#111a23" stroke-width="13"/>
      <path d="M4 -33 Q15 -75 68 -52 T${l-8} -38" fill="none" stroke="#596472" stroke-width="3"/>
      ${housing(0,-23,l,46,'steel',12)}
      ${housing(0,-34,l*.58,68,'shell',13)}
      ${housing(l*.58-12,-35,14,70,'graphite')}
      ${housing(l*.58+4,-26,l*.42-4,52,'shell',8)}
      ${housing(l-45,-30,22,60,'graphite')}
      ${l>210?housing(65,-10,45,16,'graphite',7)+'<rect x="72" y="-4" width="22" height="4" fill="#99c7ff"/>':''}`;
    const metric=(name,id)=>'<div><dt>'+name+'</dt><dd id="'+id+'"></dd></div>';
    geometry.innerHTML=`<header>Grab the wrist<button type="button" class="reset-arm">Reset</button></header>
      <p id="drag-tip">Drag the blue joint to change forearm length and elbow flexion.</p>
      <div class="rig"><svg class="robot" viewBox="0 -30 885 1006" aria-label="Interactive two-link robot arm">
        ${defs}<rect width="100%" height="100%" fill="url(#peg)"/>
        ${[150,300,450].map(r=>`<path d="M${330+r/Math.SQRT2} ${365-r/Math.SQRT2} A${r} ${r} 0 0 1 ${330+r*Math.cos(105*Math.PI/180)} ${365+r*Math.sin(105*Math.PI/180)}" fill="none" stroke="#445975" stroke-width="2" stroke-dasharray="6 9"/>`).join('')}
        <g transform="translate(117.868 577.132)">
          <ellipse cy="148" rx="108" ry="16" fill="#010409"/>
          ${housing(-96,120,192,26,'graphite')}${housing(-85,111,170,13,'steel')}
          ${housing(-65,66,130,49,'upright',8)}${housing(-69,55,138,16,'graphite')}
          ${housing(-54,-7,108,65,'upright')}
          <g transform="rotate(-45)">${link(300)}</g><use href="#servo"/>
        </g>
        <path class="reach-line" stroke="#a5caff" stroke-dasharray="7 8" stroke-width="2"/>
        <g class="forearm"></g><use href="#servo" transform="translate(330 365) scale(.91)"/>
        <g class="grasp" tabindex="0" role="button" aria-label="Wrist. Left and right change length. Up and down change angle. Home resets." aria-describedby="drag-tip">
          ${housing(-24,0,48,62,'upright')}${housing(-44,40,88,30,'graphite',6)}
          ${housing(-38,54,76,6,'steel')}<use href="#jaw"/><use href="#jaw" transform="scale(-1 1)"/>
          <circle r="58" fill="#8fbfff" fill-opacity=".12" stroke="#8fbfff" stroke-width="2"/>
          <use href="#servo" transform="scale(.67)"/>
          <circle r="22" fill="#a3cbff" stroke="#122434" stroke-width="4"/>
          <path d="M-10 0H10M0 -10V10" stroke="#193755" stroke-width="3"/>
          <circle r="73" fill="transparent"/>
        </g>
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
      q('.forearm').innerHTML=link(length);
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
