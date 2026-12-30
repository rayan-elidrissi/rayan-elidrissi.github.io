// A small software renderer to let the cell run locally, including on
// browsers with GPU acceleration disabled. Units are metres, Z is up.
function createRobotCell({studio,rest:restPoses,catalog,conveyor,model,locations:layout,products}){
  const {abs,max,min,cos,sin,sqrt,round,floor,PI}=Math;
  const tau=PI*2;
  // sRGB albedo, specular strength and surface class
  const palette=[
    [225,231,235,.44],[184,192,198,.45],[31,36,41,.26],[104,219,113,.14],[17,127,199,.32],
    [211,55,33,.31],[35,95,181,.36],[249,172,28,.28],[43,149,111,.27],[37,43,50,.36],
    [151,159,169,.85],[207,209,208,.24],[55,62,72,.45],[87,97,109,.2],[138,149,166,.28],
    [244,183,40,.14],[15,18,23,.42],[63,183,226,.42],[212,226,252,.1],[74,83,99,.37],
    [112,122,130,.21],[183,156,119,.28],[19,47,92,.44],[43,52,61,.16],[12,172,80,.4]
  ];
  const parts=[];
  function add(id,m,v,n,t){parts.push({id,m,v,n,t,start:0})}
  function decode(data,Type){
    const raw=atob(data),a=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)a[i]=raw.charCodeAt(i);
    return new Type(a.buffer);
  }
  for(const [id,m,p,n,t] of model){

    add(id,m,Float32Array.from(decode(p,Int16Array),a=>a/60000),
      Float32Array.from(decode(n,Int8Array),a=>a/125),decode(t,Uint16Array));
  }
  // Chamfered solids. Project points on a rounded box from each of its
  // six boundary grids to interpolate smooth normals along bevels.
  function box(x,y,z,w,d,h,m,r=0,id=-1,spin=0){
    const v=[],n=[],t=[],half=[w/2,d/2,h/2],c=cos(spin),s=sin(spin);
    r=min(r,w*.48,d*.48,h*.48);
    const steps=r?4:2;
    for(let a=0;a<3;a++)for(const sign of [-1,1]){
      const b=(a+1)%3,e=(a+2)%3;
      const edge=i=>r?[-half[i],-half[i]+r,half[i]-r,half[i]]:[-half[i],half[i]];
      for(let j=0;j<steps;j++)for(let i=0;i<steps;i++){
        const p=[0,0,0],q=[0,0,0];
        p[a]=sign*half[a];p[b]=edge(b)[i];p[e]=edge(e)[j];
        if(r){
          for(let k=0;k<3;k++)q[k]=p[k]-min(half[k]-r,max(r-half[k],p[k]));
          const len=Math.hypot(...q);
          for(let k=0;k<3;k++){p[k]+=q[k]*(r/len-1);q[k]/=len}
        }else q[a]=sign;
        const k=v.length/3;
        v.push(x+c*p[0]-s*p[1],y+s*p[0]+c*p[1],z+p[2]);
        n.push(c*q[0]-s*q[1],s*q[0]+c*q[1],q[2]);
        if(i&&j)t.push(k-steps-1,k-steps,k,k,k-1,k-steps-1);
      }
    }
    add(id,m,v,n,t);
  }
  function tube(x,y,z,r,h,m,axis=2,segments=20){
    const v=[],n=[],t=[];
    const vec=(a,b,c)=>axis===2?[a,b,c]:axis===1?[a,c,b]:[c,a,b];
    for(let i=0;i<=segments;i++){
      const a=cos(tau*i/segments),b=sin(tau*i/segments),j=i*4;
      for(const side of [-1,1]){
        const [u,l,f]=vec(a*r,b*r,side*h/2);
        for(let k=0;k<2;k++)v.push(x+u,y+l,z+f);
        n.push(...vec(a,b,0),...vec(0,0,side));
      }
      if(i)t.push(j-4,j,j+2,j+2,j-2,j-4,1,j-3,j+1,3,j-1,j+3);
    }
    add(-1,m,v,n,t);
  }
  // Mesh indices correspond to the project links in the Work section.
