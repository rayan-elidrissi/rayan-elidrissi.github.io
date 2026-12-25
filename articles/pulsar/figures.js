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
if(key==='pulsar')panel(['Reach','Endpoint path'],[['Forearm length',50,150,125,'%'],['Elbow angle',0,150,65,'°']],'Planar geometry study · both original links have unit length. The shoulder stays fixed. Lengths are normalized and do not represent S1 dimensions or trials.',(t,l,a)=>{
 let L=l/100,p=(r,j)=>[314+132*r*Math.cos((j-42)*Math.PI/180),156+132*r*Math.sin((j-42)*Math.PI/180)]
 let g=seq(15).map(i=>line(i*48,0,i*48,338,'#222')).join('')+seq(8).map(i=>line(0,i*48,690,i*48,'#222')).join('')
 g+=line(214,242.163,314,156,'#aaa',9)
 for(let r of [1,L]){
 let c=r===1?'#aaa':'#ffdf0b',[x,y]=p(r,a)
 g+=seq(151).map(j=>dot(...p(r,j),t?2:1,c)).join('')+line(314,156,x,y,c,t?2:6)+dot(x,y,9,c)
 }
 return head(fmt(Math.abs(l-100))+'%','wrist offset relative to the original forearm','Same joint angles · two link lengths')+svg(g+dot(214,242.163,15,'#eee')+dot(314,156,12,'#fff')+txt(18,30,'Original / modified','start','bright')+txt(670,315,a+'°','end','bright'),338,true)+bars([['Original reach',Math.sqrt(2+2*Math.cos(a*Math.PI/180)),' units'],['New reach',Math.sqrt(1+L*L+2*L*Math.cos(a*Math.PI/180)),' units']],2.5)
})

})();
