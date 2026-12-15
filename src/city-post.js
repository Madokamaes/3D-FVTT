import { Group, MathUtils } from "three";
import { brass, Carving, fitting, gold, ink, ivory, oak, patina, steel,
  tau, vermilion, walnut } from "./city-craft.js";
import { register, emblem } from "./city-seals.js";

const {sin,cos}=Math;
const foot=[100.1,169.5], top=[79.92,159.69];
const span=Math.hypot(foot[0]-top[0],foot[1]-top[1]);
const rise=22.53, sag=3.88;
const line=u=>rise*u-sag*u*(1-u);

// A raised timber receiving stage lies entirely seaward of the promenade.
// +X faces the quay. The upper saddle rests on the customs wharf at the edge
// of the floating platform, between its signal mast and the last warehouse.
function portal(upper) {
  const c=new Carving(),h=upper?2.71:2.18;
  for(const s of [-1,1]){
    const z=s*.99;
    if(!upper){
      for(const x of [-.94,.42]){
        c.rod(walnut,[x,-2.74,z],[x,.22,z],.162,10);
        for(const y of [-.58,-.36,-.26,.14])c.lathe(steel,x,y,z,[[0,.17],[.049,.17]],10);
      }
      c.rod(oak,[-.93,-1.34,z],[.72,-.093,z],.097,7);
    }
    c.box(walnut,0,h*.5,z,.219,h,.21);
    for(const a of [-.45,.45])c.rod(oak,[a,.09,z],[0,1.01,z],.079,6);
    c.box(oak,0,.1,z,.72,.133,.32);
    c.rod(brass,[0,h-.62,z],[0,h+.18,z*.42],.089,6);
    for(const y of [.172,.31,h-.64,h+.11])c.box(brass,0,y,z,.284,.092,.284);
    c.lathe(brass,0,h+.32,z,[[0,.167],[.098,.164],[.16,.084],[.293,.137],[.47,0]],8);
    // Cable drums have a stepped flange, alternating spokes and keeper bars.
    {
      const side=s,f=side*.704;
      c.rod(brass,[0,h,f],[0,h,f+side*.045],.27,20);
      for(let i=0;i<8;i++){
        const a=i*tau/8;
        c.rod(gold,[0,h,f],[.236*cos(a),h+.236*sin(a),f],.027,5);
      }
      c.rod(steel,[0,h,f],[0,h,f+side*.12],.073,10);
    }
    c.rod(steel,[0,h,s*.665],[0,h,z],.05,9);
  }
  if(!upper){
    for(let j=0;j<10;j++)c.box([oak,0x98633b,0xb17e55][j%3],-1.03+.213*j,0,0,.205,.15,2.43);
    for(const z of [-1,0,1])c.box(walnut,-.03,-.15,z,2.21,.19,.19);
  }
  c.box(steel,0,h,.006,.16,.161,2.36);
  c.box(walnut,0,h+.26,0,.34,.216,2.4);
  c.box(gold,0,h+.37,0,.41,.026,2.5);
  const dir=upper?-1:1;
  for(const s of [-1,1]){
    c.rod(brass,[.16*dir,h+.26,0],[.86*dir,h+.26,s*1.09],.051,6);
    c.rod(walnut,[0,h-.18,s*.99],[.86*dir,h+.26,s*.99],.065,6);
  }
  // Scalloped half canopy and a folded eave, leaving the uphill track clear.
  for(let i=0;i<12;i++){
    c.grid(1,5,i%2?patina:0x1b5054,(u,v)=>[dir*(.04+.88*v),h+.57-.19*sin(v*1.57),(i+u-6)*.207]);
    c.grid(4,1,i%2?ivory:gold,(u,v)=>[dir*.92,h+.38-v*(.061+.118*sin(u*Math.PI)),(i+u-6)*.207]);
  }
  return fitting(c,upper?"Skyport hoist":"Harbour winch");
}