// Slim comb jaws are rigidly bolted to the four moving fingers.
  // The second wrist is rotated by pi so the same geometry faces inward.
  for(const finger of [9,10]){
    const d=finger===9?1:-1;
    box(d*.023,.003,.020,.056,.008,.007,12,.0015,finger);
    box(d*.003,.003,.034,.015,.008,.030,12,.0015,finger);
    for(const x of [.017,.045]){
      box(d*x,.001,.049,.0038,.006,.058,12,.001,finger);
      box(d*x,-.001,.071,.004,.002,.013,2,.0007,finger);
    }
    box(d*.031,.0005,.070,.040,.005,.004,2,.0008,finger);
  }

  // Reuse decoded geometry. Only transforms and vertex destinations differ.
  for(const p of parts.slice())parts.push({...p,partner:true});
  const armEnd=parts.length;
  const inks=[[47,92,147],[158,65,47],[29,115,112],[190,56,28],
    [74,76,142],[154,74,16],[46,113,86],[38,100,130],
    [152,57,65],[58,93,133],[28,112,110],[118,77,135],
    [153,87,35],[41,91,166],[61,87,111],[60,109,90]];
  // Local coordinates are in mm. Each assembly shares one picking ID
  // across its meshes. Only the S1 assembly moves with the simulated body.
  const alloy=25,brass=26,copper=27,red=28,cyan=29,pine=30,cream=31,
    orange=32,rubber=33,leaf=34,teal=35,glass=36,indigo=37,oak=38;
  palette.push([199,210,214,.85],[240,166,46,.81],[190,84,38,.68],[201,35,30,.25],
    [24,177,225,.45],[24,101,58,.13],[248,229,187,.17],[252,95,17,.3],[20,25,31,.11],
    [96,164,57,.17],[19,126,132,.25],[9,31,52,.95],[64,61,158,.32],[124,72,43,.11]);
  const B=(x,y,z,w,d,h,m,r=0,spin=0)=>box(x,y,z,w,d,h,m,r,-1,spin);
  const disc=tube;
  function turn(start,axis,angle,pivot=[0,0,0]){
    const a=(axis+1)%3,b=(axis+2)%3,c=cos(angle),s=sin(angle);
    for(let k=start;k<parts.length;k++){
      const {v,n}=parts[k];
      for(let i=0;i<v.length;i+=3){
        const u=v[i+a]-pivot[a],w=v[i+b]-pivot[b],h=n[i+a],j=n[i+b];
        v[i+a]=pivot[a]+c*u-s*w;v[i+b]=pivot[b]+s*u+c*w;
        n[i+a]=c*h-s*j;n[i+b]=s*h+c*j;
      }
    }
  }
  function ball(x,y,z,a,b,c,m,segments=10){
    const v=[],n=[],t=[],rings=6;
    for(let j=0;j<=rings;j++)for(let i=0;i<=segments;i++){
      const k=v.length/3,r=PI*(j/rings-.5),u=cos(r)*cos(tau*i/segments),q=cos(r)*sin(tau*i/segments),l=sin(r);
      v.push(x+a*u,y+b*q,z+c*l);
      const len=Math.hypot(u/a,q/b,l/c);
      n.push(u/a/len,q/b/len,l/c/len);
      if(i&&j)t.push(k-segments-2,k-1,k,k,k-segments-1,k-segments-2);
    }
    add(-1,m,v,n,t);
  }
  function rod(x,y,z,u,q,h,r,m,end=r,count=10){
    const dx=u-x,dy=q-y,dz=h-z,len=Math.hypot(dx,dy,dz),k=parts.length;
    disc(0,0,len/2,r,len,m,2,count);
    if(end!==r){
      const {v,n}=parts[k];
      for(let i=0;i<v.length;i+=3){
        if(v[i+2]>.5*len){v[i]*=end/r;v[i+1]*=end/r}
        if(n[i+2]===0)n[i+2]=(r-end)/len;
      }
    }
    turn(k,1,Math.atan2(Math.hypot(dx,dy),dz));turn(k,2,Math.atan2(dy,dx));
    const v=parts[k].v;
    for(let i=0;i<v.length;i+=3){v[i]+=x;v[i+1]+=y;v[i+2]+=z}
  }
  function ring(x,y,z,r,d,m,tilt=0){
    const v=[],n=[],t=[],k=parts.length;
    for(let i=0;i<=24;i++)for(let j=0;j<=8;j++){
      const a=tau*i/24,b=tau*j/8,l=r+d*cos(b),s=v.length/3;
      v.push(x+cos(a)*l,y+sin(a)*l,z+d*sin(b));
      n.push(cos(a)*cos(b),sin(a)*cos(b),sin(b));
      if(i&&j)t.push(s-10,s-1,s,s,s-9,s-10);
    }
    add(-1,m,v,n,t);
    if(tilt)turn(k,0,tilt,[x,y,z]);
  }
  function object(index,spin,build){
    const start=parts.length;
    build();
    if(spin)turn(start,2,spin);
    let bottom=Infinity;
    for(const p of parts.slice(start))for(let j=2;j<p.v.length;j+=3)bottom=min(bottom,p.v[j]);
    const [x,y,z]=layout[index];
    for(const p of parts.slice(start)){
      p.project=index;
      if(index===3)p.id=11;
      for(let k=0;k<p.v.length;k+=3){
        p.v[k]=p.v[k]/1000+(index===3?0:x);
        p.v[k+1]=p.v[k+1]/1000+(index===3?0:y);
        p.v[k+2]=(p.v[k+2]-bottom)/1000-(index===3?z:0);
      }
    }
  }
  function product(i){
    for(const [m,v,t] of products[i]){
      const n=new Float32Array(v.length);
      for(let j=0;j<t.length;j+=3){
        const a=t[j]*3,b=t[j+1]*3,c=t[j+2]*3;
        for(let r=0;r<3;r++){
          const u=(r+1)%3,w=(r+2)%3;
          const f=(v[b+u]-v[a+u])*(v[c+w]-v[a+w])-(v[b+w]-v[a+w])*(v[c+u]-v[a+u]);
          n[a+r]+=f;n[b+r]+=f;n[c+r]+=f;
        }
      }
      for(let j=0;j<n.length;j+=3){
        const l=Math.hypot(n[j],n[j+1],n[j+2])||1;
        for(let k=j;k<j+3;k++)n[k]/=l;
      }
      add(-1,m,v.slice(),n,t);
    }
  }
  object(0,.16,()=>{
    
    const k=parts.length;product(0);
    for(const p of parts.slice(k))for(let i=0;i<p.v.length;i+=3){p.v[i+1]-=12;p.v[i+2]+=19}
    B(0,-12,40,39,1,37,16,6);
    for(const x of [-9,9]){tube(x,-13,40,7,2,12,1);tube(x,-14,40,5,2,22,1);tube(x-1,-15,42,1.3,1,17,1)}
    turn(k,0,.36,[0,0,41]);
  });
  object(1,-.18,()=>{ // Goldsmith's ring with a faceted stone

    ring(0,0,32,24,5.6,brass,.61);
    for(const s of [-1,1])rod(s*14,14,43,s*6,18,55,4,brass,2);
    rod(0,18,45,0,18,57,5,brass,14,8);
    rod(0,18,57,0,18,64,13,cyan,7,8);
    disc(0,18,64,7,1,18,2,8);
    for(const s of [-1,1])ball(s*10,12,57,2.7,2.7,4,brass);
  });
  object(2,-.15,()=>{ // Edge cache, a pair of small network appliances
    for(const s of [-1,1]){
      rod(s*29,20,19,s*39,22,71,3,9,2.4);
      disc(s*29,20,25,5,10,10);
    }
    for(const z of [9,29]){
      B(0,0,z,79,51,18,12,4);
      B(0,-26,z,74,4,14,10,1.8);
      for(let j=-3;j<=1;j++)B(j*9-2,-28,z,7,2,7,16);
      for(const x of [19,26,31])disc(x,-29,z,1.8,2,x===31?15:24,1,8);
      if(z===9)B(0,0,19,68,45,2,16);
    }
    for(let j=-3;j<=3;j++)B(7*j,0,38,3,30,1,9);
    B(0,2,39,56,4,2,cyan);
  });
  object(3,0,()=>{ // S1 shoulder interfaces, machined torso, eyes and black visor

    B(0,0,16,39,29,10,10,4);
    B(0,0,38,47,34,49,alloy,6);
    for(const s of [-1,1]){
      B(s*23,0,34,2,19,22,rubber,1);
      disc(s*25,0,55,12,5,10,0);disc(s*29,0,55,11,6,rubber,0);
      disc(s*33,0,55,10,5,alloy,0);disc(s*35.5,0,55,9,1,9,0);
      ring(s*17,0,66,3,1.15,10,PI/2);
      for(const sign of [-1,1])B(s*3.4,-17,42+sign*3.4,6,1.2,6,16,.6);
    }
    disc(0,0,65,9,7,10);
    ball(0,0,76,14,13,12,alloy,20);ball(0,-6,76,12,10,11,16,20);
    ball(-4,-14,81,4,1,1.5,10);
  });
  object(4,.09,()=>{ // Crowd localization
    const people=[[-22,19,6,66],[5,25,28,72],[28,10,15,60],[-26,-13,35,58],[2,-14,32,67],[24,-19,37,49]];
    for(const [x,y,m,h] of people){
      const s=h/65;
      for(const side of [-1,1]){
        rod(x+side*4*s,y,3,x+side*4*s,y,h*.46,3.7*s,9);
        B(x+side*4*s,y-2,2,7*s,12*s,4,16,1);
        rod(x+side*8*s,y,h*.68,x+side*11*s,y-3,h*.37,3*s,m);
      }
      rod(x,y,h*.4,x,y,h*.73,8*s,m,10*s);
      ball(x,y,h*.87,8.5*s,8.5*s,9*s,m===15?oak:cream);
      ball(x,y+1,h*.94,8.5*s,8.5*s,5*s,m===32?38:2);
    }
  });
  object(5,0,()=>product(5));
  object(6,0,()=>{ // A small sampled woodland plot
    
    for(const [x,y,h,m] of [[-20,5,62,30],[7,16,81,35],[21,-10,50,30],[-9,-15,48,34]]){
      disc(x,y,17,3.5,18,38,2,8);
      for(let k=0;k<3;k++)rod(x,y,18+k*h*.17,x,y,h*(.67+.165*k),h*(.24-.034*k),m,.7,9);
    }
  });
  object(7,-.82,()=>{ // Insulated combination pliers
    for(const s of [-1,1]){
      rod(0,8,8,s*16,-43,8,5.5,10);
      rod(s*6,-12,8,s*18,-47,8,8,red,7.5);
      rod(s*2,-3,8,-s*10,24,8,6,alloy,5);
      rod(-s*10,22,8,-s*5,43,8,5,10,3.5);
    }
    disc(0,7,8,11,15,10);disc(0,7,16,5,3,9,2,6);
  });
  object(8,.13,()=>{ // Barrel detector with concentric magnets and beam pipe
    B(0,0,4,76,52,8,9,2);B(0,0,13,51,32,14,10);
    const k=parts.length;
    disc(0,0,45,39,30,12,1,12);
    for(let j=0;j<16;j++){
      const a=tau*j/16,x=sin(a),z=cos(a);
      rod(x*25,-16,45+z*25,x*38,-16,45+z*38,5.3,j%2?28:orange,7,6);
    }
    for(const [r,m,y] of [[25,10,-18],[22,6,-20],[18,brass,-22],[14,9,-24],[11,copper,-26],[7,alloy,-28],[4,16,-30]])disc(0,y,45,r,4,m,1);
    ring(0,-18,45,39,2,alloy,PI/2);
    turn(k,0,-.46,[0,0,45]);
  });
  object(9,0,()=>{ // Dilution refrigerator

    for(let j=0;j<10;j++){
      const a=tau*j/10,x=cos(a),y=sin(a);
      rod(31*x,31*y,4,32*x,32*y,86,1.5,alloy);
      rod(12*x,12*y,16,27*x,27*y,85,1.6,copper);
      if(j%2)rod(9*x,9*y,18,11*x,11*y,82,1.7,brass);
    }
    for(let i=0;i<5;i++){
      const r=12+i*5.8,z=17+i*17;
      if(i<4){disc(0,0,z,r,4,brass);disc(0,0,z-3,r-3,2,copper)}
      else{
        ring(0,0,z,r-3,4,brass);
        for(let a=0;a<tau;a+=PI/3)rod(0,0,z,30*cos(a),30*sin(a),z,2,brass);
      }
      ring(0,0,z+1,r,1.25,31);
    }
    disc(0,0,11,6,10,alloy);disc(0,0,90,11,6,10);
  });
  object(10,-.23,()=>{ // Zurich residency
    B(0,0,20,74,69,40,31,1);
    for(const s of [-1,1]){
      const k=parts.length;
      B(s*20,0,53,50,82,6,28,1);turn(k,1,s*.64,[20*s,0,53]);
      for(let j=0;j<7;j++)B(0,s*33,42+j*3,67-j*9,3,4,31);
      for(const j of [-1,1]){
        B(22*j,s*35,23,13,2,16,36);
        B(22*j,s*36,23,2,1,16,0);
        B(s*37,j*17,21,2,14,17,36);
      }
    }
    B(0,-35,14,14,3,28,38);B(19,17,60,10,11,27,12);
  });
  object(11,-.1,()=>{product(11);});
  object(12,.16,()=>{ // Physical prompt operators on a sensing surface
    B(0,0,5,93,77,10,9,4);B(0,0,11,86,70,4,31,2);
    disc(-20,11,23,15,20,4);
    ring(-20,11,33,10,1.5,0);
    rod(18,13,13,18,13,50,17,orange,1,3);
    disc(6,-17,17,13,8,35);ball(6,-17,31,13,13,13,15);
    B(-24,-18,14,22,2,1,10);B(27,-18,14,14,2,1,10);
  });
  object(13,-.08,()=>{ // Two-link pen plotter with a traced curve
    B(0,0,4,93,78,8,10,2);B(0,0,9,86,70,2,0);
    for(let i=0;i<40;i++){
      const point=a=>[12+22*cos(a)*sin(2*a),-4+22*sin(a)*sin(2*a),10.5];
      rod(...point(tau*i/40),...point(tau*(i+1)/40),1,6,1,4);
    }
    disc(-29,12,21,11,22,9);
    rod(-29,12,32,3,25,32,6,6);
    disc(3,25,36,8,16,10);disc(3,25,45,4,3,9);
    rod(3,25,40,24,-17,40,6,6);
    disc(24,-17,37,4,47,orange);rod(24,-17,14,24,-17,10,3,9,.3);
    ring(24,-17,41,6,2,16);
  });
  object(14,.14,()=>{ // Versioned records with staggered tabs and a fork
    for(let i=0;i<3;i++){
      const x=3*i-3,y=14-i*10,z=13*i;
      B(x,y,3+z,80,60,6,[37,4,brass][i],2);
      B(x,y,8+z,74,55,6,0,1);
      B(x,y,12+z,80,59,3,[37,4,brass][i],1.4);
      B(x-24+i*23,y+33,z+12,25,10,3,[37,4,brass][i],1);
    }
    rod(-9,-24,41,-9,9,41,2.4,9);
    rod(-9,-10,41,16,5,41,2.4,9);
    for(const [x,y] of [[-9,-24],[-9,9],[16,5]])disc(x,y,42,6,4,9,2,12);
  });
  object(15,.075,()=>{ // Dual-fan graphics card with edge connector
    B(0,0,4,99,55,8,30,2);
    B(0,-29,4,68,7,3,brass);B(-51,0,14,3,63,28,alloy);
    B(0,0,14,98,54,14,12,3);
    for(const x of [-23,23]){
      disc(x,0,21,22,3,16);ring(x,0,24,21,2,10);
      for(let j=0;j<9;j++){
        const a=tau*j/9;
        B(x+12*cos(a),12*sin(a),24,15,5,3,10,1.25,a+.49);
      }
      disc(x,0,25,7,5,9);disc(x,0,28,4,2,24);
    }
  });
  // Recessed landing tray, satin brass rim and blackened steel legs.
  const deckFinish=palette.push([83,94,99,.28])-1;
  const collarMetal=palette.push([175,185,188,.58])-1;
  const leather=palette.push([39,72,70,.17])-1;
  // Side-flexing visual adaptation of wolfelm P1. Sample each cross section
  // at its own arc length so neighbouring edges stay together in both turns.
  const track=createTrack(),[linkV,linkN,linkT]=conveyor.P1;
  const slat=palette.push([36,45,50,.29])-1;
  const accent=palette.push([75,91,94,.34])-1;
  const chain=Array.from({length:track.count},(_,i)=>{
    add(-1,i%10===0?accent:slat,new Float32Array(linkV.length),linkN,linkT);
    return parts.at(-1);
  });
  function drive(distance){
    for(let k=0;k<chain.length;k++){
      const start=chain[k].start*3,s=k*track.spacing+distance;
      for(let i=0;i<linkV.length;i+=3){
        const j=start+i,{x,y,tx,ty}=track.at(s+linkV[i]),w=linkV[i+1];
        world[j]=x-ty*w;world[j+1]=y+tx*w;world[j+2]=.0015-.005012+linkV[i+2];
        normal[j]=tx*linkN[i]-ty*linkN[i+1];
        normal[j+1]=ty*linkN[i]+tx*linkN[i+1];
        normal[j+2]=linkN[i+2];
      }
    }
  }
  // Continuous recessed bed and metal edging, including both semicircles.
  function strip(left,right,z,m){
    const v=[],n=[],t=[];
    for(let i=0;i<=256;i++){
      const {x,y,tx,ty}=track.at(i*track.length/256);
      for(const w of [left,right]){v.push(x-ty*w,y+tx*w,z);n.push(0,0,1)}
      const j=i*2;
      if(i)t.push(j-2,j,j+1,j-2,j+1,j-1);
    }
    add(-1,m,v,n,t);
  }
  strip(-.056,.056,-.0065,16);
  for(const edge of [-.056,.056])strip(edge-.002,edge+.002,-.0008,10);
  const pieces=layout.map((_,i)=>parts.filter(p=>p.project===i));
  const contactScales=catalog.map(o=>o.scale);
  const resting=pieces.map((pp,id)=>pp.map(p=>{
    if(!restPoses[id])return p;
    const [R,off]=restPoses[id],v=p.v.slice(),n=p.n.slice();
    for(let k=0;k<v.length;k+=3)for(let j=0;j<3;j++){
      const dot=(a,x,y)=>R[j*3]*(a[k]-x)+R[j*3+1]*(a[k+1]-y)+R[j*3+2]*a[k+2];
      v[k+j]=dot(p.v,layout[id][0],layout[id][1])-off[j]/contactScales[id]+(j<2?layout[id][j]:0);
      n[k+j]=dot(p.n,0,0);
    }
    return {...p,v,n,source:p};
  }));
