// Offline virtual Panda. All distances are in metres. No hardware interface.
// Closed centreline shared by the renderer, contact planner and moving loads.
function createTrack(){
  const count=128,spacing=.01471,length=count*spacing,r=.078;
  const straight=length/2-Math.PI*r,right=.246+straight/2;
  function at(distance){
    const u=((distance%length)+length)%length;
    const sign=u<length/2?1:-1,s=sign===1?u:u-length/2;
    const a=Math.max(0,s-straight)/r,c=Math.cos(a),b=Math.sin(a);
    return {x:.246+sign*(straight/2-Math.min(s,straight)-r*b),
            y:-.228+sign*r*c,tx:-sign*c,ty:-sign*b};
  }
  return {at,count,spacing,length,right};
}
// Optical centre just beyond the front glass, in the tripod model's frame.
function scanCamera(){
  const {sin,cos,PI}=Math,pitch=.52,a=.55,dist=.39;
  const y=.004*sin(pitch)-.047*cos(pitch);
  const eye=[.655+.024*cos(a)+y*sin(a),.219-.024*sin(a)+y*cos(a),
             .410+.004*cos(pitch)-.047*sin(pitch)];
  const focus=[eye[0]-dist*sin(a)*cos(pitch),eye[1]-dist*cos(a)*cos(pitch),eye[2]-dist*sin(pitch)];
  return {eye,focus,yaw:PI-a,pitch,dist};
}
function createBeltPolicy(cell){
  const {sin,cos,atan2,hypot,PI,acos,min,max}=Math;
  const {at,length,right}=createTrack(),pitch=length/cell.locations.length;
  // Stable orientations and bilateral candidates selected by full-contact trials.
  const custom={0:[.16,0,0,.018,.021,.95],1:[-.18,0,0,.011,.029,.95],11:[1.57,0,0,.010,.026,.95]};
  const order=cell.locations.map((_,i)=>i).sort((a,b)=>{
    const [x,y]=cell.locations[a],[u,v]=cell.locations[b];
    return v-y||(y<-.23?x-u:u-x);
  });
  const scanStart=70,scanEnd=254,place=scanEnd+46,period=place+24,total=period*order.length;
  const {focus}=scanCamera();
  function observe(t){
    return order.map((id,j)=>{
      const s=right-.502+(j-order.indexOf(3)+t/period)*pitch;
      const {x,y,tx,ty}=at(s);
      return {id,x,y,s,c:-tx,b:-ty,...cell.props[id],scale:cell.catalog[id].scale};
    });
  }
  // In the belt frame, predict both jaw contacts and reject paths that
  // run out of straight rail or exceed the simulated contact force.
  function decide(items,velocity=pitch/period){
    let best=null;
    for(const item of items){
      const {id,x,y,g,mu}=item;
      const intercept=x-velocity*24,drop=x-velocity*place;
      if(Math.abs(y+.15)>.002||intercept<.406||intercept>.579||drop<.335||mu<=0)continue;
      const grasp=custom[id]||cell.catalog[id].grasps[({3:3,7:2})[id]??0];
      if(!grasp)continue;
      const [a,dx,dy,z,w,normal]=grasp;
      if(!(
        w<.038&&z>.0095&&normal>.72&&Math.abs(dx)<.018&&Math.abs(dy)<.018))continue;
      const force=g*.001*(9.81+2.4)*1.6/(2*mu*grasp[5]);
      if(force>8||items.some(o=>o.id!==id&&hypot(x-o.x,y-o.y)<.105))continue;
      const cost=hypot(intercept-.464,y+.15)+.002*force;
      if(!best||cost<best.cost)best={id,cost,force,intercept,drop,grasp};
    }
    return best;
  }
  // A* on a 25 mm workspace lattice. Inflate obstacles for the palm and load.
  function route(start,end,items,skip){
    const grid=p=>p.map(x=>Math.round(x*40)),dest=grid(end);
    const key=v=>v.join(','),dist=(a,b)=>hypot(...a.map((x,i)=>x-b[i]));
    const free=([x,y,z])=>x>=.235&&x<.568&&y>=-.221&&y<=.149&&z>.055&&z<.31&&
      hypot(x-.655,y-.219)>.192&&hypot(x,y-mountY)>.29&&
      !items.some(o=>o.id!==skip&&z<.131&&hypot(o.x-x,o.y-y)<.109);
    const clear=(a,b)=>{
      const n=Math.ceil(dist(a,b)*100);
      for(let j=1;j<=n;j++)if(!free(a.map((x,i)=>x+(b[i]-x)*j/n)))return false;
      return true;
    };
    let queue=[{v:grid(start),g:0,f:0}],seen=new Map();
    while(queue.length){
      queue.sort((a,b)=>b.f-a.f);
      let cur=queue.pop();
      if(seen.get(key(cur.v))<cur.g)continue;
      if(key(cur.v)===key(dest)){
        const raw=[end];
        while(cur.prev){cur=cur.prev;raw.unshift(cur.v.map(x=>x/40))}
        raw[0]=start;
        const result=[start];
        for(let k=0;k<raw.length-1;){
          let n=raw.length-1;
          while(n>k&&!clear(raw[k],raw[n]))n--;
          if(n===k)return null;
          result.push(raw[n]);k=n;
        }
        return result;
      }
      for(let j=0;j<3;j++)for(let sign of [-1,1]){
        const v=cur.v.slice();v[j]+=sign;
        const g=cur.g+1,k=key(v);
        if((seen.get(k)??Infinity)<=g||!free(v.map(x=>x/40)))continue;
        seen.set(k,g);queue.push({v,g,f:g+dist(v,dest),prev:cur});
      }
    }
    return null;
  }
  // Closed-form radial inverse kinematics, then FK using the model's link transforms.
  const mountY=.18,locals=cell.joints;
  function arm(target,grip,angle=0,tilt=0){
    const q=solve(target,angle,tilt,mountY);
    if(tilt>0){
      const goal=forward(solve(target,angle,tilt,0),grip,0);
      // Match the recorded wrist frame during oblique contact. The columns
      // are the translation and rotation caused by each virtual joint.
      for(let pass=0;pass<3;pass++){
        const f=forward(q,grip),r=[0,4,8];
        const diff=r.map(k=>goal[99+k]-f[99+k]);
        for(let j=0;j<3;j++){
          const a=96+r[(j+1)%3],b=96+r[(j+2)%3];
          diff.push(.5*[0,1,2].reduce((v,i)=>v+f[a+i]*goal[b+i]-f[b+i]*goal[a+i],0));
        }
        if(Math.hypot(...diff)<1e-8)return f;
        const cols=Array.from({length:7},(_,i)=>{
          const k=12*(i+1),[a,b,c]=r.map(j=>f[k+2+j]);
          const [x,y,z]=r.map(j=>f[99+j]-f[k+3+j]);
          return [b*z-c*y,c*x-a*z,a*y-b*x,a,b,c];
        });
        const M=diff.map((v,i)=>[...diff.map((_,j)=>cols.reduce((sum,C)=>sum+C[i]*C[j],i===j?1e-7:0)),v]);
        for(let i=0;i<6;i++){
          const d=M[i][i];
          for(let j=i;j<=6;j++)M[i][j]/=d;
          for(let k=0;k<6;k++)if(k!==i){
            const w=M[k][i];
            for(let j=i;j<=6;j++)M[k][j]-=w*M[i][j];
          }
        }
        cols.forEach((C,i)=>q[i+1]+=C.reduce((sum,v,j)=>sum+v*M[j][6],0));
      }
    }
    return forward(q,grip);
  }
  function solve([x,y,z],angle,tilt,origin){
    y-=origin;
    const rollPath=origin?rearRoll:originalRoll;
    const r=hypot(x,y)-.088,h=z+.210-.333;
    const a=hypot(.316,.0825),b=hypot(.384,.0825);
    const delta=acos(max(-1,min(1,(r*r+h*h-a*a-b*b)/(2*a*b))));
    const theta=atan2(r,h)-atan2(b*sin(delta),a+b*cos(delta));
    const shoulder=theta-atan2(.0825,.316),elbow=theta+delta+atan2(.0825,.384);
    const yaw=atan2(y,x),q=[0,yaw,shoulder,0,shoulder-elbow,0,elbow,yaw-PI/4-angle];
    if(tilt>0){
      const k=tilt*(rollPath.length-1),i=min(rollPath.length-2,Math.floor(k));
      const offset=mix(rollPath[i],rollPath[i+1],k-i);
      for(let j=0;j<6;j++)q[j+1]=offset[j]+(1-tilt)*(q[j+1]-rollPath[0][j]);
      if(origin)q[7]+=offset[6];
    }
    return q;
  }
  function forward(q,grip,origin=mountY){
    const out=new Float64Array(132);
    out[7]=origin;
    for(let i=0;i<11;i++){
      const m=locals[i],off=i*12,parent=12*min(8,i-1);
      const c=cos(q[i]||0),s=sin(q[i]||0);
      for(let j=0;j<3;j++){
        const k=parent+4*j,d=off+4*j;
        if(!i){out[d+j]=1;continue}
        const dot=l=>out[k]*m[l]+out[k+1]*m[4+l]+out[k+2]*m[8+l];
        const u=dot(0),v=dot(1);
        out[d]=c*u+s*v;out[d+1]=c*v-s*u;out[d+2]=dot(2);
        out[d+3]=out[k+3]+dot(3)+(i>=9?grip*v:0);
      }
    }
    return out;
  }
  const smooth=x=>x<=0?0:x>=1?1:x*x*x*(10+x*(6*x-15));
  const mix=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
  function along(path,t){
    const u=smooth(t)*(path.length-1),i=min(path.length-2,Math.floor(u));
    return mix(path[i],path[i+1],smooth(u-i));
  }
  // Offline least-squares IK at 9 degree intervals. Joints 1–6 keep the
  // contact centre on the lens axis while the tool sweeps from down to
  // 108 degrees toward the camera. Joint 7 remains free for the side scan.
  const originalRoll=[[-0.2361407, 0.0331395, -0.0001404, -2.4057417, 7.2e-06, 2.4385987],
    [-0.252343, 0.0157506, -0.0103448, -2.4444672, 0.2464511, 2.5042767],
    [-0.2657351, 0.0093122, -0.0200095, -2.4628702, 0.5200154, 2.5198725],
    [-0.2830905, 0.0123511, -0.0331044, -2.4649009, 0.7802684, 2.4838078],
    [-0.3077048, 0.0242895, -0.0510459, -2.4593911, 0.9987461, 2.4047257],
    [-0.3387833, 0.046082, -0.0716061, -2.452337, 1.1703727, 2.2943075],
    [-0.3743835, 0.0792803, -0.0909679, -2.4451096, 1.3025009, 2.1624909],
    [-0.4128757, 0.1248633, -0.1053502, -2.4366617, 1.4047751, 2.0168721],
    [-0.4530681, 0.1827085, -0.1116297, -2.4253551, 1.4853, 1.8634474],
    [-0.4938865, 0.2515949, -0.1076946, -2.4097388, 1.5499874, 1.7072558],
    [-0.5341453, 0.3295172, -0.0926238, -2.3887566, 1.6028778, 1.5526037],
    [-0.572484, 0.4141314, -0.0666602, -2.3617422, 1.6466563, 1.4029709],
    [-0.6074681, 0.5031589, -0.0309312, -2.3283514, 1.6831373, 1.2608442]];
  // Offline poses for the 180 mm rear offset, followed by the original dance.
  const rearRoll=[[-0.5524851,0.21301279,-0.00039465,-2.15792886,-0.00000648,2.37067318,0.00005883],
    [-0.59896,0.21186706,0.01356917,-2.16292296,0.22171136,2.37147978,0.02910167],
    [-0.6423577,0.21977586,0.0222162,-2.1546017,0.4338747,2.33304702,0.09203838],
    [-0.68545024,0.23643711,0.02582422,-2.13740537,0.62117548,2.26228227,0.17000062],
    [-0.73024059,0.26187509,0.02726923,-2.11556861,0.77890685,2.16820084,0.24327056],
    [-0.77688072,0.29610108,0.02948094,-2.09170549,0.90953038,2.05910809,0.30404573],
    [-0.82449855,0.33886678,0.03470863,-2.06700154,1.01800965,1.9415936,0.35289987],
    [-0.87191946,0.38956873,0.04449943,-2.04189016,1.10927491,1.82062843,0.39292477],
    [-0.91795435,0.44731074,0.05976729,-2.01651544,1.18740692,1.69986808,0.4270619],
    [-0.96149891,0.51103196,0.08089509,-1.99094935,1.25557282,1.58190769,0.45746743],
    [-1.0015814,0.57963282,0.10786909,-1.96526191,1.31618634,1.46847676,0.48557398],
    [-1.03739207,0.65206434,0.14042845,-1.93952742,1.37109089,1.3606056,0.51228021],
    [-1.06829406,0.72737665,0.1782017,-1.91380461,1.42170899,1.25878215,0.53810344]];
  const sweepJoints=[[-0.5484445,0.3105848,-0.0524274,-2.0176828,0.0081253,2.3393596,-1.3819627],
    [-0.5517738,0.3198311,-0.0493524,-1.9922718,0.025572,2.3219464,-1.3762532],
    [-0.5458049,0.3343419,-0.0513377,-1.9456539,0.0457144,2.312729,-1.3173993],
    [-0.5357761,0.3589994,-0.0558609,-1.8737131,0.0733103,2.298941,-1.2235072],
    [-0.5226483,0.3972813,-0.0633156,-1.7798761,0.105042,2.2801938,-1.1007622],
    [-0.5069037,0.4534017,-0.0741545,-1.6678591,0.1371123,2.2570555,-0.9546948],
    [-0.48911,0.5309537,-0.0884427,-1.5413402,0.1664515,2.2303575,-0.7913111],
    [-0.4703028,0.6314646,-0.1056886,-1.4040376,0.1909961,2.2010871,-0.6173637],
    [-0.4521395,0.7532845,-0.124782,-1.2597335,0.2096499,2.1702167,-0.4402957],
    [-0.4366529,0.8913113,-0.144246,-1.1121997,0.2220195,2.1386427,-0.2679129],
    [-0.4256333,1.0371563,-0.1625382,-0.9654062,0.2282749,2.107274,-0.1081212],
    [-0.4201059,1.1796293,-0.1782913,-0.8245844,0.2291555,2.0777879,0.031175],
    [-0.4195831,1.3038671,-0.1901911,-0.7003676,0.2261223,2.0539262,0.1417913],
    [-0.4218652,1.3919096,-0.1970059,-0.6098896,0.2211806,2.0389542,0.2152901],
    [-0.4253242,1.432102,-0.1977229,-0.5610408,0.216178,2.0262831,0.244474],
    [-0.3984154,1.1834403,-0.204022,-1.0174883,0.2263649,2.1517468,0.1795289],
    [-0.3892977,1.007865,-0.2077593,-1.3613026,0.2410101,2.3268919,0.1158107],
    [-0.3974846,0.8871861,-0.2092875,-1.6009232,0.2531315,2.451093,0.0578651],
    [-0.4165763,0.7910579,-0.2094665,-1.7934753,0.2641051,2.5497592,0.0003991],
    [-0.4451843,0.7094347,-0.2080739,-1.9587953,0.2748591,2.6352379,-0.0593357],
    [-0.4836869,0.6383194,-0.2046098,-2.104823,0.2856229,2.7121553,-0.122973],
    [-0.5333853,0.5758105,-0.1982801,-2.2353461,0.2961406,2.7826036,-0.1915944],
    [-0.6124612,0.5179264,-0.1885638,-2.3589243,0.3045573,2.850945,-0.2817343],
    [-0.6911112,0.4721672,-0.1930201,-2.4529502,0.3260137,2.8806915,-0.3925752],
    [-0.7962982,0.4336212,-0.1838414,-2.53955,0.3398385,2.9294833,-0.5092371],
    [-0.9247875,0.4040182,-0.1680519,-2.6079143,0.3412947,2.9710647,-0.6288229],
    [-1.0707894,0.3843687,-0.1461749,-2.6547169,0.3702845,3.0026781,-0.786032],
    [-1.2195214,0.3745099,-0.1312229,-2.679186,0.3977913,3.0208532,-0.9496495],
    [-1.3768129,0.3715159,-0.1267172,-2.6872969,0.4182954,3.0275299,-1.1235785],
    [-1.5230042,0.3796986,-0.1363536,-2.6677801,0.4281415,3.0157106,-1.2878897],
    [-1.6486155,0.3998311,-0.1609745,-2.6209751,0.4348919,2.985969,-1.4407886],
    [-1.7468863,0.4332172,-0.2007949,-2.5478761,0.4449763,2.9389113,-1.5805485],
    [-1.8255587,0.4803435,-0.2471766,-2.4507141,0.4571934,2.8774852,-1.7036263],
    [-1.7976106,0.5255304,-0.244953,-2.3594879,0.4553597,2.8503071,-1.6647712],
    [-1.7602309,0.5780263,-0.2602652,-2.2511736,0.4375543,2.7912476,-1.6091764],
    [-1.7296713,0.6358107,-0.2738261,-2.1339357,0.4202577,2.7273371,-1.5554813],
    [-1.6104013,0.5738735,-0.2601022,-2.2566994,0.4373128,2.7852389,-1.4606173],
    [-1.451022,0.5339812,-0.273268,-2.338333,0.4805294,2.8062069,-1.3647993],
    [-1.2861172,0.5084603,-0.2787848,-2.3957666,0.5252302,2.8364859,-1.2556494],
    [-1.1120467,0.5005301,-0.2899063,-2.4175279,0.5644169,2.8476104,-1.1322398],
    [-0.9280864,0.5117285,-0.3152733,-2.4022242,0.5952334,2.8349639,-0.9977205],
    [-0.7850975,0.5330485,-0.3123843,-2.3642623,0.5866323,2.8371115,-0.8383332],
    [-0.6490481,0.5736466,-0.3254558,-2.2827746,0.5604824,2.7927472,-0.6745125],
    [-0.5321463,0.6319284,-0.3396941,-2.1665181,0.5307892,2.7291181,-0.5192201],
    [-0.4400419,0.7077001,-0.3501408,-2.0158292,0.5021051,2.6500606,-0.3768258],
    [-0.3737682,0.8025024,-0.3558999,-1.8274626,0.4755135,2.5557839,-0.2463692],
    [-0.3336355,0.9213567,-0.3574349,-1.5913303,0.4505508,2.4435282,-0.1239319],
    [-0.323129,1.0787051,-0.3553636,-1.2792515,0.4257912,2.3051166,-0.0023672],
    [-0.359381,1.3242356,-0.348294,-0.8008536,0.3977349,2.1350331,0.1342304],
    [-0.3817352,1.3587814,-0.3475963,-0.7010969,0.3874519,2.0493608,0.1411271],
    [-0.3921351,1.324437,-0.3411524,-0.6965273,0.3866583,2.0082908,0.0997861],
    [-0.3961785,1.2393365,-0.3311614,-0.7563775,0.389093,1.9894025,0.0222014],
    [-0.391234,1.1056815,-0.3184722,-0.8853445,0.3902788,2.0016712,-0.0848341],
    [-0.383125,0.9459543,-0.3026642,-1.0472971,0.3837424,2.0288474,-0.2079463],
    [-0.3769035,0.7788632,-0.2845244,-1.2147819,0.3667544,2.0566864,-0.3378792],
    [-0.371782,0.612688,-0.2660566,-1.381438,0.3394817,2.0824534,-0.4691052],
    [-0.365704,0.4531129,-0.2488768,-1.5447271,0.3026378,2.1060833,-0.5967763],
    [-0.3581725,0.3047705,-0.2325066,-1.7018572,0.2567463,2.1270564,-0.7159827],
    [-0.3516433,0.1712115,-0.2139492,-1.8497394,0.2035974,2.1440773,-0.8228732],
    [-0.3501323,0.0549895,-0.1896487,-1.9853696,0.1478932,2.1555951,-0.9161464],
    [-0.3557844,-0.0425198,-0.1585267,-2.1060599,0.0962559,2.1608599,-0.9970361],
    [-0.3670038,-0.1213978,-0.1231478,-2.2095593,0.0541102,2.1606334,-1.0670015],
    [-0.3799291,-0.1826816,-0.0883146,-2.2939123,0.023582,2.1567894,-1.1258173],
    [-0.3909714,-0.2273584,-0.0589847,-2.3571524,0.0039641,2.1516537,-1.171446],
    [-0.3981333,-0.2554373,-0.0391955,-2.3970431,-0.0066597,2.1473796,-1.2009983],
    [-0.4178415,-0.2653296,-0.0154834,-2.4110277,-0.0048411,2.1457255,-1.2155521]];
  if(cell.dance[0][7]!==mountY)cell.dance=cell.dance.map((frame,i)=>{
    if(i<sweepJoints.length){
      const opening=hypot(...[111,115,119].map(k=>frame[k]-frame[k+12]))/2;
      return forward([0,...sweepJoints[i]],opening);
    }
    const shifted=frame.slice();
    for(let j=7;j<132;j+=12)shifted[j]+=mountY;
    return shifted;
  });
  const plans=new Map();
  function sample(time,reference=false){
    const t=time%period,start=time-t,items=observe(time),home=[.434,-.15,.208];
    if(!plans.has(start)){
      const candidate=decide(observe(start));
      if(candidate){
        const {id,intercept,drop}=candidate;
        const inspect=focus.slice();
        inspect[2]+=candidate.grasp[3]-cell.props[id].mm[2]*cell.catalog[id].scale*.0005;
        const away=route([intercept-.012,-.15,.165],inspect,observe(start+35),id);
        const back=route(inspect,[drop+.012,-.15,.165],observe(start+place-11),id);
        const [angle,dx,dy,z,gap]=candidate.grasp;
        const hit=observe(start+24).find(o=>o.id===id);
        const tip=arm([intercept+dx,hit.y+dy,z+.0015],gap,angle);
        const contact=[9,10].every((link,j)=>{
          const b=12*link,sign=j===0?1:-1;
          return hypot(tip[b+3]-hit.x-dx-sign*gap*cos(angle),
                       tip[b+7]-hit.y-dy-sign*gap*sin(angle))<.0005&&
            Math.abs(tip[b+11]-.0446-.0015-z)<.0005;
        });
        plans.set(start,away&&back&&contact?{...candidate,away,back}:null);
      }else plans.set(start,null);
    }
    const p=plans.get(start),base={time,items,belt:time*pitch/period,n:0,id:-1};
    if(!p)return {...base,arm:arm(home,.04),stage:'Track'};
    const [angle,dx,dy,z,gap]=p.grasp;
    const item=items.find(o=>o.id===p.id),target=[item.x+dx,item.y+dy,z+.0015];
    const close=smooth((t-17)/7)-smooth((t-place)/7);
    const jaw=.04-(.04-gap)*close;
    let tcp,stage;
    if(t<24){tcp=mix(home,target,smooth(t/17));stage='Intercept'}
    else if(t<35){tcp=mix(target,p.away[0],smooth((t-24)/11));stage='Lift'}
    else if(t<scanStart){tcp=along(p.away,(t-35)/(scanStart-35));stage='Align'}
    else if(t<=scanEnd){tcp=p.away.at(-1);stage='Scan'}
    else if(t<place-11){tcp=along(p.back,(t-scanEnd)/(place-11-scanEnd));stage='Return'}
    else if(t<place){tcp=mix(p.back.at(-1),target,smooth((t-place+11)/11));stage='Place'}
    else{tcp=mix(target,home,smooth((t-place-7)/17));stage='Release'}

    // Sweep joint 7 within its stops. Approach and depart with the load
    // clear of the belt. Ease through the endpoints at constant mid-scan speed.
    const mid=(scanStart+scanEnd)/2;
    const tilt=smooth((t-mid+50)/40)-smooth((t-mid-10)/40);
    if(tilt>0)stage=tilt>.96?'Underside':'Tilt';
    // Slow the axial turn over the tilt, keeping a small roll under the lens.
    const dt=t-mid;
    const half=max(0,min(1,(Math.abs(dt)-50)/42));
    const u=.5+Math.sign(dt)*(.06*min(1,Math.abs(dt)/50)+.44*half),r=.12;
    const progress=(u<r?u*u/(2*r):u>1-r?1-r-(1-u)**2/(2*r):u-r/2)/(1-r);
    const blend=smooth((t-33)/(scanStart-33))-smooth((t-scanEnd)/(place-9-scanEnd));
    const scanAngle=atan2(tcp[1],tcp[0])-PI/4+2.72*(1-2*progress);
    const spin=blend*(scanAngle-angle),c=cos(spin),b=sin(spin);
    const wrist=angle*(smooth(t/16)-smooth((t-place-8)/16))+spin;
    // Compensate off-centre grasp points to keep the model on the optical axis.
    const ox=c*dx-b*dy,oy=b*dx+c*dy;
    tcp=[tcp[0]+blend*ox,tcp[1]+blend*oy,tcp[2]];
    const fk=arm(tcp,jaw,wrist,tilt);
    // The ideal frame is used only as a slip gauge by the solver.
    // Displayed poses come exclusively from the free body and the two sliders.
    const grasp=t>=24&&t<=place;
    if(!reference){
      const trial=cell.trial?.start===start?cell.trial:null;
      const trace=trial?.trace||cell.traces[p.id];
      const [left,right,x,y,h,w,i,j,k]=trace[Math.min(t,trace.length-1)];
      item.x=x;item.y=y;item.z=h-.0015;
      item.rotation=[1-2*(j*j+k*k),2*(i*j-k*w),2*(i*k+j*w),
        2*(i*j+k*w),1-2*(i*i+k*k),2*(j*k-i*w),
        2*(i*k-j*w),2*(j*k+i*w),1-2*(i*i+j*j)];
      for(let r=0;r<3;r++){
        fk[111+4*r]+=(left-jaw)*fk[97+4*r];
        fk[123+4*r]-=(right-jaw)*fk[97+4*r];
      }
      const failed=trial?.lost&&t>=trial.lost;
      return {...base,id:failed?-1:grasp?p.id:-1,stage:failed?'Grip lost':stage,
              arm:fk,tcp,force:trial?.force??5,failed:!!failed};
    }
    if(grasp){
      // Express the original contact offset in the moving hand frame.
      // The Panda hand closes along local Y and points along local Z.
      const R=item.rotation=[],ca=cos(angle),sa=sin(angle);
      for(let j=0;j<3;j++){
        const k=96+4*j;
        R.push(ca*fk[k+1]-sa*fk[k],sa*fk[k+1]+ca*fk[k],-fk[k+2]);
        tcp[j]=fk[k+3]+.103*fk[k+2];
      }
      const origin=k=>tcp[k]-R[3*k]*dx-R[3*k+1]*dy-R[3*k+2]*z;
      item.x=origin(0);item.y=origin(1);item.z=origin(2)-.0015;
      item.c=c;item.b=b;
    }
    return {...base,id:grasp?p.id:-1,stage,arm:fk,tcp,force:p.force};
  }
  return {sample,total,period,observe,decide,route,arm};
}