function mailCoach() {
  const c=new Carving(),cover=new Carving();
  c.box(walnut,0,-1.78,0,.83,.129,1.16);
  for(const y of [-1.84,-1.714,-.683])c.box(brass,0,y,0,.87,.066,1.19);
  for(const s of [-1,1]){
    const z=s*.546;
    c.box(patina,0,-1.218,z,.8,1.028,.07);
    c.box(ink,0,-1.218,s*.594,.614,.74,.038);
    for(const d of [-1,1]){
      c.box(walnut,d*.37,-1.228,z,.091,1.04,.117);
      c.rod(gold,[d*.376,-1.68,s*.608],[d*.376,-.708,s*.608],.021,6);
      c.rod(brass,[0,-1.62,s*.636],[d*.28,-1.206,s*.636],.021,5);
      c.rod(brass,[0,-.775,s*.636],[d*.28,-1.206,s*.636],.028,5);
    }
    c.rod(vermilion,[0,-1.215,s*.617],[0,-1.215,s*.65],.144,16);
    c.rod(gold,[0,-1.215,s*.65],[0,-1.215,s*.67],.072,6);
    c.rod(steel,[0,-.066,s*.701],[0,-.612,z],.049,8);
    c.rod(steel,[0,-.043,s*.705],[0,-.043,0],.034,8);
    c.rod(gold,[0,-.043,s*.675],[0,-.043,s*.744],.142,14);
  }
  c.box(walnut,-.386,-1.22,0,.061,.97,1.061);
  for(let i=0;i<6;i++){
    const y=-1.651+i*.046;
    c.box(i%2?ivory:0xb89a73,-.056,y,.06*sin(i),.55,.038,.67,.072*sin(i));
  }
  for(let i=0;i<4;i++){
    const z=(i-1.5)*.219, y=-1.309+.036*sin(3*i);
    c.rod(ivory,[-.32,y,z],[.278,y,z],.102,16);
    c.rod(vermilion,[.046,y,z],[.114,y,z],.105,16);
    c.rod(0x907452,[.251,y,z],[.285,y,z],.09,18,.078);
    c.grid(24,1,(u,v)=>v?0xc5a067:ivory,(u,v)=>{
      const a=u*tau*1.79,r=.083-.061*u-.01*v;
      return [.278+.021*v,y+r*sin(a),z+r*cos(a)];
    });
    c.rod(0x674326,[.28,y,z],[.296,y,z],.025,9);
  }
  c.box(ink,-.03,-.936,.011,.48,.241,.77);
  for(const z of [-.259,.259])c.box(brass,-.018,-.94,z,.511,.257,.042);
  for(let j=0;j<6;j++){
    c.grid(8,1,j%2?brass:patina,(u,v)=>[-.47+.94*u,-.662+.18*sin(u*3.14),-.64+1.28*(v+j)/6]);
  }
  // The lock and enamelled front are one hinged leaf. The wax seal stays
  // readable even when the courier car is halfway out over the water.
  cover.box(ink,0,.489,0,.967,.936,.059);
  cover.box(patina,0,.491,.034,.862,.793,.024);
  for(const side of [-1,1]){
    cover.box(gold,0,.49+side*.43,.059,.94,.047,.035);
    cover.box(gold,.448*side,.49,.059,.041,.846,.039);
    cover.rod(brass,[0,.402,.094],[side*.382,.75,.094],.023,6);
    cover.rod(ivory,[0,.402,.089],[side*.382,.171,.089],.018,6);
  }
  cover.rod(vermilion,[0,.427,.09],[0,.427,.133],.142,14);
  cover.rod(gold,[0,.427,.134],[0,.427,.147],.083,6);
  const body=fitting(c,"Sky post");
  const flap=fitting(cover,"Chancery seal");
  flap.rotation.order="YXZ";
  flap.rotation.y=Math.PI/2;flap.position.set(.422,-1.69,0);
  body.add(flap);
  return {body,flap};
}

export function bindPost(frame) {
  if(!frame.getObjectByName("Street_Skyport"))return;
  const stage=new Group();
  stage.position.set(foot[0],0,foot[1]);
  stage.rotation.y=-Math.atan2(foot[1]-top[1],foot[0]-top[0]);
  frame.add(stage);
  const high=portal(true),low=portal(false),c=new Carving();
  const {body,flap}=mailCoach();
  for(const s of [-1,1])for(let i=0;i<26;i++){
    const at=u=>[-span*u,line(u),s*.701];
    c.rod(s>0?steel:walnut,at(i/26),at((i+1)/26),.036,7);
  }
  const cables=fitting(c,"Aerial post cables");
  cables.position.y=2.18;
  stage.add(low,high,cables,body);
  // The matching letter is visible from the wall walk.
  const crest=new Carving();emblem(crest,"letter",0);
  const sign=fitting(crest,"Winged letter");
  sign.position.set(.965,2.49,0);
  sign.rotation.set(Math.PI/2,Math.PI/2,0,"YXZ");
  stage.add(sign);
  const call=register(frame,"letter",103.5,.026,169.5,2.36,stage.rotation.y);
  let travel=0,velocity=0,door=0,swing=0,rate=0;
  return (t,dt,eye,people)=>{
    const request=call(people,dt,eye);
    const target=request>.48?1:0;
    const bob=.14*sin(.41*t);
    high.position.set(-span,22+bob,0);
    cables.scale.y=1+bob/rise;
    // Brake over the last metre. A second approach reverses the hoist from
    // its current position. A spring-damped hanger trails the acceleration.
    const speed=Math.sign(target-travel)*Math.min(.197,Math.sqrt(.88*Math.abs(target-travel)));
    const change=MathUtils.clamp(speed-velocity,-.44*dt,.44*dt);
    velocity+=change;
    travel=MathUtils.clamp(travel+velocity*dt,0,1);
    if(travel===1||travel===0)velocity=0;
    rate+=(-10.3*swing-2.13*rate)*dt-1.09*change;
    swing+=rate*dt;
    const u=.981*(1-travel)+.012;
    body.position.set(-span*u,2.18+line(u)*cables.scale.y,0);
    body.rotation.z=swing+.017*sin(t*1.56)*sin(travel*Math.PI);
    door=MathUtils.damp(door,travel>.995 && target?1:0,4,dt);
    flap.rotation.x=1.89*door;
  };
}
