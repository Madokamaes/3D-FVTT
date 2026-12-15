import { Surface } from "./wonder-optics.js";
import { cityBasin } from "./city-water.js";

const tau=Math.PI*2, {sin,cos}=Math;
const polar=(r,h,t)=>[r*cos(t),h,r*sin(t)];
function stone(s,x,y,z,r,h,segments=10,orb=false) {
  const profile=orb ? [[0,-1.02],[.52,-.89],[.85,-.57],[1,-.19],[1,.19],[.85,.57],[.52,.89],[0,1.02]]
    : [[0,-1],[.89,-.26],[1,-.12],[.98,.43],[.62,.7],[0,1]];
  for(let i=0;i<segments;i++){
    s.grid(1,profile.length-1,(u,v,_,j)=>{
      const [a,b]=profile[j],t=tau*(i+u+.39*(j%2))/segments;
      const p=polar(a,b,t);
      return [[x+p[0]*r,y+b*h,z+p[2]*r],[u,v],p];
    });
  }
}

export function jewels(add,dusk) {
  const orb=new Surface("Sapphire",dusk);
  stone(orb,0,0,0,2.63,2.68,16,true);
  add(orb,[157,14.11,225],.095);
  const shards=new Surface("Sapphire",dusk);
  for(let i=0;i<8;i++){
    const t=i*tau/8;
    if(Math.abs(cos(t))>.1)stone(shards,15*cos(t),4.26,15*sin(t),.49,1.06);
  }
  add(shards,[157,7,225]);
  const pendant=new Surface("Sapphire",dusk);
  stone(pendant,0,-4.53,0,1.19,2.54,10);
  for(let i=0;i<24;i++){
    const t=i*tau/24;
    stone(pendant,12.64*cos(t),-1.18,12.64*sin(t),i%3?.236:.39,i%3?.84:1.46,6);
    if(i%4===0)stone(pendant,1.73*cos(t),-3.28,1.73*sin(t),.291,1.23,6);
  }
  add(pendant,[157,38,206],0,false,"archive");
}

// A fixed origin lets surface rings and the two curved sheets share the same
// impact coordinates. Keep the pool visible when cutting away the high arcade.
export function torrent(add,dusk,art) {
  const {origin,width,depth,height}=cityBasin;
  const pool=new Surface("Basin",dusk);
  pool.grid(88,116,(u,v)=>{
    const x=(u-.5)*width+cityBasin.x,z=cityBasin.z+(v-.5)*depth;
    return [[x,height,z],[x,z]];
  });
  add(pool,origin);
  if(!art)return;
  const canal=new Surface("Stream",dusk);
  const profile=[[-1.11,0],[-1.152,.39],[-1.081,.516],[-.63,.552],[0,.561],[.63,.552],[1.081,.516],[1.152,.39],[1.11,0],[-1.11,0]];
  canal.grid(592,profile.length-1,(u,_,i,j)=>{
    const x=-170.415+178.51*u,[z,y]=profile[j];
    return [[x,19.615+y,z],[x,z/1.152],[y/.561,0,0]];
  });
  add(canal,origin,0,false,"water");
  const falls=new Surface("Cascade",dusk,"veil");
  const spray=new Surface("Spray",dusk,"veil");
  for(const x of [-5.41,5.41]){
    // A low lip carries water over the sill, followed by a ballistic drop.
    for(let j=0;j<2;j++){
      falls.grid(58,32,(u,v)=>{
          const d=2*v-1, f=Math.max(0,(u-.117)/.883);
          // Match the tangent across the rounded end of the sill.
          const a=Math.min(1,u/.117),lip=a+.89*a*a*(1-a);
          const h=20.162-17.78*f*f-.046*j-.052*(1-a);
          const z=.938+lip*1.052+f*(.75+.16*j)+.05*f*cos(6*d);
        const w=(1.16-.17*sin(3.14*f)+.22*f*f)*d;
        return [[x+w,h,z],[u,d],[f,j?.56:1,x+j*.78]];
      });
    }
    for(let i=0;i<188;i++){
      const a=i*2.39996;
      const size=.016+.052*((i*.754877)%1)**2;
      const cx=x+1.07*cos(17.1*i),cz=2.74+.27*sin(a);
      spray.grid(1,1,(u,v)=>{
        const l=2*u-1,b=2*v-1;
        return [[cx+size*l*cos(a),2.54+size*1.54*b,cz+size*l*sin(a)],[l,b],
          [1.12+.94*((i*.381966)%1),(i*.61803)%1,a]];
      });
    }
  }
  const veil=add(falls,origin,0,false,"water");
  const drops=add(spray,origin,0,true,"water");
  drops.geometry.computeBoundingSphere();
  drops.geometry.boundingSphere.radius+=2.4;
  drops.renderOrder=veil.renderOrder+1;
}

