import { buildSophia } from './city-sophia.js';
import { bindDomeFinish } from './city-dome-finish.js';
import { applyExteriors, readExteriors } from './city-exteriors.js';
import { bindMarket } from './city-silk.js';
import silk from './data/city-silk.json' with {type:'json'};
import { Filigree } from "./city-diadem.js";
import { batchCityBlocks } from "./city-blocks.js";
import { readCityField } from "./city-field.js";
import { bindCityMetal } from "./city-metal.js";
import { bindCityLife } from "./city-life.js";
import { placeMasonry } from "./city-masonry.js";
import { bindDistrictLight } from "./district-light.js";
import { bindCityBounce, bounceAsset, unpackBounce } from "./city-bounce.js";
import { furnishQuays } from "./city-quay.js";
import { createActorLight } from "./actor-light.js";
import { jewels, torrent, clockwork, clerestory, lookingGlass } from "./wonder-assemblies.js";
import { optics } from "./wonder-optics.js";
import * as THREE from "three";
import city from "./data/constantinople-city.json" with { type:"json" };
import canopy from "./data/city-canopy.json" with { type:"json" };
import asset from "./data/city-wonders.json" with { type:"json" };
import streets from "./data/city-streets.json" with { type:"json" };
import { bindQuarter } from "./city-quarter.js";
import { scenery } from "./city-assets.js";
import { getGarrison } from "./garrison-assets.js";

export function isWonderCity(d) {
  return d?.sha256 === city.sha256 && getGarrison(d)?.peninsula;
}

export function loadCanopy(signal) {
  return Promise.all(canopy.map(entry =>
    scenery(new URL("../assets/city-canopy/"+entry.file, import.meta.url),entry,signal)));
}

export function loadWonders(signal) {
  return Promise.all([
    scenery(new URL("../assets/city-wonders.glb", import.meta.url),asset,signal,true),
    scenery(new URL("../assets/city-streets.glb", import.meta.url),streets,signal,true),
    scenery(new URL("../assets/city-bounce.bin", import.meta.url),bounceAsset,signal).then(unpackBounce),
    readCityField(signal), readExteriors(signal),
    scenery(new URL("../assets/city-silk.glb",import.meta.url),silk,signal)
  ]);
}

const tau = 2*Math.PI, {cos,sin} = Math;
const azure = [.065,.96,2.5], gold = [2.4,1.02,.19], ice = [.42,2,2.7], iris = [.64,.22,2.25];
const ring = (r,h,a) => [r*cos(a),h,r*sin(a)];
const noPick = () => {};

// One draw per moving assembly. A three-wide strip fades at both edges;
// phase and speed control the pulse along the centre without streaming buffers.
class Inlay {
  positions=[]; colors=[]; pulse=[]; indices=[];
  point(p,c,alpha,phase=0,speed=0) {
    this.positions.push(...p);
    this.colors.push(...c,alpha);
    this.pulse.push(phase,speed);
  }
  strip(count,at,c,alpha=1,cycles=0,speed=0,offset=0) {
    for(let j=0;j<=count;j++){
      const f=j/count, k=this.positions.length/3;
      for(const side of [-1,0,1])this.point(at(f,side),c,side?0:alpha,offset+f*cycles,speed);
      if(j)for(let i=k;i<k+2;i++)this.indices.push(i-3,i-2,i,i,i-2,i+1);
    }
  }
  circle(r,h,w,c,alpha=1,wave=0,rate=0,shape=()=>0) {
    this.strip(160,(f,s)=>ring(r+w*s+shape(f*tau),h,f*tau),c,alpha,wave,rate);
  }
  spark([x,y,z],size,c,phase=0,rate=.22) {
    for(const [dx,dy,dz] of [[size,0,0],[0,0,size],[0,size,0]]){
      const k=this.positions.length/3;
      this.point([x,y,z],c,1,phase,rate);
      for(let i=0;i<8;i++){
        const t=i*tau/8, a=cos(t), b=sin(t);
        this.point([x+dx*a+dy*b,y+dy*a+dz*b,z+dz*a+dx*b],c,0);
        this.indices.push(k,k+1+i,k+1+(i+1)%8);
      }
    }
  }
  mesh(time,exterior=true) {
    const g=new THREE.BufferGeometry();
    g.setAttribute("position",new THREE.Float32BufferAttribute(this.positions,3));
    g.setAttribute("color",new THREE.Float32BufferAttribute(this.colors,4));
    g.setAttribute("pulse",new THREE.Float32BufferAttribute(this.pulse,2));
    g.setIndex(this.indices);
    const m=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,transparent:true,
      blending:THREE.AdditiveBlending,depthWrite:false,fog:false,forceSinglePass:true});
    m.onBeforeCompile=shader=>{
      if(exterior)shader.fragmentShader=shader.fragmentShader.replace("#include <color_fragment>",
        "#include <color_fragment>\ndiffuseColor.a=clamp(diffuseColor.a,0.,1.);");
      shader.uniforms.wonderTime=time;
      shader.vertexShader="attribute vec2 pulse; uniform float wonderTime;\n"+shader.vertexShader.replace(
        "#include <color_vertex>",`#include <color_vertex>
        float crest = max(0.,cos(6.2831853*(pulse.x-wonderTime*pulse.y)));
        if(pulse.y!=0.) vColor.a *= .18+.82*crest*crest*crest*crest;`);
    };
    return new THREE.Mesh(g,m);
  }
}

