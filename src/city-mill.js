import { Group, MathUtils, Vector2, Vector3 } from "three";
import { brass, Carving, fitting, gold, ink, ivory, oak, patina, radial,
  steel, tau, vermilion, walnut } from "./city-craft.js";
import { emblem, register } from "./city-seals.js";
const {cos,sin}=Math;

function waterLift(frame) {
  // These two complete wood batches contain just the rim, floats and spokes.
  // Keep the GLB's UVs, grain and colour. The bronze axle and stone piers stay put.
  const board=frame.parent;
  const woods=["City_Cistern_77","City_Cistern_78"].map(k=>board.getObjectByName(k));
  if(!woods.every(o=>o?.geometry?.attributes?.position))return;
  const hub=new Group();
  hub.name="Noria";
  hub.position.set(255.8,4.06,388.57);
  frame.add(hub);
  for(const part of woods){
    hub.attach(part);
    part.raycast=()=>{};
    part.userData.sceneShadowReceiver=false;
    part.userData.sceneShadowBackdropReceiver=true;
  }
  const c=new Carving();
  for(const s of [-1,1]){
    c.rod(brass,[s,0,0],[s*1.42,0,0],.87,28,.41);
    for(let j=0;j<20;j++){
      const a=j*tau/20;
      const p=(r,x,b=a)=>[x*s,r*sin(b),r*cos(b)];
      for(const r of [3.35,3.59,.84]){
        c.rod(r>3?steel:brass,p(r,1),p(r,1,a+tau/20),.046,6);
      }
      for(const r of [3.47,.76])c.rod(gold,p(r,.984),p(r,1.091),.061,7,.044);
      c.rod(walnut,p(.79,.927),p(3.46,.927),.079,5,.055);
      if(s>0)c.rod(oak,p(3.62,.87),p(3.62,-.87),.083,6);
      // The iron lip curls around three edges of each scoop.
      c.rod(brass,p(3.825,.964),p(3.825,.964,a+.22),.056,5);
      if(s>0)c.face(walnut,p(3.526,.978),p(3.526,-.978),p(3.81,-.978),p(3.81,.978));
    }
  }
  hub.add(fitting(c,"City_Cistern_Noria"));
  return hub;
}

function sluice(frame,s) {
  const c=new Carving(), gate=new Carving();
  for(const dir of [-1,1]){
    const x=dir*1.34;
    c.box(steel,x,.87,0,.149,1.98,.166);
    c.lathe(brass,x,0,0,[[.21,.163],[.29,.172],[.32,.12],[1.72,.12],[1.76,.18],[1.88,.18],[2.04,0]],8);
    c.rod(gold,[x,.31,.097],[x,1.75,.097],.038,6);
    c.rod(brass,[x,1.71,0],[x*1.13,-.065,-1.59],.082,6);
    for(let j=0;j<7;j++)gate.rod(steel,[dir*(.122+.184*j),0,0],[dir*(.122+.184*j),1.23,0],.047,6);
  }
  c.box(walnut,0,1.67,0,2.75,.24,.23);
  c.box(gold,0,1.79,0,2.84,.037,.28);
  for(const y of [.052,.61,1.22])gate.box(y>.5?brass:steel,0,y,0,2.68,.106,.169);
  gate.box(patina,0,.593,0,.69,.71,.181,0);
  gate.rod(gold,[0,1.17,0],[0,2.14,0],.091,8);
  const brace=fitting(c,"City_Aqueduct_Sluice");
  const screen=fitting(gate,"City_Aqueduct_Screen");
  brace.position.set(263.015+s*5.41,19.81,372.56);
  screen.position.copy(brace.position);
  frame.add(brace,screen);
  return screen;
}

function gauge(frame,s) {
  const face=new Carving(),hand=new Carving();
  face.lathe((u,v,i,j)=>j<3?brass:ink,0,0,0,[[-.147,.44],[-.134,.539],[-.069,.58],[.024,.58],[.024,0]],44);
  face.torus(gold,0,.033,0,.54,.026);
  for(let i=-12;i<=12;i++){
    const a=Math.PI/2+i*.173;
    face.rod(i<-8?vermilion:i>8?patina:ivory,radial(a,i%4?.415:.37,.038),radial(a,.5,.038),i%4?.009:.018,5);
  }
  emblem(face,"tide",.027);
  hand.face(gold,[-.045,.083,-.031],[0,.083,-.485],[.045,.083,-.031],[0,.083,.18]);
  hand.lathe(gold,0,0,0,[[.027,.074],[.093,.074],[.118,.047],[.136,0]],12);
  const pivot=fitting(hand,"City_Cistern_Needle");
  const body=fitting(face,"City_Cistern_Gauge");
  body.add(pivot);
  body.position.set(263+s*11.5,2.923,382.5);
  body.rotation.set(Math.PI*.5,s*Math.PI*.5,0,"YXZ");
  frame.add(body);
  return pivot;
}

export function bindCistern(frame,sky) {
  const lift=waterLift(frame);
  const pressure=sky.sluices={value:new Vector2()};
  const centre=new Vector3(263,4,383);
  const sides=[-1,1].map(s=>({
    read:register(frame,"tide",263+s*13.5,1.501,382.5,1.57),
    dial:gauge(frame,s),gate:sluice(frame,s),head:0
  }));
  return (time,dt,eye,people)=>{
    const close=eye.distanceToSquared(centre)<132*132;
    for(const [i,side] of sides.entries()){
      const set=side.read(people,dt,eye);
      side.head=MathUtils.damp(side.head,set,3.4,dt);
      pressure.value.setComponent(i,side.head);
      side.dial.parent.visible=close;
      side.dial.rotation.y=1.63-3.42*side.head+.034*sin(4.2*time+i);
      side.gate.position.y=19.77+.905*set;
    }
    if(lift)lift.rotation.x+=dt*(.163+.083*(pressure.value.x+pressure.value.y));
  };
}
