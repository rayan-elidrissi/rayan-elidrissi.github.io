// Interactive result figures. Data comes from lab-data.js, written by lab/export.py. Without JavaScript the static image stays.
document.querySelectorAll('[data-lab]').forEach(root=>{
 const tabs=(window.LAB||{})[root.dataset.lab],colors=['#0e7c86','#7355b9','#b03c00','#2c3484','#75797c']
 if(!tabs)return
 const stage=document.createElement('div'),W=690,H=300,L=62,R=668,T=16,B=246
 root.querySelector('.plate').replaceWith(stage)
 stage.innerHTML='<div class="tools">'+tabs.map((t,i)=>'<button type="button">'+t.name+'</button>').join('')+'</div><p class="ylab"></p><div class="plot"></div><label class="pick"><span></span> <output></output><input type="range" min="0"></label><div class="read" aria-live="polite"></div>'
 const q=s=>stage.querySelector(s),btn=[...stage.querySelectorAll('button')],input=q('input')
 if(tabs.length<2)q('.tools').hidden=true
 let tab=0
 const num=v=>v==null?'–':v.toLocaleString('en-US',{maximumFractionDigits:Math.abs(v)<10?2:1})
 function scale(t){
  const all=t.series.flatMap(s=>s.v.map((v,i)=>v==null?null:v+(s.e&&s.e[i]||0))).filter(v=>v!=null)
  if(t.log){const lo=Math.floor(Math.log10(Math.min(...all.filter(v=>v>0)))),hi=Math.ceil(Math.log10(Math.max(...all)));return[v=>B-(B-T)*(Math.log10(Math.max(v,10**lo))-lo)/(hi-lo),Array.from({length:hi-lo+1},(_,i)=>10**(lo+i))]}
  const lo=t.min||0,raw=((t.max||Math.max(...all))-lo)/4,p=10**Math.floor(Math.log10(raw)),st=[1,2,2.5,5,10].find(m=>m*p>=raw-1e-9)*p,hi=t.max||lo+st*Math.ceil(((Math.max(...all))-lo)/st-1e-9)
  return[v=>B-(B-T)*(Math.min(v,hi)-lo)/(hi-lo),Array.from({length:Math.round((hi-lo)/st)+1},(_,i)=>lo+i*st)]
 }
 // numeric axes are drawn to scale. Unevenly spaced sweeps marked `steps` are drawn as equal steps and say so
 const at=i=>{const t=tabs[tab],n=t.xs.length,u=t.steps?i/(n-1):(t.xs[i]-t.xs[0])/(t.xs[n-1]-t.xs[0]);return L+14+(R-L-28)*u}
 function renderSeries(){
  const t=tabs[tab],k=+input.value,n=t.xs.length,[y,ticks]=scale(t)
  let s=ticks.map(v=>'<line x1="'+L+'" x2="'+R+'" y1="'+y(v)+'" y2="'+y(v)+'" stroke="#dcdcdc"/><text x="'+(L-8)+'" y="'+(y(v)+5)+'" text-anchor="end">'+num(v)+'</text>').join('')
  s+='<line class="cursor" x1="'+at(k)+'" x2="'+at(k)+'" y1="'+T+'" y2="'+B+'" stroke="#777" stroke-dasharray="3 4"/>'
  let last=-99
  s+=t.xs.map((x,i)=>at(i)-last<46?'':(last=at(i),'<text x="'+at(i)+'" y="'+(B+22)+'" text-anchor="middle">'+x+'</text>')).join('')+'<text x="'+(L+R)/2+'" y="'+(H-6)+'" text-anchor="middle" class="xlab">'+t.x+(t.steps?', not to scale':'')+'</text>'
  t.series.forEach(r=>{
   const c=colors[r.c],p=r.v.map((v,i)=>v==null?null:[at(i),y(v)])
   s+='<path d="'+p.map((a,i)=>a?(p[i-1]?'L':'M')+a:'').join('')+'" fill="none" stroke="'+c+'" stroke-width="2.4"/>'
   p.forEach((a,i)=>{if(!a)return
    if(r.e&&r.e[i])s+='<line x1="'+a[0]+'" x2="'+a[0]+'" y1="'+Math.max(y(r.v[i]+r.e[i]),T-8)+'" y2="'+Math.min(y(Math.max(r.v[i]-r.e[i],0)),B)+'" stroke="'+c+'" opacity=".45" stroke-width="2"/>'
    s+='<circle data-index="'+i+'" cx="'+a[0]+'" cy="'+a[1]+'" r="'+(i===k?6:3.4)+'" fill="'+c+'"/>'})
  })
  q('.plot').innerHTML='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+t.name+': '+t.y+'">'+s+'</svg>'
  q('.ylab').textContent=t.y+(t.unit.trim()?' ('+t.unit.trim()+')':'')+(t.log?', log scale':'')
  q('.pick span').textContent=t.x;q('.pick output').value=t.xs[k]
  // Series geometry and the readout rows only change on tab selection.
  const read = q('.read');
  read.replaceChildren();
  for (const series of t.series) {
    const row = document.createElement('div');
    row.style.setProperty('--ink', colors[series.c]);
    row.append(document.createElement('span'),document.createElement('b'),document.createElement('small'));
    row.firstChild.textContent = series.n;
    read.append(row);
  }
  updateSelection();
 }

 function updateSelection(){
  const t = tabs[tab], index = Number(input.value);
  const cursor = q('.cursor');
  const x = at(index);
  cursor.setAttribute('x1', x);
  cursor.setAttribute('x2', x);
  for (const point of stage.querySelectorAll('circle[data-index]')) {
    const radius = Number(point.dataset.index) === index ? '6' : '3.4';
    if (point.getAttribute('r') !== radius) point.setAttribute('r', radius);
  }
  q('.pick output').value = t.xs[index];
  const rows = q('.read').children;
  t.series.forEach((series, i) => {
    const value = series.v[index], error = series.e?.[index];
    rows[i].children[1].textContent = num(value) + (value == null ? '' : t.unit);
    rows[i].children[2].textContent = error != null && value != null ? '± '+num(error) : '';
  });
 }

 function pick(index){
  tab = index;
  btn.forEach((button,i) => button.setAttribute('aria-pressed', i===tab));
  input.max = tabs[tab].xs.length - 1;
  input.value = tabs[tab].start;
  input.setAttribute('aria-label', tabs[tab].x);
  renderSeries();
 }
 btn.forEach((button,i) => button.onclick = () => pick(i));
 input.oninput = updateSelection;
 q('.plot').onclick = event => {
  const rect = q('svg').getBoundingClientRect();
  const x = (event.clientX-rect.left) / rect.width * W;
  let closest = 0;
  for (let i=1; i<tabs[tab].xs.length; i++) {
    if (Math.abs(at(i)-x)<Math.abs(at(closest)-x)) closest = i;
  }
  input.value = closest;
  updateSelection();
 };
 pick(0);
});
