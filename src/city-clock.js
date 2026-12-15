import { BufferGeometry, Group, MathUtils, Mesh } from "three";
import { brass, Carving, decoration, fitting, gold, ink, ivory, patina, pinion,
  radial, steel, tau, walnut } from "./city-craft.js";
import { register } from "./city-seals.js";
import { Surface } from "./wonder-optics.js";

// Only the cast bell is movable, not its octagon, stone drum or finials.
// These vertices are from the existing authored profile in city/wonders.py.
function freeBell(tower) {
  const bronze=tower.getObjectByName("City_Antipode_1");
  const g=bronze?.geometry,p=g?.attributes.position;
  if(!g?.index || !p)return;
  const body=[],keep=[];
  function inside(i) {
    const h=p.getY(i)/1.524;
    return h>35.89 && h<41.85 && Math.hypot(p.getX(i),p.getZ(i))<2.45*1.524;
  }
  for(let i=0;i<g.index.count;i+=3) {
    const a=g.index.getX(i),b=g.index.getX(i+1),c=g.index.getX(i+2);
    (inside(a)&&inside(b)&&inside(c)?body:keep).push(a,b,c);
  }
  if(!body.length || !keep.length)return;
  const bowl=new BufferGeometry();
  for(const [name,attribute] of Object.entries(g.attributes))bowl.setAttribute(name,attribute);
  bowl.setIndex(body);
  g.setIndex(keep);
  const swing=new Group(),bell=decoration(new Mesh(bowl,bronze.material),"Astral bell");
  swing.position.y=40.56*1.524;
  bell.position.y=-swing.position.y;
  swing.add(bell);
  tower.add(swing);
  const c=new Carving();
  for(const [h,r] of [[36.22,2.44],[36.41,2.34],[37.23,1.66],[39.31,1.19]])
    c.torus(gold,0,h-40.56,0,r,.053,48,6);
  c.rod(steel,[0,-4.1,0],[0,-4.86,0],.124,8);
  c.lathe(brass,0,-4.868,0,[[-.37,0],[-.29,.26],[-.16,.32],[.11,.347],[.211,.136]],14);
  const trim=fitting(c,"Belfry mouth");
  trim.scale.setScalar(1.524);
  swing.add(trim);
  return swing;
}

function clockFace(frame,s,sky,time) {
  const c=new Carving();
  c.lathe(ink,0,0,0,[[-.78,.84],[-.051,1.11],[.072,1.147],[.091,0]],40);
  c.torus(brass,0,.14,0,1.13,.069);
  pinion(c,1.31,.112,.03,.084,48);
  for(let j=0;j<12;j++){
    const a=tau*j/12;
    c.rod(j%3?gold:ivory,radial(a,1.019,.14),radial(a,j%3?1.18:1.32,.14),.036,5);
  }
  const base=fitting(c,"Astral dial");
  base.position.set(250+s*3.68,3.21,57);
  base.rotation.set(Math.PI/2,s*Math.PI/2,0,"YXZ");
  const dial=new Surface("Dial",sky);
  dial.grid(64,1,(u,v)=>{
    const x=v*Math.cos(tau*u),y=v*Math.sin(tau*u);
    return [[x*1.074,.123,-y*1.074],[x,y]];
  });
  base.add(decoration(dial.mesh(time),"Dial"));
  frame.add(base);
  const support=new Carving(),bell=new Carving();
  for(const z of [-1.64,1.64]) {
    support.rod(walnut,[2.14,2.86,z],[3.84,3.57,z],.082,6);
    support.rod(brass,[2.14,3.57,z],[3.92,3.57,z],.09,8);
    support.rod(gold,[3.79,3.57,z],[3.79,3.34,z],.058,7);
  }
  bell.lathe((u,v,i,j)=>[ink,gold,brass,gold,brass,patina,brass,gold][j],0,0,0,
    [[-.91,.09],[-.89,.376],[-.79,.353],[-.776,.313],[-.49,.204],[-.21,.172],[-.096,.072],[0,.054]],16);
  bell.lathe(brass,0,0,0,[[-1.043,0],[-1.012,.092],[-.94,.096],[-.76,.031]],10);
  const arm=fitting(support,"Counterchime bracket");
  const pair=fitting(bell,"Counterchimes");
  arm.position.set(250,0,57);
  arm.rotation.y=s>0?0:Math.PI;
  pair.position.set(3.79,3.34,1.64);
  const twin=pair.clone();
  twin.raycast=pair.raycast;
  twin.position.z=-1.64;
  arm.add(pair,twin);
  frame.add(arm);
  return [pair,twin];
}

export function bindClock(frame,tower,sky,time) {
  const bell=freeBell(tower);
  const stations=[-1,1].map(s=>({
    read:register(frame,"hour",250+5.5*s,.804,57.5,1.41),
    pair:clockFace(frame,s,sky,time)
  }));
  const strike=sky.strike={value:0};
  let echo=0,latched=false;
  return (t,dt,eye,people)=>{
    let weight=0;
    for(const [i,{read,pair}] of stations.entries()){
      const f=read(people,dt,eye);
      pair[0].rotation.x=.394*f*Math.sin(t*3.9+i*Math.PI);
      pair[1].rotation.x=.42*f*Math.sin(t*3.9+i*Math.PI+.41);
      weight+=f;
    }
    // One hourglass sets a counterchime in motion. Both hands meet at
    // twelve when the opposite register is occupied at the same time.
    const joined=MathUtils.smoothstep(weight,1.21,1.98);
    if(!latched && joined>.99){latched=true;echo=1;}
    if(joined<.28)latched=false;
    strike.value=joined;
    echo*=Math.exp(-.43*dt);
    if(bell)bell.rotation.z=(.049*weight+.22*echo)*Math.sin(2.58*t);
  };
}