const mint=palette.push([64,250,173,.4])-1;
  const mark=parts.length;
  for(const side of [-1,1]){
    box(0,.034*side,.002,.122,.005,.002,mint,.0008);
    for(const s of [-1,1])box(.059*s,.026*side,.002,.005,.014,.002,mint);
  }
  box(0,0,.002,.031,.005,.002,mint);
  box(0,0,.002,.005,.031,.002,mint);
  const marker=parts.slice(mark);
  const loads=resting.map((pp,id)=>{
    const lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x);
    for(const p of pp)for(let i=0;i<p.v.length;i++){
      const j=i%3;lo[j]=min(lo[j],p.v[i]);hi[j]=max(hi[j],p.v[i]);
    }
    const scale=min(.094/(hi[0]-lo[0]),.064/(hi[1]-lo[1]),.056/(hi[2]-lo[2]));
    catalog[id].depth=scale*(hi[1]-lo[1]);
    return pp.map(p=>{
      const center=[(lo[0]+hi[0])/2,(lo[1]+hi[1])/2,lo[2]];
      return {...p,start:undefined,source:p.source||p,v:p.v.map((a,i)=>scale*(a-center[i%3]))};
    });
  });

  const taskEnd=parts.length;
  // Satin graphite deck, inset conveyor and a recessed equipment chassis.
  const shell=palette.push([202,209,209,.36])-1;
  const signal=palette.push([65,255,161,.12])-1;
