// SI units. The belt translates by one position per transfer.
function createTrack(){
  const count=170,spacing=.01471,length=count*spacing,r=.118;
  const straight=length/2-Math.PI*r,right=.246+straight/2;
  function at(distance){
    const u=((distance%length)+length)%length;
    const sign=u<length/2?1:-1,s=sign===1?u:u-length/2;
    const a=Math.max(0,s-straight)/r,c=Math.cos(a),b=Math.sin(a);
    return {x:.246+sign*(straight/2-Math.min(s,straight)-r*b),
            y:-.188+sign*r*c,tx:-sign*c,ty:-sign*b};
  }
  return {at,count,spacing,length,right,straight};
}
function scanCamera(){
  return {yaw:Math.PI,pitch:1.088,dist:1,eye:[.246,.107,.846]};
}
function createBeltPolicy(cell){
  const track=createTrack(), order=[3,0,2,4,6,11,14,15,1,9,12,5,13,8,10,7];
  const period=460,total=period*order.length;
  const pitch=track.length/(order.length+1), center=(track.length+track.straight)/2;
  const smooth=v=>v<=0?0:v>=1?1:v*v*v*(10+v*(-15+6*v));
  const locals=cell.joints;
  function arm(u,side,opening,blend){
    const duration=cell.paths[0].length;
    const phase=(side?1-u:u)*duration,j=Math.floor(phase),f=phase-j;
    const val=(p,i)=>p[j%duration][i]*(1-f)+p[(j+1)%duration][i]*f;
    const q=cell.paths[0][0].map((_,i)=>val(cell.paths[0],i)*(1-blend)+val(cell.paths[1],i)*blend);
    if(side){q[0]*=-1;q[2]*=-1;q[4]*=-1;q[6]=Math.PI/2-q[6]}
    const a=new Float64Array(132);
    a.set([0,1,0,.246+(side?.242:-.242), -1,0,0,.22, 0,0,1,.152]);
    for(let i=1;i<11;i++){
      const m=locals[i],off=i*12,parent=12*Math.min(8,i-1);
      const c=Math.cos(q[i-1]||0),s=Math.sin(q[i-1]||0);
      for(let j=0;j<3;j++){
        const k=parent+4*j,d=off+4*j;
        const dot=l=>a[k]*m[l]+a[k+1]*m[4+l]+a[k+2]*m[8+l];
        const x=dot(0),y=dot(1);
        a[d]=c*x+s*y;a[d+1]=c*y-s*x;a[d+2]=dot(2);
        a[d+3]=a[k+3]+dot(3)+(i>=9?opening*y:0);
      }
    }
    return a;
  }
  function sample(time,blend=0){
    const t=((time%total)+total)%total,epoch=Math.floor(t/period),u=t/period-epoch;
    const carrying=u>=.18&&u<.82;
    const width=cell.catalog[order[epoch]].depth;
    const opening=.04-(.04-width/2-.002)*(smooth((u-.13)/.05)-smooth((u-.82)/.05));
    const left=arm(u,0,opening,blend),right=arm(u,1,opening,blend);
    const source=center+(u-1)*pitch, dest=source+pitch;
    // The item that filled the gap becomes the tail of the queue after wrap.
    const items=order.map((_,j)=>{
      const id=order[(epoch+j)%order.length],slot=j?source-j*pitch:u<.82?source:dest;
      const {x,y,tx,ty}=track.at(slot);
      return {id,x,y,c:tx,b:ty,z:0,scale:cell.catalog[id].scale};
    });
    if(carrying){
      // Coupled grips. Derive the load from both actual wrist frames.
      items[0].x=(left[99]+right[99])/2;
      items[0].z=Math.max(0,(left[107]+right[107])/2-.105-.0335);
    }
    const stage=u<.13?'Approach':u<.18?'Grip':u<.35?'Lift':u<.65?'Transfer':u<.82?'Lower':u<.87?'Release':'Return';
    return {time:t,items,belt:t*pitch/period,arm:left,partner:right,id:carrying?items[0].id:-1,stage,
      marker:track.at(u<.82?dest:source),n:0,blend};
  }
  return {sample,total,period};
}