function orrery(add) {
  // Align with the four authored planes in districts.orrery, including the yaw sign.
  const centre=[157,14.11,225];
  for(const [i,[yaw,tilt,speed]] of [[0,.16,.022],[1.23,1.08,-.039],[.34,-.96,.064],[-.58,1.64,-.047]].entries()){
    const r=10.8*(1-.104*i)+.34, arc=new Inlay(), color=i%2?gold:ice;
    const path=(a,w)=>[(r+w)*cos(a),(r+w)*sin(a)*sin(tilt),(r+w)*sin(a)*cos(tilt)];
    for(const [width,amount] of [[.47,.36],[.09,1]]){
      arc.strip(192,(f,s)=>path(f*tau,width*s),color,amount,3,.21+i*.062);
    }
    const track=add(arc,centre,speed);
    track.rotation.y=-yaw;
    const comet=new Inlay();
    for(const side of [-1,1]){
      comet.spark([r*side,0,0],.68,color,0,0);
      comet.strip(40,(f,s)=>ring(r+.28*s*(1-f),0,(side<0?Math.PI:0)-f*1.21),color,.64);
    }
    const tail=add(comet,centre,-.49-i*.081,true);
    tail.rotation.x=-tilt;
    // A nested local Y rotation stays on the inclined track.
    track.add(tail);tail.position.set(0,0,0);
    tail.rotation.order="XZY";
  }
  const nucleus=new Inlay();
  for(let i=0;i<4;i++){
    const tilt=.28*i;
    nucleus.strip(92,(f,s)=>{
      const a=f*tau,r=2.98+s*.052+.13*sin(5*a+tilt);
      return [cos(a)*r,sin(a)*cos(tilt)*r,sin(a)*sin(tilt)*r];
    },i%3?azure:gold,.54,2,.3+i*.032);
  }
  for(let j=0;j<31;j++)nucleus.spark(ring(2.8+1.4*sin(j*11)**2,2.1*sin(j*3.34),j*2.39),.13+j%5*.046,ice,j*.39,.21);
  add(nucleus,centre,.18);
  const compass=new Inlay();
  for(let i=0;i<12;i++){
    const a=i*tau/12;
    compass.strip(45,(f,s)=>ring(2.5+12.45*f,7.18+4.1*(1-f)**4,a+s*.018),i%2?iris:azure,.83,3,-.44,i/6);
  }
  compass.circle(13,7.14,.21,azure,.68,12,-.44,t=>1.1*cos(12*t));
  compass.circle(9.1,7.14,.21,gold,.82,6,.52);
  add(compass,[157,0,225],0,true);
}

