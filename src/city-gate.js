import { Color } from "three";
import { Carving, noise, fitting, brass, gold, steel, patina, tau, walnut } from "./city-craft.js";
import { emblem } from "./city-seals.js";

const {sin,cos,PI}=Math;
const alabaster=0xe2c699, lime=0xc2ae93, sienna=0x96482d, slate=0x314145;

// The native four-cell opening, door plane, ladder landings and parapet are
// deliberately clear. Both lamps hang above the existing tower plinths.
export const gateLanterns=[[-1,1].map(s=>[172+s*1.998,2.185,617.05,-s*PI*.5]),
  [-1,1].map(s=>[172+s*2.56,2.16,585.956,0])].flat();

function lamp(m,g,x,y,z,dx,dz) {
  const p=(t,h,w=0)=>[x+t*dx-w*dz,y+h,z+t*dz+w*dx];
  const rod=(t,a,b,r,q=r)=>m.rod(t,p(...a),p(...b),r,7,q);
  // A forged, split bracket with two opposing scrolls and a hanging eye.
  const back=p(-.369,.531);
  m.box(patina,...back,.308,.548,.086,Math.atan2(dx,dz));
  for(const sign of [-1,1]){
    rod(brass,[-.37,.27,sign*.095],[-.37,.79,sign*.095],.022);
    for(const h of [.31,.734])rod(gold,[-.398,h,sign*.095],[-.328,h,sign*.095],.037,.016);
    rod(steel,[-.37,.718,sign*.105],[0,.718,0],.017);
  }
  rod(steel,[-.365,.423],[.026,.749],.024,.02);
  rod(brass,[-.415,.734],[.115,.734],.038,.017);
  rod(brass,[0,.745],[0,.32],.017);
  for(let i=0;i<21;i++){
    const at=j=>[.034+(.081-.0029*j)*cos(j*.39),.66+(.081-.0029*j)*sin(j*.39)];
    rod(gold,at(i),at(i+1),.008);
  }
  m.lathe(patina,x,y,z,[[.145,.197],[.183,.211],[.221,.132],[.275,.091],[.293,.065],[.34,.034],[.375,0]],12);
  m.lathe(brass,x,y,z,[[-.407,0],[-.341,.048],[-.307,.04],[-.254,.095],[-.228,.093],[-.203,.164],[-.158,.188],[-.131,.156]],12);
  m.torus(gold,x,y+.188,z,.193,.012,24);
  m.torus(gold,x,y-.171,z,.18,.013,24);
  g.lathe(0xffdb8c,x,y,z,[[-.146,.147],[-.026,.172],[.136,.175],[.166,.149]],12);
  for(let i=0;i<12;i++){
    const a=i*tau/12;
    const point=(v,h,r)=>[x+r*cos(v),y+h,z+r*sin(v)];
    m.rod(brass,point(a,-.163,.166),point(a,.173,.188),.013,5);
    for(const s of [-1,1])m.rod(gold,point(a,.038,.185),point(a+s*.263,.138,.186),.007,5);
  }
}

function archivolt(stone,metal,side) {
  const block=(t,r,h,d)=>[(2+r)*cos(t),2.8+(.65+r)*sin(t)+h,side*(1.79+d)];
  // Radial stones follow the original elliptical vault, including a dark
  // reveal, two projecting lips and a gilded soffit along the outer ring.
  for(let i=0;i<25;i++){
    const key=i===12,depth=key?.17:.073+.019*noise(i);
    const tint=i%2===0?alabaster:sienna;
    const start=PI*(i+.026)/25, end=PI*(i+.974)/25;
    const at=(t,r,d)=>block(start+(end-start)*t,r,key?.095*r:0,d);
    const shape=[[.0,-.012],[.005,depth-.023],[.031,depth],[.31,depth],[.34,depth-.017],[.345,0]];
    stone.grid(4,shape.length-1,tint,(u,v,k,j)=>at(u,...shape[j]));
    for(const j of [0,1])stone.face(tint,at(j,.0,-.023),at(j,.023,depth),at(j,.32,depth),at(j,.346,-.027));
  }
  for(const [base,r,w,d,tint] of [[stone,.35,.079,.118,lime],[metal,.437,.019,.137,brass],[stone,.456,.062,.09,alabaster]]){
    base.grid(64,4,tint,(u,v,i,j)=>block(u*PI,r+[0,.16,.74,1,1][j]*w,0,[-.03,d,d,d*.65,-.136][j]));
  }
  for(let j=0;j<37;j++){
    const a=PI*(j+.5)/37;
    metal.rod(gold,block(a,.396,0,.105),block(a,.396,0,.141),.021,6,.012);
  }
  for(const s of [-1,1]){
    for(let j=0;j<9;j++){
      stone.box(j%2?alabaster:lime,s*2.20,.19+.302*j,side*1.869,.385,.296,.125);
    }
    for(const [h,w,d] of [[.145,.47,.303],[.398,.49,.101],[2.626,.41,.123],[2.733,.52,.084],[2.807,.575,.075]])
      stone.box(alabaster,s*(2+w*.5),h,side*1.87,w,d,.215);
  }
}

