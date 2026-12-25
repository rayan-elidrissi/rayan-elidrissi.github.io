(()=>{
const box=document.querySelector('#schematic'),viz=document.querySelector('#figure'),key=viz.dataset.key
const repeat=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('')
const white='#fff',grey='#e4e6e7',dark='#bec4c7',ink='#68747a',palette=['#0e7c86','#7355b9','#b03c00','#2c3484']
const rect=(x,y,w,h,r=3,f=white,s=dark)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+f+'" stroke="'+s+'"/>'
const circle=(x,y,r,f=white,s=dark)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+f+'" stroke="'+s+'"/>'
const path=(d,f='none',s=dark,w=1.5)=>'<path d="'+d+'" fill="'+f+'" stroke="'+s+'" stroke-width="'+w+'" stroke-linejoin="round" stroke-linecap="round"/>'
const line=(x,y,a,b,s=dark,w=1.5)=>path('M'+x+' '+y+'L'+a+' '+b,'none',s,w)
const text=(x,y,t)=>'<text x="'+x+'" y="'+y+'" text-anchor="middle" fill="#556168">'+t+'</text>'
const group=(x,y,s,angle=0)=>'<g transform="translate('+x+' '+y+') rotate('+angle+')">'+s+'</g>'
const chip=(x,y,size)=>group(x,y,rect(-size,-size,2*size,2*size,4,grey)+rect(-size*.64,-size*.64,size*1.28,size*1.28,2)+repeat(4,j=>group(0,0,repeat(8,i=>line(-size+i*size/4+size/8,-size-5,-size+i*size/4+size/8,-size,ink)),j*90)))
const robot=(x,y)=>group(x,y,rect(-37,-6,74,16,2,grey)+path('M-25 -6L-16 -32H16L25 -6Z',white)+path('M-12 -26L-47 -115L-22 -123L12 -34Z',grey)+path('M-35 -132L79 -109L76 -90L-35 -104Z',white)+circle(0,-29,16)+circle(-35,-119,17)+circle(78,-99,12)+path('M78 -86V-66M61 -47V-64H95V-47','none',ink,5))
const server=(x,y)=>group(x,y,repeat(3,i=>rect(-34,i*15,68,13,2)+circle(-26,6+i*15,2,dark)+line(-16,6+i*15,25,6+i*15)))
const doc=(x,y)=>group(x,y,path('M0 0H44L58 14V74H0Z',white)+path('M44 0V14H58',grey)+repeat(5,i=>line(9,24+i*9,i===4?30:48,24+i*9)))
const palm=path('M108 242L98 209Q58 168 48 137Q43 119 61 125L94 156L79 65Q77 43 94 48Q103 50 117 126L117 35Q118 15 134 22Q142 26 144 121L158 37Q166 18 178 31Q184 37 170 128L193 68Q204 49 215 65Q219 70 200 146L197 187L174 225V251Z',white)
const drone=(x,y)=>group(x,y,repeat(4,i=>group(0,0,line(0,0,41,41,ink,6)+circle(41,41,24,'#ffffffaa')+circle(41,41,5,grey)+line(24,41,58,41),90*i))+rect(-17,-31,34,62,10,grey)+rect(-12,-38,24,14,4))
const maps={craft:()=>path('M83 253L108 194H212L237 253Z',grey)+rect(68,177,184,30,2)+rect(121,205,78,26)+circle(160,218,10,grey)+line(97,219,223,219,ink,4)+path('M38 138L285 121V171L38 158Z',white)+repeat(8,i=>line(60+i*26,137-i*1.8,60+i*26,158+i*1.3))+rect(139,125,18,40,6,grey,ink)+group(147,126,path('M0 0L-24 -49L-12 -50L5 -12Z',grey)+path('M0 0L17 -53L26 -49L8 -2Z',white)+line(-18,-50,-46,-100,ink,12)+line(21,-51,49,-99,ink,12)+circle(2,-24,8),-12)};
function orangeColor(){return palette[2]}
const specs={craft:['At the workbench',[149,132,'Contact','Tip & ring','Inspect the tool tip against the workpiece. This is the area to replay when the direction changes.',0],[98,55,'Grip','Pliers','Follow the hand on the handles. The angle of the handles helps explain how the tip approaches the ring.',1],[231,147,'Support','Rod','Track the rod independently of the tool. A turn of the support can move the contact point too.',2]]};
const [title,...rows]=specs[key]
box.innerHTML='<div class="map-title">'+title+'</div><div class="map-grid"><div class="drawing"><svg viewBox="0 0 320 280" aria-hidden="true">'+maps[key]()+'</svg>'+rows.map(([x,y,name],i)=>'<button type="button" class="spot" aria-label="'+name+'" style="left:'+x/3.2+'%;top:'+y/2.8+'%;--tone:'+palette[i]+'">'+(i+1)+'</button>').join('')+'</div><div class="parts">'+rows.map(([x,y,name,unit],i)=>'<button type="button" class="part" style="--tone:'+palette[i]+'"><span>'+(i+1)+'</span>'+name+'<small>'+unit+'</small></button>').join('')+'<div class="explain" aria-live="polite"></div></div></div><div class="readback"><span></span><a href="#figure">View figure ↑</a></div><figcaption>Hover or select a numbered part to inspect it. Select a part to keep it highlighted.</figcaption>'
let active=0
const buttons=[...box.querySelectorAll('button')],tabs=[...viz.querySelectorAll('.tools button')]
function show(i){
 buttons.forEach((b,j)=>{b.classList.toggle('on',j%3===i);b.setAttribute('aria-pressed',j%3===active)})
 const e=box.querySelector('.explain')
 e.style.setProperty('--tone',palette[i]);e.textContent=rows[i][4]
}
buttons.forEach((b,j)=>{
 const i=j%3
 b.onpointerenter=e=>{if(e.pointerType==='mouse')show(i)}
 b.onpointerleave=()=>show(active)
 b.onfocus=()=>show(i);b.onblur=()=>show(active)
 b.onclick=()=>{active=i;show(i);const tab=rows[i][5];if(tab!==undefined)tabs[tab].click()}
})
function read(){
 const n=tabs.findIndex(t=>t.getAttribute('aria-pressed')==='true')
 if(rows[active][5]!==n){const match=rows.findIndex(r=>r[5]===n);if(match>=0){active=match;show(active)}}
 const metric=viz.querySelector('.headline strong')?.textContent||''
 const info=viz.querySelector('.headline strong + div')?.textContent||''
 box.querySelector('.readback span').textContent=[tabs[n]?.textContent,metric+' '+info].filter(x=>x?.trim()).join(' · ')
}
viz.addEventListener('click',read);viz.addEventListener('input',read);show(0);read()
})()