function diadem(add) {
  const halo=new Filigree(),sun=[172,34.9,449];
  // Scalloped tiers keep the nested rings optically separate edge-on.
  for(const [r,w,y] of [[7.15,.09,-1.64],[8.1,.17,-1.18],[12.33,.13,0],[12.6,.055,.184]])
    halo.strip(176,f=>ring(r,y,f*tau),w,gold,.86);
  for(const sign of [-1,1])halo.strip(320,f=>
    ring(9.77+1.5*cos(f*10*tau+sign*.79),-.63+.41*cos(f*10*tau+sign*.79)+.122*sign,f*tau),.135,sign>0?gold:ice,.84,4,sign*.12);
  for(let i=0;i<40;i++){
    const a=i*tau/40, h=i%5===0?4.6:i%2===0?2.11:.96;
    halo.strip(8,f=>ring(12.62+f*h,.19+f*h*.31,a),f=>.039+.137*(1-f),gold,.87);
    const tip=ring(12.62+h,.19+h*.31,a),size=h*.156;
    // Each ray ends in a small faceted star with three axes. Taper the
    // points so that its silhouette never becomes a flat rotating card.
    for(const [x,y,z] of [[cos(a),.31,sin(a)],[-.76*sin(a),0,.76*cos(a)],[0,1.14,0]]){
      halo.strip(10,f=>tip.map((v,k)=>v+size*(2*f-1)*[x,y,z][k]),
        f=>.017+size*.29*sin(f*Math.PI)**3,ivoryLight,.75,0,.098,i/40);
    }
    halo.strip(32,f=>ring(12.32,5.2*sin(f*Math.PI),a+f*tau/10),.139,gold,.48,1,.13,i*.1);
  }
  add(halo,sun,.031).name="Solar diadem";
  const veil=new Filigree();
  for(let j=0;j<40;j++){
    const a=j*tau/40;
    veil.strip(32,f=>ring(10.61*cos(f*1.51)+.29,23.86+8.36*sin(f*1.51),a),
      f=>.044+.118*cos(f*1.51),gold,.49,1,.16,j*.1);
    veil.strip(30,f=>ring(10.8+2.3*f+.83*sin(f*tau),24+10.95*f,a+.19*f),.242,
      j%4?gold:ice,.185,1,.13,j*.125);
  }
  add(veil,[172,0,449]).name="Forty rays";
}
const ivoryLight=[2.9,2.28,1.32];

function libraryLight(add) {
  const page=new Inlay();
  for(const sign of [-1,1]){
    page.circle(11.24,-.12,.19,ice,.6,8,sign*.31,a=>.6*cos(a*12+sign*.83));
    page.circle(6.06,-.14,.13,gold,.98,6,-.24,a=>1.65*cos(a*6+sign*.82));
  }
  for(let j=0;j<24;j++){
    page.strip(40,(f,s)=>ring(12.78+1.44*sin(f*Math.PI),-.92-6.5*f,tau*j/24+.22*f+s*.01*(1-f)),iris,.51,1,.13,j/6);
  }
  add(page,[157,38,206],-.061,false,"archive");
  const path=new Inlay();
  for(let j=0;j<4;j++){
    path.strip(96,(f,s)=>ring(1.7*sin(f*Math.PI)+s*.15,-7.11-f*9.57,tau*f+j*Math.PI/2),j%2?ice:gold,.87,3,.41);
  }
  add(path,[157,38,206],.18,true,"archive");
}

function sanctuary(add) {
  const lace=new Inlay();
  for(const sign of [-1,1]){
    lace.circle(6.36,8.58,.095,gold,.92,6,-.17,a=>sign*.31*sin(12*a));
    lace.circle(9.11,22,.17,ivoryLight,.91,5,.12,a=>sign*1.82*cos(8*a+.38));
  }
  lace.circle(6.23,8.76,.07,ice,.94);
  lace.circle(6.62,8.64,.088,gold,.98);
  // Interleaved glass petals hang above the suspended lamps, leaving the
  // sightline from the gallery to the nave below them clear.
  for(let i=0;i<16;i++){
    const a=i*tau/16;
    for(const side of [-1,1]){
      lace.strip(20,(f,s)=>ring(6.4+2.64*sin(Math.PI*f),8.7+7.43*f,
        a+side*.166*sin(f*Math.PI)+.26*f+s*.012),side>0?gold:ice,.71,1,.095,i/8);
    }
  }
  for(let i=0;i<24;i++){
    const a=tau*i/24;
    lace.strip(30,(f,s)=>ring(6.39+6.7*f,8.55+18.86*f,a+.17*sin(f*Math.PI)+s*.019),i%3?gold:ice,.24,1,.12,i*.125);
    lace.spark(ring(6.4,8.58,a),.24,gold,i*.31,.21);
  }
  add(lace,[32,0,38],.036);
  const dust=new Inlay();
  for(let i=0;i<280;i++){
    const h=2.2+23*((i*.3697)%1);
    dust.spark(ring(2+9.8*((i*.618)%1),h,i*2.391),.047+.093*((i*.291)%1),i%7?gold:ice,i*.39,.083+i%8*.024);
  }
  add(dust,[32,0,38],-.045,true);
}