function panel(stone,metal,s,side) {
  const x=s*1.4,z=side*1.768;
  for(const a of [-1,1]){
    stone.box(lime,x+a*.212,5.947,z,.079,.855,.139);
    stone.box(alabaster,x,5.947+a*.423,z,.542,.084,.179);
  }
  for(const n of [-1,0,1])
    metal.box(brass,x+n*.082,5.947,side*1.79,.019,.795,.028);
  metal.box(gold,x,5.947,side*1.806,.346,.022,.028);
}

function medallion(m,x,y,z,side,kind) {
  // The moon and sun on the gateway introduce the two meridian seals.
  const t=new Carving();
  t.lathe(brass,0,0,0,[[0,.409],[.049,.414],[.083,.377],[.081,.321]],32);
  t.lathe(slate,0,0,0,[[.082,.323],[.082,0]],32);
  t.torus(gold,0,.079,0,.34,.017,32);
  emblem(t,kind,.088);
  const k=m.p.length/3;
  for(let i=0;i<t.p.length;i+=3)m.p.push(x+side*t.p[i],y-t.p[i+2],z+side*t.p[i+1]);
  m.indices.push(...t.indices.map(i=>i+k));m.c.push(...t.c);m.uv.push(...t.uv);
}

function cornice(stone,m,s) {
  const z=s*1.776;
  // Alternating shallow terracotta dentils on the lintel.
  for(const [y,h,d,w] of [[5.027,.22,.15,4.87],[5.151,.053,.317,4.92],[5.226,.092,.37,4.965],[6.813,.13,.282,5.031]])
    stone.box(alabaster,0,y,z,w,h,d);
  for(let j=-9;j<=9;j++)stone.box(j%2?sienna:lime,j*.247,4.912,z,.123,.136,.235);
  for(let j=-6;j<=6;j++){
    const x=j*.345;
    m.box(walnut,x,4.506,z-s*.042,.332,.553,.187);
    for(const t of [-1,1]){
      const a=[x+t*.153,4.5,z+s*.057];
      for(const v of [-1,1])m.rod(brass,a,[x,4.5+v*.235,z+s*.057],.015,5);
    }
    m.rod(j%3?patina:gold,[x,4.5,z],[x,4.5,z+s*.083],.082,8,.036);
  }
  m.box(brass,0,4.184,z,4.51,.032,.154);
  for(const t of [-1,1]){
    panel(stone,m,t,s);
    medallion(m,t*1.828,4.528,s*1.809,s,t*s<0?"sun":"moon");
    stone.box(lime,t*.593,6.16,z,.067,1.19,.111);
    stone.box(lime,0,6.16+t*.575,z,1.245,.069,.125);
  }
}

function sentries(stone,m) {
  for(const s of [-1,1]){
    // Limestone quoins on the two existing square towers and narrow
    // outward-facing windows. Leave the standards and embrasures clear.
    const x=s*3.8;
    for(let j=0;j<20;j++)for(const t of [-1,1]){
      const w=j%2?.344:.276;
      const y=.866+j*.306, tint=noise(j+t*19)>.52?lime:alabaster;
      stone.box(tint,x+t*(1.44-w*.5),y,4.497,w,.293,.064);
      stone.box(tint,x+t*1.447,y,4.491-w*.5,.064,.293,w);
    }
    for(const v of [-.72,.72]){
      const a=x+v;
      for(const side of [-1,1]){
        stone.box(lime,a+side*.153,2.65,4.521,.079,.913,.096);
        stone.box(alabaster,a,2.65+side*.441,4.523,.42,.067,.167);
      }
      m.box(steel,a,2.65,4.526,.018,.806,.03);
    }
    stone.box(lime,x,1.011,4.504,2.895,.456,.05);
    for(let j=-3;j<=3;j++)stone.box(noise(j)<.64?lime:alabaster,x+j*.404,1.014,4.537,.394,.408,.046);
  }
}

export function buildGate(frame,sky) {
  const stone=new Carving(),m=new Carving(),g=new Carving();
  for(const s of [-1,1]){
    archivolt(stone,m,s);
    cornice(stone,m,s);
  }
  sentries(stone,m);
  for(const [x,y,z,a] of gateLanterns)lamp(m,g,x-172,y,z-614,sin(a),cos(a));
  const map=frame.parent.getObjectByName("City_BastionLand_16")?.material.map;
  const blocks=stone.mesh("Gatehouse • marble archivolt",{map:map??null});
  if(map)blocks.material.onBeforeCompile=shader=>{
    shader.vertexShader="varying vec3 reliefStone;\n"+shader.vertexShader.replace(
      "#include <begin_vertex>","#include <begin_vertex>\nreliefStone=position;");
    shader.fragmentShader="varying vec3 reliefStone;\n"+shader.fragmentShader.replace("#include <map_fragment>",`
      vec2 q=reliefStone.xy+reliefStone.z*vec2(.34,.13);
      vec3 grain=texture2D(map,.68*q).rgb;
      diffuseColor.rgb*=clamp(.362+grain*1.2,.2,1.19);
    `);
  };
  const glass=g.mesh("Gatehouse • amber blown glass");
  glass.material.emissive=new Color(0xffae46);
  const iron=fitting(m,"Gatehouse • bronze lattice");
  for(const part of [blocks,glass,iron]){
    part.position.set(172,0,614);
    frame.add(part);
  }
  return t=>{
    glass.material.emissiveIntensity=.088+(2.78+.085*sin(t*5.07)+.043*cos(t*9.73))*sky.value;
  };
}