const mid=.246,enamel=palette.push([132,155,181,.42])-1;
  box(mid,.265,-.011,1.44,.54,.022,deckFinish,.005);
  box(mid,-.23,-.034,1.44,.56,.046,12,.006);
  box(mid,-.469,-.006,1.44,.074,.012,deckFinish,.004);
  box(mid,-.188,-.006,track.straight,.111,.012,deckFinish,.004);
  box(mid,.01,-.070,1.37,.95,.058,9,.008);
  for(const d of [-1,1]){
    box(mid+d*.676,-.219,-.006,.088,.43,.012,deckFinish,.005);
    for(const y of [-.394,.426]){
      box(mid+d*.612,y,-.433,.061,.061,.68,12,.005);
      tube(mid+d*.612,y,-.784,.046,.024,9);
    }
  }
  box(mid,.246,.01,.754,.378,.020,enamel,.007);
  for(const d of [-1,1]){
    box(mid+d*.227,.253,.086,.26,.296,.132,enamel,.012);
    for(const y of [.078,.414]){
      tube(mid+d*.353,y,.021,.009,.002,9);
      tube(mid+d*.353,y,.022,.005,.002,10,2,6);
    }
  }
  box(mid,.25,.468,.194,.239,.896,enamel,.026);
  box(mid,.119,.846,.146,.026,.049,2,.012);
  for(const d of [-1,1]){
    const x=mid+d*.044;
    tube(x,.104,.846,.017,.008,12,1,32);
    tube(x,.099,.846,.014,.005,rubber,1,32);
    tube(x,.096,.846,.010,.003,glass,1,32);
    ball(x-.003,.094,.850,.002,.001,.002,0);
  }
  box(mid+.58,-.507,-.031,.046,.003,.004,signal);

  // Ceiling pendant. The suspension belongs to the room, only the
  // switch enclosure and mushroom button belong to the clickable mask.
  const suspensionStart=parts.length;
  const stopX=-.338,stopY=-.117,stopZ=.674,ceiling=2.15;
  tube(stopX,stopY,ceiling-.009,.048,.018,9,2,32);
  tube(stopX,stopY,ceiling-.026,.019,.018,10);
  const cableBase=stopZ+.073,pivotZ=ceiling-.035;
  const cableStart=parts.length;
  // One continuous coiled cord. Ease the coil into straight strain
  // reliefs and sweep each round cross-section normal to the centreline.
  {
    const v=[],n=[],t=[],turns=25,slices=turns*16,sides=8;
    const span=pivotZ-cableBase,radius=.01,wire=.0036;
    function centre(u){
      const z=span*u,a=tau*turns*u;
      const k=max(0,min(1,(min(z,span-z)-.021)/.044));
      const r=radius*k*k*(3-2*k);
      return [stopX+r*cos(a),stopY+r*sin(a),cableBase+z];
    }
    for(let i=0;i<=slices;i++){
      const u=i/slices,a=tau*turns*u,[x,y,z]=centre(u);
      const before=centre(u-.0001),after=centre(u+.0001);
      const tangent=after.map((p,j)=>p-before[j]),length=Math.hypot(...tangent);
      const [tx,ty,tz]=tangent.map(p=>p/length);
      // Binormal = tangent cross radial. Orthogonal even at the end bends.
      const d=Math.hypot(tz,tx*sin(a)-ty*cos(a));
      const bx=-tz*sin(a)/d,by=tz*cos(a)/d,bz=(tx*sin(a)-ty*cos(a))/d;
      const rx=by*tz-bz*ty,ry=bz*tx-bx*tz,rz=bx*ty-by*tx;
      for(let j=0;j<sides;j++){
        const c=cos(tau*j/sides),s=sin(tau*j/sides);
        const nx=c*rx+s*bx,ny=c*ry+s*by,nz=c*rz+s*bz;
        v.push(x+wire*nx,y+wire*ny,z+wire*nz);
        n.push(nx,ny,nz);
        if(i){
          const k=i*sides+j,l=i*sides+(j+1)%sides;
          t.push(k-sides,l-sides,k,k,l-sides,l);
        }
      }
    }
    add(-1,13,v,n,t);
  }
  const switchStart=parts.length;
  tube(stopX,stopY,stopZ+.06,.013,.017,9,2,8);
  tube(stopX,stopY,stopZ+.07,.009,.016,rubber);
  for(let j=0;j<4;j++)tube(stopX,stopY,stopZ+.066+j*.003,.010,.0015,12);
  box(stopX,stopY,stopZ,.093,.056,.113,rubber,.011);
  box(stopX,stopY-.019,stopZ,.094,.028,.112,15,.009);
  for(const x of [-.035,.035])for(const z of [-.044,.044])
    tube(stopX+x,stopY-.033,stopZ+z,.0035,.002,9,1,10);
  tube(stopX,stopY-.035,stopZ,.037,.007,2,1,36);
  tube(stopX,stopY-.041,stopZ,.026,.008,10,1,32);
  tube(stopX,stopY-.048,stopZ,.019,.011,red,1,32);
  tube(stopX,stopY-.058,stopZ,.032,.014,5,1,40);
  ball(stopX,stopY-.065,stopZ,.032,.005,.032,5,32);
  turn(switchStart,2,.58,[stopX,stopY,stopZ]);
  const sensorStart=parts.length;
  // Rotate the lead and enclosure about the fixed ceiling joint. Transform
  // normals too, so highlights, cast shadows and picking follow the same pose.
  const hanging=parts.slice(cableStart,sensorStart);
  const planeX=cos(.47),planeY=sin(.47);
  let lastAngle=0;
  function swingSwitch(angle){
    const c=cos(angle),s=sin(angle);
    for(const {v,n,start} of hanging){
      for(let i=0;i<v.length;i+=3){
        const k=start*3+i;
        const along=(v[i]-stopX)*planeX+(v[i+1]-stopY)*planeY,z=v[i+2]-pivotZ;
        const change=(c-1)*along-s*z;
        world[k]=v[i]+planeX*change;
        world[k+1]=v[i+1]+planeY*change;
        world[k+2]=pivotZ+s*along+c*z;
        const facing=n[i]*planeX+n[i+1]*planeY;
        const turn=(c-1)*facing-s*n[i+2];
        normal[k]=n[i]+planeX*turn;
        normal[k+1]=n[i+1]+planeY*turn;
        normal[k+2]=s*facing+c*n[i+2];
      }
    }
    lastAngle=angle;
  }
  const benchEnd=parts.length;
  // Neutral simulation stage. Ground is at the underside of the feet.
  const ground=palette.push([12,20,18,.02])-1;
  box(0,0,-.806,32,32,.02,ground);
  // Contiguous geometry buffers shared by shadow, depth and colour passes.
  let N=0,T=0;
  for(const p of parts){p.start=N;N+=p.v.length/3;T+=p.t.length}
  const world=new Float32Array(3*N),normal=new Float32Array(3*N),indices=new Uint32Array(T);
  const groups=new Uint8Array(N),materials=new Uint8Array(N),projected=new Float32Array(N*3);
  const benchIndices=parts.slice(0,benchEnd).reduce((n,p)=>n+p.t.length,0);
  let offset=0;
  for(const [i,p] of parts.entries()){
    groups.fill(i<armEnd?1:p.project!==undefined?8+p.project:i<taskEnd?3:i<suspensionStart?6:i<switchStart?0:i<sensorStart?2:0,p.start,p.start+p.v.length/3);
    materials.fill(p.m,p.start,p.start+p.v.length/3);
    for(const index of p.t)indices[offset++]=3*(p.start+index);
    if(p.id<0){world.set(p.v,p.start*3);normal.set(p.n,p.start*3)}
  }
  const active=parts.filter(p=>p.id>=0||p.project!==undefined);
  let cleared=false;
  function pose(step,show,rest,cycle){
function move(pp,X,Y,Z,c,b){
      for(const p of pp)for(let k=0;k<p.v.length;k+=3){
        const j=(p.source||p).start*3+k;
        world[j]=X+c*p.v[k]-b*p.v[k+1];
        world[j+1]=Y+b*p.v[k]+c*p.v[k+1];
        world[j+2]=Z+p.v[k+2];
        normal[j]=c*p.n[k]-b*p.n[k+1];
        normal[j+1]=b*p.n[k]+c*p.n[k+1];
        normal[j+2]=p.n[k+2];
      }
    }
    const m=cycle.marker;
    move(marker,m.x,m.y,0,m.tx,m.ty);
    for(const {id,x,y,z,c,b} of cycle.items){
      move(loads[id],x,y,z+.0015,c,b);
    }
    for(const p of active){
      if(p.project!==undefined)continue;
      const frame=p.partner?cycle.partner:cycle.arm;
      const b=p.id*12,v=p.v,n=p.n,X=0,Y=0,Z=0;

      for(let j=0;j<v.length;j+=3){
        const i=p.start*3+j;
        for(let r=0;r<3;r++){
          const k=b+4*r,a=frame[k],c=frame[k+1],d=frame[k+2];
          world[i+r]=a*(v[j]-X)+c*(v[j+1]-Y)+d*(v[j+2]-Z)+frame[k+3];
          normal[i+r]=a*n[j]+c*n[j+1]+d*n[j+2];
        }
      }
    }
  }
  const shadowW=640,shadow=new Float32Array(shadowW*shadowW);
  let W,H,zbuf,nx,ny,nz,ids,mask,camera,lastStep=-1;
  // Interpolate inverse depth for the perspective pass, height for the
  // directional shadow pass. Both paths use the same transformed geometry.
  function raster(shade,pick=false){
    const w=shade?shadowW:W,h=shade?shadowW:H,target=shade?shadow:zbuf;
    target.fill(shade?-4:0);
    if(!shade)mask.fill(0);
    const p=projected;
    const end=pick?benchIndices:T;
    for(let i=0;i<end;i+=3){
      const a=indices[i],b=indices[i+1],c=indices[i+2];
      if(cleared&&groups[a/3]>=8)continue;
      const za=p[a+2],zb=p[b+2],zc=p[c+2];
      if(!shade&&(za<=0||zb<=0||zc<=0))continue;
      const x=p[a],y=p[a+1],bx=p[b],by=p[b+1],cx=p[c],cy=p[c+1];
      const l=max(0,Math.ceil(min(x,bx,cx))),r=min(w-1,floor(max(x,bx,cx)));
      if(l>r)continue;
      const top=max(0,Math.ceil(min(y,by,cy))),bottom=min(h-1,floor(max(y,by,cy)));
      if(top>bottom)continue;
      const dx=bx-x,dy=by-y,ex=cx-x,ey=cy-y,det=dx*ey-dy*ex;
      if(abs(det)<1e-6)continue;
      const ux=ey/det,uy=-ex/det,vx=-dy/det,vy=dx/det;
      for(let j=top;j<=bottom;j++){
        let u=(l-x)*ux+(j-y)*uy,v=(l-x)*vx+(j-y)*vy;
        for(let k=j*w+l,end=j*w+r;k<=end;k++,u+=ux,v+=vx){
          if(u<-.00001||v<-.00001||u+v>1.00001)continue;
          const d=za+(zb-za)*u+(zc-za)*v;
          if(d<=target[k])continue;
          target[k]=d;
          if(shade)continue;
          mask[k]=groups[a/3];if(pick)continue;
          ids[k]=materials[a/3];
          const f=u*zb/d,g=v*zc/d,o=1-f-g;
          nx[k]=normal[a]*o+normal[b]*f+normal[c]*g;
          ny[k]=normal[a+1]*o+normal[b+1]*f+normal[c+1]*g;
          nz[k]=normal[a+2]*o+normal[b+2]*f+normal[c+2]*g;
        }
      }
    }
  }
  function shadows(){
    for(let i=0;i<world.length;i+=3){
      const z=world[i+2];
      projected[i]=(world[i]+z*.42+.55)*365;
      projected[i+1]=(world[i+1]+z*.56+.61)*365;
      projected[i+2]=z;
    }
    raster(true);
  }
  const taps=Array.from({length:16},(_,i)=>[Math.cos(i*2.4)*Math.sqrt(i+.5)/4,Math.sin(i*2.4)*Math.sqrt(i+.5)/4]);
  function cone(a,b,r){const q=(a*a+b*b)/(r*r+.001);return 1/(1+q*q)}
  const sat=v=>min(1,max(0,v));
  const bell=x=>1/(1+x*x);
  const tone=x=>x<207?x:255-2304/(x-159);
  function hash(j){j=Math.imul(j^(j>>>16),0x45d9f3b);j=Math.imul(j^(j>>>16),0x45d9f3b);return ((j^(j>>>16))>>>0)/4294967296}
  function noise(x){let i=floor(x),t=x-i;return hash(i)+(hash(i+1)-hash(i))*t*t*(3-2*t)}
  function render({width,height,yaw,pitch,dist,eye,step,motion,mode,show=-1,rest=-1,cycle=null,beltTime=0,stopAngle=0}){
    const keyframe=cycle?cycle.time+'_'+cycle.blend:show>=0?500+show:rest>=0?200+rest:step;
    const moved=lastStep!==keyframe,swung=lastAngle!==stopAngle;
    if(moved||swung){
      if(lastStep!==keyframe){
        drive(cycle?cycle.belt:beltTime*track.length);
        pose(step,show,rest,cycle);
        lastStep=keyframe;
      }
      if(lastAngle!==stopAngle)swingSwitch(stopAngle);
      if(!gpu)shadows();
    }
    const phase=0,stage=0;
    if(gpu&&!arguments[0].pickOnly){latest=arguments[0];return gpu(latest,phase,stage,cleared,moved,swung)}
    const swing=sin(phase),cross=cos(phase*.5),pulse=.5+.5*cos(phase*2);
    const pick=arguments[0].pickOnly;
    const size=pick?pick.r*2+1:0;
    if((size||width)!==W||(size||height)!==H){
      W=size||width;H=size||height;
      zbuf=new Float32Array(W*H);ids=new Uint8Array(W*H);mask=new Uint8Array(W*H);
      nx=new Float32Array(W*H);ny=new Float32Array(W*H);nz=new Float32Array(W*H);
    }
    const s=sin(yaw),c=cos(yaw),sp=sin(pitch),cp=cos(pitch),f=height*(eye?2.6:1.43);
    const [eyeX,eyeY,eyeZ]=eye||[.246+dist*s*cp,0-dist*c*cp,.399+dist*sp];
    const ox=pick?width/2-pick.x+pick.r:W/2,oy=pick?height/2-pick.y+pick.r:H/2;
    const stop=pick?parts[benchEnd].start*3:world.length;
    for(let i=0;i<stop;i+=3){
      const x=world[i]-eyeX,y=world[i+1]-eyeY,z=world[i+2]-eyeZ;
      const b=c*y-s*x,t=1/(b*cp-sp*z);
      projected[i]=ox+(c*x+s*y)*t*f;
      projected[i+1]=oy-(sp*b+cp*z)*t*f;
      projected[i+2]=t;
    }
    raster(false,pick);
    if(arguments[0].pickOnly)return {mask};
    const image=new Uint8ClampedArray(W*H*4);
    const samples=motion?4:16;
    const classes=[[37,45,58],[115,79,211],[246,76,96],[55,136,237],[255,192,40],[57,211,139],[74,97,114],[159,196,212]];

    let seed=452431;
    const dirs=taps.map(([x,y])=>[round(x*W*.039),round(y*W*.039)]);
    for(let j=0;j<H;j++){
      const v=(H/2-j)/f,q=cp+v*sp,dz=v*cp-sp;
      for(let i=0;i<W;i++){
        const k=j*W+i,o=k*4,u=(i-W/2)/f;
        const dx=c*u-s*q,dy=s*u+c*q;
        const inv=zbuf[k];
        const d=inv?1/inv:dz<0?(-.796-eyeZ)/dz:20;
        const x=eyeX+dx*d,y=eyeY+dy*d,z=eyeZ+dz*d;
        if(mode==='depth'){
          const l=round(255*sat(.67-(d-dist)*.57));
          image[o]=l;image[o+1]=l;image[o+2]=l;image[o+3]=255;
          continue;
        }
        if(mode==='ids'){
          const cl=mask[k]>=8?inks[mask[k]-8]:classes[mask[k]];
          image[o]=cl[0];image[o+1]=cl[1];image[o+2]=cl[2];image[o+3]=255;
          continue;
        }
        let a=inv?nx[k]:0,b=inv?ny[k]:0,h=inv?nz[k]:1;
        let m=inv?ids[k]:13;
        const length=1/sqrt(a*a+b*b+h*h+1e-13);
        a*=length;b*=length;h*=length;
        const mat=palette[m],key=(h-.42*a-.56*b)*.819;
        let visible=1,ao=1;
        const sx=(x+z*.42+.55)*365,sy=(y+z*.56+.61)*365;
        if(z>-.24&&key>0&&sx>14&&sx<shadowW-14&&sy>14&&sy<shadowW-14&&d<dist+1.15){
          const bias=.005+.012*(1-key),blocker=shadow[round(sx)+round(sy)*shadowW]-z;
          const radius=min(13,1.8+max(0,blocker)*49);
          let count=0;
          for(let l=0;l<samples;l++){
            const ix=round(sx+taps[l][0]*radius),iy=round(sy+taps[l][1]*radius);
            if(shadow[ix+iy*shadowW]>z+bias)count++;
          }
          visible=1-count/samples;
        }
        // Horizon-based local occlusion using reconstructed neighbour positions.
        if(d<dist+.94){
          let occ=0;
          for(let l=0;l<samples;l++){
            const ix=dirs[l][0],iy=dirs[l][1];
            if(i+ix<0||i+ix>=W||j+iy<0||j+iy>=H)continue;
            const inv2=zbuf[k+ix+iy*W];
            if(!inv2)continue;
            const od=1/inv2,t=od-d;
            if(abs(t)>.133)continue;
            const xx=dx*t+(c*ix+s*sp*iy)*od/f,yy=dy*t+(s*ix-c*sp*iy)*od/f,zz=dz*t-cp*iy*od/f;
            const len=sqrt(xx*xx+yy*yy+zz*zz+.000001);
            occ+=max(0,(a*xx+b*yy+h*zz)/len-.046)*max(0,1-len*7);
          }
          ao=max(.32,1-occ*2.4/samples);
        }
        if(m===13||m===15){
          ao*=1-.45*bell((x-.24)*2.3)*bell(y*2.4);
          const footprint=sat((.58-abs(x-.57))*5)*sat((.50-abs(y-.45))*5);
          visible=1-.8*footprint;
          for(const fx of [-.201,.693])ao*=1-.85*bell((x-fx)*15)*bell((abs(y)-.351)*15);
        }
        if((m===slat||m===accent)&&cycle){
          for(const obj of cycle.items){
            if(abs(obj.x-x)>.068||abs(obj.y-y)>.052||obj.z>.01)continue;
            ao*=1-.69*bell((obj.x-x)*30)*bell((obj.y-y)*39);
          }
        }
        if(m===deckFinish){
          ao*=1-.76*bell((x-.295)*6)*bell((y-.29)*9);

        }
        const incidence=-(a*dx+b*dy+h*dz)/sqrt(1+u*u+v*v);
        const rx=dx+2*incidence*a,ry=dy+2*incidence*b,rz=dz+2*incidence*h;
        const grazing=1-sat(incidence),fresnel=grazing*grazing*grazing*grazing;
        const main=max(0,key)*visible;
        const fill=max(0,.49*h+.76*a+.42*b);
        const sheen=(.12+.88*visible)*bell((rx+.34)*3.6)*bell((ry+.46)*7)*sat(rz*2);
        const rim=bell((ry-.7)*8)*bell((rx-.55)*3.5)*sat(rz*3);
        const strip=bell((rz-.32)*19)*sat(ry*4);
        const spec=mat[3]*(sheen*248+rim*211+strip*174+fresnel*56);
        seed=(Math.imul(seed,1664525)+1013904223)|0;
        let grain=seed/2147483648*(m===20?7:m===10?5:1.9);
        const amb=(.465+.143*h+.195*fill)*ao;
        const sun=.49*main*(.52+.48*ao);
        const edge=1-.42*(u*u+v*v);
        const fog=sat((d-dist-.48)*.22);
        const val=(1-fog)*edge;
        const t=grain+spec*ao;
        let red=(mat[0]*(amb*.92+sun*1.08)+t)*val+fog*76;
        let green=(mat[1]*(amb*.99+sun*1.02)+t)*val+fog*89;
        let blue=(mat[2]*(amb*1.1+sun*.92)+t+fill*4)*val+fog*106;
        if(m===18||m===24){red=mat[0];green=mat[1];blue=mat[2]}
        if(m===ground||!inv){
          const r=Math.hypot(x-.246,y),fade=1-sat((r-1)/6);
          const line=t=>1-sat(abs(t*2-round(t*2))*f/max(1,d*2));
          const tile=(floor(x*2)+floor(y*2))&1;
          const stripe=dz<0?fade*max(line(x),line(y)):0;
          const tone=dz<0?fade*(tile*10-8*bell((x-.246)*1.6)*bell(y*2)):0;
          red=12+tone+7*stripe;green=20+tone+166*stripe;blue=18+tone+72*stripe;
        }
        if(m===deckFinish){
          const satin=1+.025*grain;
          red*=satin;green*=satin;blue*=satin;
        }
        if(m===slat||m===accent){
          const rib=.96+.035*sin(y*2700);
          red*=rib;green*=rib;blue*=rib;
        }
        if(mask[k]>=8){
          const lamp=.19+.18*max(0,h-b*.35);
          red+=mat[0]*lamp+4;green+=mat[1]*lamp*.95+3;blue+=mat[2]*lamp*.86+2;
        }
        if(mask[k]===1){
          red+=max(0,b*.6+a*.7+h*.45)*38;
          green+=max(0,b*.5+a*.7)*14;
          blue+=sat(-a)*13;
        }
        if(stage){
          // Soft cones on surfaces, with three in-scattering samples along the camera ray.
          const h1=1.32-z,L=.15+.46*swing,R=.24-.45*swing;
          
          const pink=cone(x+.71-(L+.71)*h1*.76,y-.35+.34*h1,.19*h1);
          const cyan=cone(x-1.07-(R-1.07)*h1*.76,y-.28+.29*h1,.21*h1);
          const gold=cone(x-.22-.31*cross*h1,y+.76-.58*h1,.15*h1);
          let hazeA=0,hazeB=0;
          for(let j=1;j<=3;j++){
            const t=j*.15,zz=h1+t*dz,xx=x-t*dx,yy=y-t*dy;
            if(zz<=0)continue;
            hazeA+=cone(xx+.71-(L+.71)*zz*.76,yy-.35+.34*zz,.16*zz);
            hazeB+=cone(xx-1.07-(R-1.07)*zz*.76,yy-.28+.29*zz,.17*zz);
          }
          const A=(pink*(.8+.6*pulse)*(red+32)+hazeA*25)*stage;
          const B=(cyan*(1.45-.5*pulse)*(blue+32)+hazeB*26)*stage;
          const C=gold*stage*(green+50);
          red=red*(1-.79*stage)+1.46*A+.08*B+C;
          green=green*(1-.83*stage)+.1*A+B+.69*C;
          blue=blue*(1-.57*stage)+.72*A+1.5*B+.26*C;
        }
        if(mask[k]===2&&m===5)red+=65;
        image[o]=tone(red);image[o+1]=tone(green);image[o+2]=tone(blue);image[o+3]=255;
      }
    }
    // Slight depth of field inside the studio.
    if(!motion&&(!mode||mode==='rgb')){
      const copy=image.slice(),r=max(1,round(W/980));
      for(let j=2*r;j<H-2*r;j++)for(let i=2*r;i<W-2*r;i++){
        const k=j*W+i;
        if(mask[k]!==0)continue;
        for(let channel=0;channel<3;channel++){
          let sum=0;
          for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++)
            sum+=copy[4*(k+(a+b*W)*r)+channel];
          image[4*k+channel]=sum/9;
        }
      }
    }
    return {image,mask:mask.slice()};
  }
  const scene={benchIndices,beltStart:parts.slice(0,parts.indexOf(chain[0])).reduce((n,p)=>n+p.t.length,0),beltEnd:parts.slice(0,taskEnd).reduce((n,p)=>n+p.t.length,0),dynamicEnd:parts[taskEnd].start*3,switchStart:parts[cableStart].start*3,switchEnd:parts[sensorStart].start*3,world,normal,indices,groups,materials,palette,ground,deckFinish,collarMetal};
  let gpu=studio===true?makeStudio(scene):null;
  let latest;
  render.upgrade=async(device)=>{
    const native=await createKitchenGPU(device,scene);
    gpu=native;

  };
  render.pick=region=>latest?render({...latest,pickOnly:region}).mask:null;
  return render;
}


