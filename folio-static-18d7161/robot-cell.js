// A small software renderer to let the cell run locally, including on
// browsers with GPU acceleration disabled. Units are metres, Z is up.
function createRobotCell({rest:restPoses,catalog,atlas,conveyor,model,frames,locations:layout,products,sweep,idle,dance,lead,beat,clear}){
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
  object(4,.09,()=>{ // Pedestrian group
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
  const walnut=palette.push([154,91,52,.32])-1;
  const bronze=palette.push([216,162,88,.86])-1;
  const leather=palette.push([39,72,70,.17])-1;
  // Side-flexing visual adaptation of wolfelm P1. Sample each cross section
  // at its own arc length so neighbouring edges stay together in both turns.
  const track=createTrack(),[linkV,linkN,linkT]=conveyor.P1;
  const slat=palette.push([54,71,78,.38])-1;
  const accent=palette.push([103,132,138,.37])-1;
  const chain=Array.from({length:track.count},(_,i)=>{
    add(-1,i%8===0?accent:slat,new Float32Array(linkV.length),linkN,linkT);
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
  const taskEnd=parts.length;
  box(.246,.162,-.031,1.078,.48,.062,walnut,.012);
  box(.246,-.24,-.035,1.078,.324,.054,walnut,.007);
  box(.246,-.389,-.031,1.078,.026,.062,walnut,.008);
  for(const x of [-.266,.758])box(x,-.227,-.031,.054,.302,.062,walnut,.006);
  box(.246,-.228,-.016,track.right*2-.492,.031,.029,walnut,.005);
  box(.246,-.402,-.046,1.066,.002,.003,bronze,.001);
  box(.246,0,-.078,1.042,.765,.014,2,.005);
  for(const x of [-.17,.662]){
    for(const y of [-.32,.32]){
      rod(x,y,-.76,x,y,-.066,.016,2,.026,16);
      tube(x,y,-.775,.017,.042,bronze);
      tube(x,y,-.093,.027,.015,bronze);
    }
    box(x,0,-.68,.023,.648,.022,2,.003);
  }
  // Ceiling pendant. The suspension belongs to the room, only the
  // switch enclosure and mushroom button belong to the clickable mask.
  const suspensionStart=parts.length;
  const stopX=-.23,stopY=-.117,stopZ=.395,ceiling=2.15;
  tube(stopX,stopY,ceiling-.009,.048,.018,9,2,32);
  tube(stopX,stopY,ceiling-.026,.019,.018,10);
  const cableBase=stopZ+.073,pivotZ=ceiling-.035;
  const cableStart=parts.length;
  // One continuous coiled cord. Ease the coil into straight strain
  // reliefs and sweep each round cross-section normal to the centreline.
  {
    const v=[],n=[],t=[],turns=35,slices=turns*16,sides=8;
    const span=pivotZ-cableBase,radius=.017,wire=.0047;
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
    add(-1,2,v,n,t);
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
  // Three telescoping legs, spreader, ball head and a compact action camera.
  const cx=.655,cy=.219;
  for(let i=0;i<3;i++){
    const a=i*tau/3+.22,x=cx+.116*cos(a),y=cy+.116*sin(a);
    const X=(x+cx)/2,Y=(y+cy)/2;
    tube(x,y,.008,.014,.016,16);
    rod(x,y,.013,X,Y,.13,.006,10);
    rod(X,Y,.123,cx,cy,.262,.009,2);
    rod(X,Y,.128,cx,cy,.16,.0035,12);
    tube(X,Y,.129,.011,.016,9);
    tube(X,Y,.134,.0115,.002,bronze);
  }
  tube(cx,cy,.251,.009,.233,12);
  tube(cx,cy,.254,.022,.025,9);
  tube(cx,cy,.266,.0225,.004,bronze);
  ball(cx,cy,.369,.016,.016,.016,10);
  const camStart=parts.length;
  box(0,0,-.036,.042,.024,.018,9,.003);
  box(0,0,0,.108,.041,.068,9,.009);
  box(0,-.021,.001,.099,.004,.058,16,.002);
  box(-.023,-.024,.002,.042,.002,.039,22,.001);
  box(-.023,-.025,.003,.037,.001,.028,12);
  tube(.024,-.028,.004,.025,.014,12,1,36);
  tube(.024,-.036,.004,.023,.005,10,1,36);
  tube(.024,-.039,.004,.021,.005,16,1,36);
  tube(.024,-.042,.004,.015,.003,22,1,36);
  tube(.021,-.044,.008,.006,.001,4,1);
  tube(.018,-.045,.011,.002,.001,18,1);
  tube(-.026,0,.035,.009,.003,5);
  tube(-.026,0,.037,.006,.002,16);
  for(let j=0;j<4;j++)box(.009+j*.004,.001,.034,.0018,.012,.001,12);
  // Small white identification strokes on the top of the action-camera housing.
  for(const [x,y,w,d] of [[0,0,7,2],[0,5,7,2],[-3,2,2,5],[3,5,2,10],[7,3,2,7],[6,-1,4,2],[11,2,2,6],[11,8,2,2]])
    box(.027+x/1000,y/1000-.005,.0344,w/1000,d/1000,.0006,0);
  box(-.04,-.025,.025,.006,.001,.002,24);
  turn(camStart,0,.52);turn(camStart,2,-.55);
  for(const p of parts.slice(camStart))for(let i=0;i<p.v.length;i+=3){
    p.v[i]+=cx;p.v[i+1]+=cy;p.v[i+2]+=.410;
  }
  const benchEnd=parts.length;
  // Workshop. The same perspective and depth pass is used for the
  // furniture, bench and manipulator. Atlas coordinates are per face.
  const roomTextures=[],texels=atob(atlas);
  function fixture(x,y,z,w,d,h,rect,side=12,top=side,axis=0){
    const m=palette.push([122,121,117,.22])-1;
    roomTextures[m]={x,y,z,w,d,h,rect,side,top,axis};
    box(x,y,z,w,d,h,m);
  }
  const plaster=[562,164,623,228],woodTile=[270,317,850,330],silverTile=[300,359,344,370],blackTile=[1252,376,1262,424];
  for(let i=0;i<4;i++){
    const x=-.8+i*.7;
    fixture(x,1.685,-.389,.693,.57,.76,[238+250*i,339,478+250*i,492],silverTile,woodTile);
    box(x,1.63,-.78,.67,.44,.032,2);
    for(let j=0;j<6;j++){
      const z=-.017-j*.125;
      box(x,1.396,z,.686,.009,.005,9);
    }
  }
  fixture(.25,1.67,.013,2.88,.648,.066,woodTile,woodTile,woodTile);
  for(const z of [.603,.928,1.253]){
    fixture(.13,1.921,z,2.33,.32,.033,woodTile,woodTile,woodTile);
    for(const x of [-.91,1.16])box(x,2.044,z-.08,.025,.019,.17,2);
  }
  const equipment=[
    [-.883,.25,.277,[303,208,396,311]],[-.642,.15,.196,[397,230,452,310]],
    [-.048,.31,.081,[557,280,662,315]],[.308,.26,.223,[679,228,769,312]],
    [.632,.284,.218,[787,241,868,316]],[1.047,.391,.287,[908,217,1054,315]],
    [1.466,.315,.104,[1078,278,1206,323]]];
  for(const [x,w,h,uv] of equipment){
    fixture(x,1.636,.046+h/2,w,.229,h,uv,[571,167,602,215],[568,162,601,184]);
    box(x,1.632,.045,w+.014,.238,.003,9);
  }
  for(let j=0;j<2;j++){
    for(const [x,w,uv] of [[-.66,.415,[416,81,547,144]],[.03,.44,[673,46,788,140]],[.844,.294,[900,102,975,147]]]){
      const h=j?.164:.24;
      fixture(x+j*.07,1.916,.62+j*.325+h/2,w,.19,h,uv,silverTile,woodTile);
    }
  }
  // Articulated task light with a brass hinge and warm diffuser.
  tube(-.409,1.57,.056,.086,.02,9);
  rod(-.41,1.57,.063,-.504,1.57,.349,.008,10);
  rod(-.504,1.57,.349,-.211,1.52,.449,.009,10);
  ball(-.504,1.57,.349,.018,.018,.018,bronze);
  rod(-.211,1.52,.45,-.198,1.506,.364,.033,31,.084,24);
  tube(-.198,1.506,.36,.078,.008,18);
  // Perpendicular shelving and freestanding steel frame on the right.
  for(const x of [1.81,2.216])for(const y of [-.6,.12,.84,1.56])box(x,y,.31,.033,.036,2.21,9);
  for(let j=0;j<6;j++){
    const z=-.766+j*.357;
    fixture(2.02,.47,z,.44,2.2,.027,blackTile,blackTile,silverTile,1);
    for(let n=0;n<3;n++){
      const y=-.24+n*.72;
      if((n+j)%4!==1)fixture(2.014,y,z+.144,.362,.579,.259,[1278,440,1373,519],silverTile,plaster,1);
      else fixture(2.014,y,z+.143,.278,.479,.256,[684,46,800,143],silverTile,silverTile,1);
    }
  }
  // Deep window reveals and mullions. The windows face the table.
  for(let j=0;j<6;j++){
    const y=-1.705+j*.668;
    fixture(-1.852,y,.562,.05,.654,1.97,[19,12,57,290],silverTile,silverTile,1);
    box(-1.801,y+.334,.53,.075,.031,2.054,9);
    box(-1.801,y,.28,.062,.67,.022,9);
  }
  box(-1.793,0,-.445,.172,4.04,.054,31,.008);
  for(let j=0;j<3;j++){
    fixture(-.86+j*.982,-1.907,.168,.966,.066,1.91,woodTile,silverTile,woodTile);
    for(let k=0;k<12;k++)box(-1.319+j*.982+k*.081,-1.865,.17,.015,.025,1.912,38);
  }
  // Potted olive tree with clustered leaves casting into the corner.
  rod(-1.367,1.093,-.793,-1.367,1.093,-.438,.123,27,.176,32);
  tube(-1.367,1.093,-.44,.179,.033,27,2,32);
  tube(-1.367,1.093,-.423,.164,.011,9);
  rod(-1.37,1.094,-.42,-1.341,1.114,.28,.024,38,.012);
  for(let i=0;i<20;i++){
    const a=2.4*i,x=-1.36+.227*cos(a),y=1.1+.241*sin(a),z=-.083+.042*i;
    rod(-1.35,1.1,.2*z,x,y,z,.009,38,.003);
    for(let k=0;k<10;k++){
      const dx=.089*sin(4*k+a),dy=.077*cos(3*k+a),h=z+.1*sin(k*5+a);
      rod(x,y,z,x+dx,y+dy,h,.003,30);
      rod(x+dx,y+dy,h,x+dx*1.45,y+dy*1.45,h+.077,.022,k%3?30:34,.001,6);
    }
  }

  // Contiguous geometry buffers shared by shadow, depth and colour passes.
  let N=0,T=0;
  for(const p of parts){p.start=N;N+=p.v.length/3;T+=p.t.length}
  const world=new Float32Array(3*N),normal=new Float32Array(3*N),indices=new Uint32Array(T);
  const groups=new Uint8Array(N),materials=new Uint8Array(N),projected=new Float32Array(N*3);
  let offset=0;
  for(const [i,p] of parts.entries()){
    groups.fill(i<armEnd?1:p.project!==undefined?8+p.project:i<taskEnd?3:i<suspensionStart?6:i<switchStart?0:i<sensorStart?2:i<benchEnd?7:0,p.start,p.start+p.v.length/3);
    materials.fill(p.m,p.start,p.start+p.v.length/3);
    for(const index of p.t)indices[offset++]=3*(p.start+index);
    if(p.id<0){world.set(p.v,p.start*3);normal.set(p.n,p.start*3)}
  }
  const active=parts.filter(p=>p.id>=0||p.project!==undefined);
  function pose(step,show,rest,cycle){
    if(cycle){
      for(const item of cycle.items){
        const {id,x:X,y:Y}=item,Z=.0015+(item.z||0);
        const [x,y,z]=layout[id];
        const {scale,c,b}=item, R=item.rotation||[c,-b,0,b,c,0,0,0,1];
        for(const p of resting[id]){
          for(let k=0;k<p.v.length;k+=3){
            const j=(p.source||p).start*3+k;
            const dx=p.v[k]-(id===3?0:x),dy=p.v[k+1]-(id===3?0:y);
            const dz=p.v[k+2]+(id===3?z:0);
            world[j]=X+scale*(R[0]*dx+R[1]*dy+R[2]*dz);
            world[j+1]=Y+scale*(R[3]*dx+R[4]*dy+R[5]*dz);
            world[j+2]=Z+scale*(R[6]*dx+R[7]*dy+R[8]*dz);
            for(let a=0;a<3;a++)normal[j+a]=R[3*a]*p.n[k]+R[3*a+1]*p.n[k+1]+R[3*a+2]*p.n[k+2];
          }
        }
      }
    }

    const arm=cycle?cycle.arm:show>=0?dance[show]:rest>=0?idle[rest]:frames[step];
    for(const p of active){
      if(cycle&&p.project!==undefined)continue;
      const ix=p.project,flying=ix!==undefined&&show>=lead;
      if(!flying&&p.id<0){world.set(p.v,p.start*3);normal.set(p.n,p.start*3);continue}
      const frame=flying?sweep[min(show-lead,sweep.length-1)]:p.id===11?frames[step]:arm;
      const b=(flying?ix:p.id)*12,v=p.v,n=p.n;
      const [X,Y,Z]=flying&&ix!==3?layout[ix]:[0,0,0];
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
  function raster(shade){
    const w=shade?shadowW:W,h=shade?shadowW:H,target=shade?shadow:zbuf;
    target.fill(shade?-4:0);
    if(!shade)mask.fill(0);
    const p=projected;
    for(let i=0;i<T;i+=3){
      const a=indices[i],b=indices[i+1],c=indices[i+2];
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
          ids[k]=materials[a/3];mask[k]=groups[a/3];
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
    const keyframe=cycle?-2-cycle.time:show>=0?500+show:rest>=0?200+rest:step;
    if(lastStep!==keyframe||lastAngle!==stopAngle){
      if(lastStep!==keyframe){
        drive(cycle?cycle.belt:beltTime*track.length);
        pose(step,show,rest,cycle);
        lastStep=keyframe;
      }
      if(lastAngle!==stopAngle)swingSwitch(stopAngle);
      shadows();
    }
    const phase=(show-beat)*PI/20,stage=sat((show-clear)/(beat-clear))*sat((dance.length-2-show)/20);
    const swing=sin(phase),cross=cos(phase*.5),pulse=.5+.5*cos(phase*2);
    if(width!==W||height!==H){
      W=width;H=height;
      zbuf=new Float32Array(W*H);ids=new Uint8Array(W*H);mask=new Uint8Array(W*H);
      nx=new Float32Array(W*H);ny=new Float32Array(W*H);nz=new Float32Array(W*H);
    }
    const s=sin(yaw),c=cos(yaw),sp=sin(pitch),cp=cos(pitch),f=H*(eye?2.6:1.43);
    const [eyeX,eyeY,eyeZ]=eye||[.235+dist*s*cp,-.037-dist*c*cp,.224+dist*sp];
    for(let i=0;i<world.length;i+=3){
      const x=world[i]-eyeX,y=world[i+1]-eyeY,z=world[i+2]-eyeZ;
      const b=c*y-s*x,t=1/(b*cp-sp*z);
      projected[i]=W/2+(c*x+s*y)*t*f;
      projected[i+1]=H/2-(sp*b+cp*z)*t*f;
      projected[i+2]=t;
    }
    raster(false);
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
        if(m===walnut){
          ao*=1-.86*bell(9*x)*bell(9*(y-(cycle?cycle.arm[7]:dance[0][7])));
          ao*=1-.64*bell((x+.196)*19)*bell((y-.071)*19);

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
        if(mask[k]===0){
          const texture=roomTextures[m];
          let rect,U,V,light=1;
          if(!inv||m===13){
            // Analytic room shell, including the floor when a near-plane edge clips.
            const tx=((dx>0?2.32:-1.9)-eyeX)/dx,ty=((dy>0?2.102:-2.05)-eyeY)/dy;
            const tz=((dz>0?2.15:-.796)-eyeZ)/dz;
            const r=min(tx,ty,tz),X=eyeX+dx*r,Y=eyeY+dy*r,Z=eyeZ+dz*r;
            if(r===tz&&dz<0){
              rect=[23,609,1348,1143];U=sat((X+1.9)/4.22);V=sat((2.102-Y)/4.152);
              const cast=X+.34*Y,frame=abs((Y+.46*X)*1.53-round((Y+.46*X)*1.53));
              const glow=sat((1.15-cast)*2)*sat((frame-.021)*18);
              light=(.77+.54*glow)*(1-.59*bell((X-.28)*1.86)*bell(Y*2.3));
              light*=1-.83*bell((X+1.367)*6.9)*bell((Y-1.093)*6.9);
              light*=1-.38*bell((X+1.04)*3.2)*bell((Y-.95)*4.5);
              light*=.69+.31*sat(min(1.39-Y,X+1.89,1.81-X,Y+1.86)*3.4);
            }else{
              rect=plaster;U=.5+.44*sin(4*X+4*Y);V=.5+.47*sin(3*Z);
              light=.86+.16*sat(Z+.45)-.17*sat(X-.72);
            }
          }else if(texture){
            const t=texture,topFace=abs(h)>.6,sideFace=abs(t.axis?b:a)>.6;
            U=sat(.5+(t.axis?-(y-t.y)/t.d:(x-t.x)/t.w));
            V=sat(.5-(z-t.z)/t.h);
            if(topFace){rect=t.top;V=sat(.5-(y-t.y)/t.d);U=sat(.5+(x-t.x)/t.w);light=1.02+.11*sat(-x)}
            else if(sideFace){rect=t.side;U=sat(.5+(t.axis?(x-t.x)/t.w:(y-t.y)/t.d));light=.76-.14*a}
            else{rect=t.rect;light=(t.x< -1.8?1.26:.98)-.15*sat(x-.4)}
            light*=.82+.18*sat((z+.79)*6);
            if(y>1.3&&z>.045)light+=.23*bell((x+.2)*6)*bell((z-.14)*4);
          }
          if(texture&&y>1.3&&z<.05){
            light*=.76+.2*sat(-x*.65+.4)+.08*sat(h);
            if(z<-.018)light*=.73+.27*sat((-z-.018)*12);
            if(h>.8&&z>0)for(const [u,w] of equipment)
              light*=1-.61*bell((x-u)/(w*.56))*bell((y-1.638)*9);
          }
          if(rect){
            const index=round(rect[1]+V*(rect[3]-rect[1]))*4124+3*round(rect[0]+U*(rect[2]-rect[0]));
            red=texels.charCodeAt(index+2)*light;
            green=texels.charCodeAt(index+1)*light;
            blue=texels.charCodeAt(index)*light;
          }
        }
        if(m===walnut){
          const plank=floor((y+.395)*6/.79),bias=hash(plank+13);
          const band=(h>.75?y:z)+.005*sin(8*x+16*y)+.003*sin(17*x+23*y)+.004*noise(8*x+plank);
          const grainline=band*225+1.7*noise(band*48+x*3)+bias*24;
          const streak=noise(grainline)*.17+noise(grainline*4)*.105+.06*sin(grainline*.62);
          const finish=.802+streak+.165*bias+.026*sin(2300*band)+.02*grain;
          const glow=bell((x-.53)*3)*bell((y-.3)*5)*32;
          red=red*finish+glow;green=green*finish+glow*.64;blue=blue*finish+glow*.34;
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
  return render;
}