const anchors={
  palace:[245,0,97], archive:[157,38,206], court:[157,7,225], basilica:[172,0,449], bell:[250,0,57],
  basin:[263.015,0,371.74], water:[263.015,0,371.74], west:[46,0,360], east:[353,0,342]
};
const districts={
  Speculum:"palace",Quill:"archive",Tracery:"court",
  Nocturnal:"archive",Archivum:"archive",MeridianCrown:"archive",Pages:"archive",Crown:"archive",
  Occident:"court",Orient:"court",Buttress:"court",Sofia:"basilica",
  Antipode:"bell",Belfry:"bell",Aqueduct:"water",Levant:"east",Galata:"west"
};

export function bindWonders(board,art,hall,vision,streetArt,hallLight=null,bounce=null,flightWake=null,relief=null,market=null) {
  // Board is a uniformly scaled, translated metre root. Work in the same
  // absolute cell frame as the orbit controls, including the indoor scene.
  const frame=new THREE.Group(), fx=new THREE.Group(), time={value:0}, sky={value:0}, pieces=[];
  if(hallLight)sky.sun=hallLight.sun;
  sky.flightWake=flightWake;
  frame.name="Wonders";
  frame.isAnimatedScenery=true;
  frame.scale.setScalar(1/board.scale.x);
  frame.position.copy(board.position).multiplyScalar(-frame.scale.x);
  board.add(frame);
  frame.add(fx);
  if(!hall && art)board.headworks={time,sky};
  if(!hall){sky.dark={value:0};sky.lamps={value:0};}
  applyExteriors(streetArt,relief);
  const exterior=!hall && buildSophia(frame,board.children[0],sky,streetArt?.basilica);
  const streetView=streetArt && bindQuarter(frame,streetArt,vision,time,Inlay);
  const groups={},templates=new Map();
  let masonry;
  if(art) {
    for(const [key,centre] of Object.entries(anchors)) {
      const group=groups[key]=new THREE.Group();
      group.name=key;
      group.position.fromArray(centre);
      group.scale.setScalar(1/1.524);
      frame.add(group);
    }
    for(const mesh of [...art.children]){
      if(mesh.name.startsWith("Kit_")){templates.set(mesh.name.slice(4),mesh);continue;}
      const key=districts[mesh.name.split("_")[1]];
      const group=groups[key];
      if(!group) { mesh.visible=false;frame.add(mesh);continue; }
      if(exterior && key==="basilica")mesh.visible=false;
      mesh.raycast=noPick;
      // Only fixed opaque silhouettes enter the existing bounded depth pass.
      // Moving landmarks and details can still receive its cached shadows.
      mesh.userData.sceneShadowReceiver=/^City_(Aqueduct_[04]|Occident_[045]|Orient_0|Buttress_Trim)$/.test(mesh.name);
      const shader=mesh.material.name==="Mercury"?"Mercury":mesh.name==="City_Occident_2"?"Vitreous":null;
      if(shader) {
        if(shader==="Mercury")mesh.material.dispose();
        mesh.material=optics(new THREE.MeshBasicMaterial({side:THREE.DoubleSide}),shader,time,sky);
      }
      if(mesh.material.isMeshStandardMaterial)mesh.userData.sceneShadowBackdropReceiver=true;
      group.add(mesh);
    }
    masonry=placeMasonry(templates,groups,board.cityDetail?.stone);
  }
  function add(drawing,at,turn=0,detail=false,owner) {
    const mesh=drawing.mesh(time,!hall);
    mesh.raycast=noPick;
    mesh.userData.sceneShadowReceiver=false;
    mesh.position.fromArray(at);
    fx.add(mesh);
    pieces.push({mesh,at,detail,owner,turn});
    return mesh;
  }
  let shafts;
  if(hall){sanctuary(add);shafts=clerestory(add,sky);}
  else {
    orrery(add);
    jewels(add,sky);
    diadem(add);
    torrent(add,sky,art);
    if(art) { libraryLight(add); clockwork(add,sky); lookingGlass(add,sky); }
  }
  // Bind first so the ordinary board pass cannot downgrade these effects
  // to "explored". They carry no token data and emit no actual lights.
  vision.bind(fx,{currentOnly:true});
  const wharf=hall?null:furnishQuays(frame);
  if(!hall)board.cityLife=bindCityLife(frame,groups,sky,time);
  const light=hall?null:bindDistrictLight(board,time,sky);
  if(!hall)bindCityMetal(board,sky);
  const access=sky.access={value:0};
  if(exterior)bindDomeFinish(frame,sky);
  const marketView=bindMarket(frame,market,sky,time);
  const lanes=bounce && bindCityBounce(board,bounce,sky,access,streetArt);
  const blocks=hall?null:batchCityBlocks(board);
  if(!hall || hallLight)
    board.userData.actorLight=createActorLight({board,hallLight,sky,time,access,streetArt,lanes});
  for(const piece of pieces)piece.start=piece.mesh.rotation.y;
  fx.visible=false;
  return (seconds,eye,focus,quality,allowed,dusk=0,climate=null,camera=null,publicView=false)=>{
    const t=Number.isFinite(seconds)?seconds:0;
    const low=quality==="economy";
    time.value=t;
    if(sky.dark)sky.dark.value=climate?.night??0;
    if(sky.precipitation)sky.precipitation.value=allowed ? climate?.rainIntensity??0 : 0;
    // The street lamps are lit during heavy rain. Keep twilight-only
    // apparitions on their actual day/night clock.
    sky.value=dusk;
    if(sky.lamps)sky.lamps.value=Math.max(dusk,.49*(climate?.rainIntensity??0)+.21*(climate?.storminess??0));
    access.value=allowed && publicView && !low ? 1 : 0;
    light?.(quality,allowed,climate);
    if(shafts && hallLight){
      hallLight.update(climate,t);
      const sun=hallLight.sun.value;
      // Shear the beams about the centres of their source windows.
      shafts.matrix.makeShear(0,0,sun.x,sun.z,0,0);
      shafts.matrix.setPosition(32-28.365*sun.x,0,38-28.365*sun.z);
      shafts.matrixAutoUpdate=false;
      shafts.matrixWorldNeedsUpdate=true;
    }
    if(exterior)exterior(eye,camera,low);
    marketView?.(eye,low);
    blocks?.(camera);
    streetView?.(eye,quality,camera,focus,t,dusk,allowed);
    wharf?.(eye,quality,camera);
    fx.visible=allowed;
    if(art){
      masonry(eye,quality,camera);
      groups.archive.position.y=38+.29*sin(t*.34);
      groups.archive.rotation.y=.032*sin(t*.18);
      groups.bell.rotation.y=.021*t;
      groups.bell.position.y=.43*sin(t*.46);
    }
    if(!allowed)return;
    for(const {mesh,at,detail,owner,start,turn} of pieces) {
      const dx=owner==="water"?Math.max(0,92.6-eye.x,eye.x-271.13):eye.x-at[0];
      const d2=dx**2+(eye.y-at[1])**2+(eye.z-at[2])**2;
      const range=detail ? 94 : owner || mesh.material.name || mesh.isFiligree ? Infinity : low ? 134 : 265;
      mesh.visible=(!owner||groups[owner]?.visible)&&(!low||!detail)&&d2<range*range;
      if(mesh===shafts && hallLight && hallLight.sun.value.w<.001)mesh.visible=false;
      if(!mesh.visible)continue;
      mesh.rotation.y=start+turn*t;
      if(owner==="archive"||owner==="bell"){
        mesh.position.y=at[1]+groups[owner].position.y-anchors[owner][1];
        mesh.rotation.y+=groups[owner].rotation.y;
      }
      if(mesh.material.name)continue;
      mesh.material.opacity=(hall ? .79 : .93-.26*dusk)*Math.min(1,(1-d2/(range*range))*3);
    }
  };
}