function disc(s,r,y,raise=0){
  s.grid(96,18,(u,v)=>[polar(v*r,y+raise*(1-v*v),tau*u),[v*cos(tau*u),v*sin(tau*u)]]);
}
export function clockwork(add,dusk) {
  const position=[250,0,57];
  const clock=new Surface("Dial",dusk);
  for(let j=0;j<8;j++){
    const angle=j*tau/8;
    clock.grid(64,1,(u,v)=>{
      const x=v*cos(tau*u),y=v*sin(tau*u);
      return [[4.685*cos(angle)-1.41*x*sin(angle),44.33+1.41*y,4.685*sin(angle)+1.41*x*cos(angle)],[x,y]];
    });
  }
  add(clock,position,0,false,"bell");
  for(const [r,h,teeth,speed,tilt] of [[7.76,33.48,60,.091,.125],[6.14,31.39,48,-.123,-.12],[5.69,49,36,.144,.06]]){
    const gear=new Surface("Escapement",dusk);
    gear.grid(teeth*6,4,(u,v,i,j)=>{
      const raised=(i%6===2||i%6===3)?.492:0;
      const [d,y]=[[-.59,-.156],[raised,-.156],[raised,.156],[-.59,.156],[-.59,-.156]][j];
      return [polar(r+d,y,u*tau),[u,v]];
    });
    for(let j=0;j<12;j++){
      gear.grid(1,1,(u,v)=>[polar(r-.5-1.39*v,.02,(j+u*.078)*tau/12),[u/12,v]]);
    }
    const wheel=add(gear,[250,h,57],speed,false,"bell");
    wheel.rotation.order="XZY";
    wheel.rotation.x=tilt;
  }
  const darkSun=new Surface("Eclipse",dusk,"veil");
  disc(darkSun,7.5,27.27,0);
  add(darkSun,position,-.09,false,"bell");
  const lens=new Surface("Sapphire",dusk);
  stone(lens,0,27.37,0,1.31,1.99,10);
  add(lens,position,.16,false,"bell");
}

export function clerestory(add,dusk) {
  const rose=new Surface("Rose",dusk,"light");
  disc(rose,12.94,31.07,7.56);
  disc(rose,5.93,.115);
  for(const z of [-14,14]){
    rose.grid(80,1,(u,v)=>{
      const x=v*cos(tau*u),y=v*sin(tau*u);
      return [[x*3.17,6.01,z+y*3.17],[x,y]];
    });
  }
  add(rose,[32,0,38]);
  const shafts=new Surface("Sunbeam",dusk,"light");
  for(let i=0;i<40;i++){
    const t=(i+.5)*tau/40;
    const x=cos(t),z=sin(t);
    // Crossed sections keep a soft profile when viewed along the gallery.
    for(let j=0;j<2;j++)shafts.grid(1,5,(u,v)=>{
      const w=(u-.5)*(3.74-2.2*v);
      return [[13.83*x+w*(j?x:-z),28.365*v,13.83*z+w*(j?z:x)],[u*2-1,v],[x,j,z]];
    });
  }
  return add(shafts,[32,0,38],0,true);
}

// The palace seal and its monumental counterpart are convex on both faces.
export function lookingGlass(add,dusk) {
  const lens=new Surface("Mirage",dusk);
  for(const [x,h,z,r] of [[0,39,-12,9.52],[-15,14.09,58,1.829]]){
    for(const side of [-1,1]){
      lens.grid(96,10,(u,v)=>{
        const a=tau*u,p=v*cos(a),q=v*sin(a);
        return [[x+r*p,h+r*q,z+side*r*.19*(1-v*v)],[p,q]];
      });
    }
  }
  add(lens,[245,0,97],0,false,"palace");
}
