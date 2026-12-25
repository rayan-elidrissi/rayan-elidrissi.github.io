(()=>{const data={};
const root=document.querySelector('.viz[data-key]'),key=root.dataset.key
const colors=['#0e7c86','#7355b9','#b03c00','#2c3484','#8c8c8c'],[teal,purple,orange,blue,grey]=colors
const sum=a=>a.reduce((x,y)=>x+y,0),fmt=x=>x.toLocaleString('en-US',{maximumFractionDigits:2}),seq=n=>Array.from({length:n},(_,i)=>i),pct=x=>fmt(100*x)+'%'
const svg=(body,h=265,dark=false)=>'<svg viewBox="0 0 690 '+h+'" style="background:'+(dark?'#0a0a0a':'transparent')+'">'+body+'</svg>'
const line=(x,y,a,b,c='#ddd',w=1)=>'<line x1="'+x+'" y1="'+y+'" x2="'+a+'" y2="'+b+'" stroke="'+c+'" stroke-width="'+w+'"/>'
const dot=(x,y,r,c)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>'
const txt=(x,y,t,anchor='middle',c='')=>'<text x="'+x+'" y="'+y+'" text-anchor="'+anchor+'" class="'+c+'">'+t+'</text>'
const sw=i=>'<i style="--ink:'+colors[i%5]+'"></i>'
const legend=names=>'<div class="legend">'+names.map((a,i)=>'<span>'+sw(i)+a+'</span>').join('')+'</div>'
const head=(v,name,hint='')=>'<div class="headline"><div><strong>'+v+'</strong><div>'+name+'</div></div><div class="soft">'+hint+'</div></div>'
const table=(heads,rows)=>'<table><thead><tr>'+heads.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.map((row,i)=>'<tr>'+row.map((v,j)=>'<td>'+(j?'':sw(i))+v+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
const bars=(rows,max)=>rows.map(([name,value,unit],i)=>'<div class="stripe"><span>'+name+'</span><div><b style="width:'+value/max*100+'%;background:'+colors[i]+'"></b></div><code>'+fmt(value)+unit+'</code></div>').join('')
const cells=(n,cols,color)=>'<div class="cells" style="--cols:'+cols+'">'+seq(n).map(i=>'<span style="background:'+color(i)+'"></span>').join('')+'</div>'
const note=t=>'<div class="notice">'+t+'</div>'
const branch=(rows,tone)=>'<div class="branches">'+rows.map(([a,b])=>'<div style="--ink:'+tone+'"><small>'+a+'</small>'+b+'</div>').join('')+'</div>'
function panel(tabs,controls,caption,render){
 let tab=0
 root.innerHTML='<div class="tools">'+tabs.map(x=>'<button type="button">'+x+'</button>').join('')+'</div><div class="plot"></div><div class="controls">'+controls.map(([n,min,max,val,unit])=>'<label>'+n+' <output></output><input type="range" aria-label="'+n+'" min="'+min+'" max="'+max+'" value="'+val+'"></label>').join('')+'</div><figcaption>'+(root.dataset.fig?'<b>Fig. '+root.dataset.fig+'.</b> ':'')+caption+'</figcaption>'
 const inputs=[...root.querySelectorAll('input')],btn=[...root.querySelectorAll('button')]
 function paint(){
  btn.forEach((b,i)=>b.setAttribute('aria-pressed',i===tab))
  inputs.forEach((v,i)=>v.previousElementSibling.value=fmt(+v.value)+controls[i][4])
  root.querySelector('.plot').innerHTML=render(tab,...inputs.map(x=>+x.value))
 }
 btn.forEach((b,i)=>b.onclick=()=>{tab=i;paint()});inputs.forEach(v=>v.oninput=paint);paint()
}
function chart(series,max,labels,selected=-1,unit='',hist=false){
 const n=series[0].length,dx=610/(hist?n:n-1),x=i=>57+dx*(i+(hist?.5:0)),y=v=>214-190*v/max
 let a=seq(5).map(i=>line(57,y(max*i/4),667,y(max*i/4))+txt(49,y(max*i/4)+5,((max*i/4>=10000)?(max*i/4000).toFixed(1)+'k':fmt(max*i/4))+unit,'end')).join('')
 if(selected>=0)a+=line(x(selected),15,x(selected),217,'#888')
 series.forEach((s,j)=>{
 if(!hist)a+='<polyline stroke="'+colors[j]+'" stroke-width="2.2" fill="none" points="'+s.map((v,i)=>x(i)+','+y(v)).join(' ')+'"/>'
 a+=s.map((v,i)=>'<g><title>'+labels[i]+' · '+fmt(v)+unit+'</title>'+(hist?line(x(i),214,x(i),y(v),selected===i?orange:teal,dx*.83):dot(x(i),y(v),i===selected?6:3.3,colors[j]))+'</g>').join('')
 })
 return svg(a+labels.map((l,i)=>i%Math.ceil(n/(n===80?4:6))===0||i===n-1&&n<20?txt(x(i),243,l):'').join(''))
}
if(key==='hand')panel(['30 fps','60 fps','120 fps'],[['End-to-end delay',0,120,35,' ms'],['Hand speed',0,100,50,' cm/s']],'Timing calculator · displacement equals speed multiplied by delay under constant motion. Frame intervals come from the selected capture rate. No Snapdragon benchmark results are assumed.',(t,d,s)=>{
 let r=[30,60,120][t],n=d*r/1000
 return head(fmt(d*s/100)+' mm','motion during the delay',fmt(n)+' frame intervals')+svg(seq(1+Math.floor(.12*r)).map(i=>{let x=40+610*i/(.12*r);return line(x,42,x,115,'#bdbdbd',2)+dot(x,81,5,i<=n?teal:grey)}).join('')+line(40,81,40+610*d/120,81,teal,4)+line(40+610*d/120,26,40+610*d/120,123,orange,3)+txt(40,150,'0 ms','start')+txt(650,150,'120 ms','end')+txt(345,20,'Capture timeline'),168)+legend(['Captured by display time'])+note('One frame every '+fmt(1000/r)+' ms. The orange marker shows when the estimate becomes available.')
})

})();
