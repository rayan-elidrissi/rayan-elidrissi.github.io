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

  function field(name,unit,min,max,value,step){
    return `<div class="adjust"><span>${name}</span><div class="stepper">
      <button type="button" aria-label="Decrease ${name}">−</button>
      <label><input type="number" inputmode="decimal" aria-label="${name} (${unit})" min="${min}" max="${max}" step="${step}" value="${value}">${unit}</label>
      <button type="button" aria-label="Increase ${name}">+</button></div></div>`;
  }
  function arm(){
    geometry.innerHTML=header('Wrist displacement',['Reach','Wrist path'])+
      '<div class="summary"></div><div class="canvas"></div><div class="ranges">'+
      field('Forearm length','cm',15,45,33,0.1)+field('Elbow flexion','°',0,150,65,1)+'</div>'+
      '<figcaption>The upper arm stays at 30 cm. Reach is the straight-line distance from shoulder to wrist. Wrist offset is the distance between the two wrist positions at the same angle. At 0° the arm is straight.</figcaption>';
    const [length,angle]=geometry.querySelectorAll('input'),canvas=geometry.querySelector('.canvas');
    canvas.before(geometry.querySelector('.ranges'));
    let path;
    function paint(){
      const L=Math.round(+length.dataset.current*10), a=+angle.dataset.current, rad=Math.PI/180;
      const w=canvas.clientWidth, scale=(Math.min(w,560)-42)/680, h=(path?800:Math.max(230,Math.max(300,L)*Math.sin((a-45)*rad))+Math.max(110,-Math.max(300,L)*Math.sin((a-45)*rad)))*scale+56;
      const cx=w/2-115*scale,cy=20+(path?350:Math.max(110,-Math.max(300,L)*Math.sin((a-45)*rad)))*scale;
      const pt=(r,deg)=>[cx+scale*r*Math.cos((deg-45)*rad),cy+scale*r*Math.sin((deg-45)*rad)];
      const base=pt(-300,0),A=pt(300,a),B=pt(L,a);
      const reach=r=>fmt(Math.hypot(300+r*Math.cos(a*rad),r*Math.sin(a*rad))/10);
      let g='';
      for(let x=cx%64;x<w;x+=64)g+=grid(x,0,x,h);
      for(let y=cy%64;y<h;y+=64)g+=grid(0,y,w,y);
      g+=line(...base,cx,cy,'#bac4d1',4);
      g+=line(cx,cy,...pt(145,0),'#9999aa',1,'3 4');
      if(a>0)g+='<path d="M'+pt(100,0)+' A'+100*scale+' '+100*scale+' 0 0 1 '+pt(100,a)+'" stroke="#9999aa" fill="none"/>';
      if(path){
        for(const [i,r] of [300,L].entries())g+=`<path d="M${pt(r,0)} A${r*scale} ${r*scale} 0 0 1 ${pt(r,150)}" stroke="${colors[i]}" fill="none" stroke-width="2"/>`;
      }else{
        [A,B].forEach((p,i)=>g+=line(...base,...p,colors[i],1.4,'5 4'));
      }
      g+=line(cx,cy,...A,colors[0],7)+line(cx,cy,...B,colors[1],3,'6 4');
      for(const p of [base,[cx,cy]])g+=dot(...p,7,'#ededfa')+dot(...p,3,'#292935');
      g+=dot(...A,7,colors[0])+dot(...A,5,'#141416')+dot(...B,4,colors[1]);
      g+=text(base[0]-10,base[1]+24,'Shoulder','start')+text(cx-12,cy-12,'Elbow','end');
      canvas.innerHTML=svg(w,h,path?'Wrist paths over 150 degrees of flexion':'Dashed lines show shoulder-to-wrist reach',g);
      geometry.querySelector('.summary').innerHTML=[['Original reach',reach(300)+' cm'],['New reach',reach(L)+' cm'],['Wrist offset',Math.abs(L-300)+' mm']].map(([n,v],i)=>'<div>'+(i===2?'<span>'+n+'</span>':swatch(i,n))+'<b>'+v+'</b></div>').join('');
    }
    for(const el of [length,angle]){
      const [minus,plus]=el.closest('.stepper').querySelectorAll('button');
      function update(value){
        const v=Math.max(+el.min,Math.min(+el.max,fmt(Math.round(value/el.step)*el.step)));
        el.dataset.current=v;
        minus.disabled=v===+el.min; plus.disabled=v===+el.max;
      }
      function commit(value){
        update(value);
        el.value=el.dataset.current;
        paint();
      }
      update(+el.value);
      el.oninput=()=>{if(el.value && el.validity.valid){update(+el.value);paint()}};
      el.onblur=()=>commit(el.value===''?+el.dataset.current:+el.value);
      el.onkeydown=e=>{if(e.key==='Enter')el.blur()};
      minus.onclick=()=>commit(+el.dataset.current-Number(el.step));
      plus.onclick=()=>commit(+el.dataset.current+Number(el.step));
    }
    bind(geometry,i=>{path=i;paint()});
    new ResizeObserver(paint).observe(canvas);
  }
  arm();
  if(window.LAB?.arm_swap){chart(results,false);chart(document.querySelector('[data-results="arm_swap-bend"]'),true)}
})();
