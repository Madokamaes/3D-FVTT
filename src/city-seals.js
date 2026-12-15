import { MathUtils } from "three";
import { Carving, tau, pinion, fitting, radial, brass, gold, ivory, ink, patina, vermilion } from "./city-craft.js";

const {sin,cos,abs,hypot}=Math;
const sapphire=0x20516a;

// Bronze and cloisonné. The same motif is repeated on the distant working
// part, so a group can read the link from either end without a UI overlay.
export function emblem(c,kind,h) {
  const arc=(x,z,r,w,start=0,angle=tau,tint=gold)=>{
    c.grid(32,1,tint,(u,v)=>[x+(r-w*v)*cos(start+u*angle),h,z-(r-w*v)*sin(start+u*angle)]);
  };
  const line=(x,z,u,v,r=.018,tint=ivory)=>c.rod(tint,[x,h,z],[u,h,v],r,5,r*.67);
  if(kind==="sun" || kind==="moon"){
    if(kind==="sun"){
      arc(0,0,.126,.126);
      for(let i=0;i<12;i++){
        const a=i*tau/12;
        c.face(i%2?ivory:gold,radial(a-.16,.15,h),radial(a+.12,.15,h),radial(a+.18,i%2?.221:.283,h));
      }
    }else{
      c.grid(32,1,ivory,(u,v)=>{
        const a=(.18+.64*u)*tau;
        return [.24*cos(a)+.109*v*sin(u*Math.PI),h,-.24*sin(a)];
      });
      for(let i=0;i<6;i++)c.face(gold,[.14,h,0],...[i/6,i/6+.084, (i+1)/6]
        .map((q,j)=>[.14+cos(q*tau)*(j===1?.098:.045),h,-sin(q*tau)*(j===1?.098:.045)]));
    }
  }else if(kind==="tide"){
    for(let i=-1;i<=1;i++)c.grid(22,1,i===0?gold:ivory,(u,v)=>
      [(.49-.05*abs(i))*(u-.5),h,.109*i+.041*sin(u*tau)+.039*(v-.5)]);
  }else if(kind==="ward"){
    arc(0,-.026,.19,.034,0,Math.PI);
    for(const s of [-1,1]){
      line(s*.17,-.026,s*.17,.112,.019,gold);
      line(.226*s,-.031,s*.094,-.031,.018,gold);
    }
    for(let i=0;i<2;i++)c.grid(23,1,i?gold:ivory,(u,v)=>
      [.493*(u-.5),h,.088+.074*i+.029*sin(u*tau+.37*i)+.028*(v-.5)]);
  }else if(kind==="hour"){
    for(const s of [-1,1]){
      line(-.148,s*.18,.148,s*.18,.024,gold);
      for(const d of [-1,1])line(d*.123,s*.178,0,0);
      c.face(s>0?gold:ivory,[-.101,h,s*.142],[.101,h,s*.142],[0,h,.031*s]);
    }
  }else if(kind==="letter"){
    for(const s of [-1,1]){
      line(.174*s,-.098,0,.031,.019);
      line(.175*s,-.098,.175*s,.115);
      line(.175*s,.115,-.175*s,.115);
      line(.17*s,-.105,-.17*s,-.105);
      for(let j=0;j<3;j++)line(.187*s,.053-j*.062,(.25+j*.027)*s,-j*.074,.022,gold);
    }
    arc(0,.013,.045,.045,0,tau,vermilion);
  }else{
    for(let i=0;i<7;i++){
      const a=tau*i/7;
      c.grid(6,2,(u,v)=>v===.5?gold:ivory,(u,v)=>radial(a+.32*(2*v-1)*sin(u*Math.PI),.045+.22*u,h+.012*sin(v*Math.PI)));
    }
    arc(0,0,.058,.058);
  }
}
function bezel(kind) {
  const c=new Carving();
  c.lathe((u,v,i,j)=>[ink,brass,gold,ink,ink,sapphire][j],0,0,0,
    [[-.048,.724],[-.002,.724],[.015,.704],[.023,.68],[.023,.355],[.022,0]],64);
  c.torus(brass,0,.023,0,.343,.017,44,5);
  for(let i=0;i<32;i++){
    const a=tau*i/32;
    const tile=(angle,r)=>radial(a+angle*tau/32,r,.026);
    c.face(i%2?patina:0x295269,tile(.046,.577),tile(.046,.659),tile(.96,.659),tile(.96,.577));
    const l=i%4?.615:.596;
    c.face(i%4?ivory:gold,tile(-.12,l),tile(0,.658),tile(.12,l),tile(0,.581));
  }
  emblem(c,kind,.042);
  return fitting(c,"Seal · "+kind);
}

function pointer() {
  const c=new Carving();
  pinion(c,.526,.081,.024,.017,32);
  c.torus(gold,0,.052,0,.423,.013,48,5);
  for(let i=0;i<8;i++){
    const a=tau*i/8;
    const p=(s,r)=>radial(a+s,r,.069);
    c.face(i%2?ivory:vermilion,p(-.082,.478),p(0,.573),p(.082,.478),p(0,.365));
    c.face(gold,p(-.082,.478),p(0,.573),[.484*cos(a),.092,-.484*sin(a)]);
  }
  return fitting(c,"Chased register");
}

// A short travel time, distinct arrival and release radii and an elevation
// check prevent edge chatter and false trips from a different floor.
export function register(frame,kind,x,y,z,reach=1.33,angle=0) {
  const plate=bezel(kind),hand=pointer();
  frame.add(plate,hand);
  plate.position.set(x,y,z);
  plate.rotation.y=angle;
  hand.position.copy(plate.position);
  let contact=false,progress=0;
  return (people,dt,eye)=>{
    const r=reach+(contact?.43:0);
    contact=people.some(p=>abs(p.y-y)<.72 && hypot(x-p.x,z-p.z)<r);
    progress=MathUtils.clamp(progress+(contact?1.25:-.72)*dt,0,1);
    const f=MathUtils.smoothstep(progress,0,1);
    hand.rotation.y=angle+f*2.75;
    hand.position.y=y-.012*f;
    hand.material.emissive.setRGB(.23*f,.51*f,.64*f);
    hand.visible=plate.visible=plate.position.distanceToSquared(eye)<132*132;
    return f;
  };
}
