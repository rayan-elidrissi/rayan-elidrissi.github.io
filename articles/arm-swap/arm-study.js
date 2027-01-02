(() => {
  const results = document.querySelector('[data-results="arm_swap"]');
  const geometry = document.querySelector('[data-key="arm_swap"]');
  const colors = ['#69ded0','#b5abff','#ffb77d'];
  const fmt = n => Number(n.toFixed(1));
  const tabs = names => '<div class="modes">'+names.map(n=>'<button type="button">'+n+'</button>').join('')+'</div>';
  const swatch = (i,name) => '<span style="--tone:'+colors[i]+'">'+name+'</span>';
  const svg = (w,h,name,content) => '<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+name+'">'+content+'</svg>';
  const line = (x,y,X,Y,c,width=1,dash='') => `<line x1="${x}" y1="${y}" x2="${X}" y2="${Y}" stroke="${c}" stroke-width="${width}" stroke-dasharray="${dash}"/>`;
  const dot = (x,y,r,c) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
  const text = (x,y,s,anchor='middle') => `<text x="${x}" y="${y}" text-anchor="${anchor}">${s}</text>`;
  function bind(root,select){
    const buttons=[...root.querySelectorAll('button')];
    buttons.forEach((b,i)=>b.onclick=()=>{
      buttons.forEach(el=>el.setAttribute('aria-pressed',el===b));
      select(i);
    });
    buttons[0].click();
  }
  function chart(){
    const data=window.LAB.arm_swap;
    results.querySelector('.plate').outerHTML=tabs(['Calibration','27 cm arm','33 cm arm'])+
      '<div class="summary" aria-live="polite"></div><div class="canvas"></div><label class="adjust"><span></span><output></output><input type="range" min="0"></label>';
    const canvas=results.querySelector('.canvas'), input=results.querySelector('input');
    let tab,k,at;
    function draw(){
      const t=data[tab], xs=t.xs, w=canvas.clientWidth, h=w<500?218:288;
      const X=46, Y=h-33, top=15;
      at=i=>X+(w-X-16)*xs[i]/xs.at(-1);
      const y=v=>Y-(Y-top)*Math.max(0,Math.min(100,v))/100;
      let g=[0,25,50,75,100].map(v=>line(X,y(v),w-10,y(v),'#35353d')+text(X-9,y(v)+4,v+'%','end')).join('');
      g+=line(at(k),top,at(k),Y,'#d4d4eb',1,'3 4');
      let last=-100;
      xs.forEach((x,i)=>{
        if(i!==k && (at(i)-last<28 || Math.abs(at(i)-at(k))<28))return;
        last=at(i);
        g+=text(last,h-10,x);
      });
      let read='';
      t.series.forEach((r,j)=>{
        const c=colors[j];
        r.v.forEach((v,i)=>{
          if(v==null)return;
          const x=at(i),e=r.e?.[i]||0;
          if(i && r.v[i-1]!=null)g+=line(at(i-1),y(r.v[i-1]),x,y(v),c,2);
          if(e){
            g+=line(x,y(v-e),x,y(v+e),c,1.4);
            for(const end of [v-e,v+e])g+=line(x-4,y(end),x+4,y(end),c,1.4);
          }
          if(i===k)g+=dot(x,y(v),7,'#141416');
          g+=dot(x,y(v),i===k?5:3.4,c);
        });
        const v=r.v[k], e=r.e?.[k];
        if(v==null){
          read+='<div>'+swatch(j,j===2?'Old arm model':'From scratch')+'<b>–</b><small>Not tested</small></div>';
          return;
        }
        read+='<div>'+swatch(j,['Pretrained','From scratch','Old arm model'][j])+'<b>'+fmt(v)+'%</b><small>'+(e==null?'':e===0?'Same across seeds':'± '+fmt(e)+' percentage points')+'</small></div>';
      });
      results.querySelector('.summary').innerHTML=read;
      canvas.innerHTML=svg(w,h,'Success rate by '+t.x,g);
      const value=xs[k]+(tab?' demos':' mm');
      results.querySelector('output').value=value;
      input.setAttribute('aria-valuetext',value);
    }
    function choose(i){k=i; input.value=data[tab].xs[i]; draw()}
    input.onkeydown=e=>{
      const delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:1,ArrowDown:-1}[e.key];
      if(delta){e.preventDefault();choose(Math.min(data[tab].xs.length-1,Math.max(0,k+delta)))}
    };
    input.oninput=()=>choose(data[tab].xs.reduce((a,v,i,xs)=>Math.abs(v-input.value)<Math.abs(xs[a]-input.value)?i:a,0));
    canvas.onclick=e=>{
      const x=e.clientX-canvas.getBoundingClientRect().left;
      choose(data[tab].xs.reduce((a,_,i)=>Math.abs(at(i)-x)<Math.abs(at(a)-x)?i:a,0));
    };
    bind(results,i=>{
      tab=i;
      input.max=data[i].xs.at(-1);
      const label=i?'New demonstrations':'Absolute calibration error';
      results.querySelector('.adjust span').textContent=label;
      input.setAttribute('aria-label',label);
      choose(data[i].start);
    });
    new ResizeObserver(draw).observe(canvas);
  }
  function arm(){
    geometry.innerHTML=tabs(['Reach','Wrist path'])+
      '<div class="summary"></div><div class="canvas"></div><div class="ranges">'+
      '<label class="adjust">Forearm length<output></output><input aria-label="Forearm length" type="range" min="150" max="450" value="330"></label>'+
      '<label class="adjust">Elbow flexion<output></output><input aria-label="Elbow flexion" type="range" min="0" max="150" value="65"></label></div>'+
      '<figcaption><b>Fig. 02.</b> The upper arm stays at 30 cm. Reach is the straight-line distance from shoulder to wrist. Wrist offset is the distance between the two wrist positions at the same angle. At 0° the arm is straight.</figcaption>';
    const [length,angle]=geometry.querySelectorAll('input'),canvas=geometry.querySelector('.canvas');
    canvas.before(geometry.querySelector('.ranges'));
    let path;
    function paint(){
      const L=+length.value, a=+angle.value, rad=Math.PI/180;
      const w=canvas.clientWidth, scale=(Math.min(w,560)-42)/680, h=(path?800:Math.max(230,Math.max(300,L)*Math.sin((a-45)*rad))+Math.max(110,-Math.max(300,L)*Math.sin((a-45)*rad)))*scale+56;
      const cx=w/2-115*scale,cy=20+(path?350:Math.max(110,-Math.max(300,L)*Math.sin((a-45)*rad)))*scale;
      const pt=(r,deg)=>[cx+scale*r*Math.cos((deg-45)*rad),cy+scale*r*Math.sin((deg-45)*rad)];
      const base=pt(-300,0),A=pt(300,a),B=pt(L,a);
      const reach=r=>fmt(Math.hypot(300+r*Math.cos(a*rad),r*Math.sin(a*rad))/10);
      let g=line(...base,cx,cy,'#aaaabb',6);
      g+=line(cx,cy,...pt(145,0),'#9999aa',1,'3 4');
      if(a>0)g+='<path d="M'+pt(100,0)+' A'+100*scale+' '+100*scale+' 0 0 1 '+pt(100,a)+'" stroke="#9999aa" fill="none"/>';
      if(path){
        for(const [i,r] of [300,L].entries())g+=`<path d="M${pt(r,0)} A${r*scale} ${r*scale} 0 0 1 ${pt(r,150)}" stroke="${colors[i]}" fill="none" stroke-width="2"/>`;
      }else{
        [A,B].forEach((p,i)=>g+=line(...base,...p,colors[i],1.4,'5 4'));
      }
      g+=line(cx,cy,...A,colors[0],7)+line(cx,cy,...B,colors[1],3);
      for(const p of [base,[cx,cy]])g+=dot(...p,7,'#ededfa')+dot(...p,3,'#292935');
      g+=dot(...A,7,colors[0])+dot(...A,5,'#141416')+dot(...B,4,colors[1]);
      g+=text(base[0]-10,base[1]+24,'Shoulder','start')+text(cx-12,cy-12,'Elbow','end');
      canvas.innerHTML=svg(w,h,path?'Wrist paths over 150 degrees of flexion':'Dashed lines show shoulder-to-wrist reach',g);
      geometry.querySelector('.summary').innerHTML=[['Original reach',reach(300)+' cm'],['New reach',reach(L)+' cm'],['Wrist offset',Math.abs(L-300)+' mm']].map(([n,v],i)=>'<div>'+(i===2?'<span>'+n+'</span>':swatch(i,n))+'<b>'+v+'</b></div>').join('');
      [length,angle].forEach((el,i)=>{
        const val=i?a+'°':L/10+' cm';
        el.previousElementSibling.value=val;
        el.setAttribute('aria-valuetext',val);
      });
    }
    bind(geometry,i=>{path=i;paint()});
    length.oninput=angle.oninput=paint;
    new ResizeObserver(paint).observe(canvas);
  }
  arm();
  if(window.LAB?.arm_swap)chart();
})();
