import { Group, Vector2, MathUtils } from "three";
import { Carving, fitting, radial, pinion, brass, gold, ink, ivory, patina, tau } from "./city-craft.js";
import { register, emblem } from "./city-seals.js";

const {sin,cos}=Math;

// A travelling line of light crosses the real arch, cornice and roof meshes.
// Install before vision binding to keep its visibility contract intact.
export function rememberWard(mesh,time) {
  const tide=mesh.tide={value:new Vector2()};
  mesh.renderOrder=1;
  mesh.material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{ward:tide,tideTime:time});
    shader.vertexShader="varying vec3 vWard;\n"+shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\nvWard=(modelMatrix*vec4(transformed,1.)).xyz;");
    shader.fragmentShader="uniform vec2 ward; uniform float tideTime; varying vec3 vWard;\n"+shader.fragmentShader
      .replace("#include <color_fragment>",`#include <color_fragment>
        vec3 q=vWard-vec3(317.,-3.2,105.);
        float line=ward.x*82.-length(q.xz)-.74*q.y;
        float lift=smoothstep(-.8,2.7,line);
        float edge=1.-smoothstep(.02,1.26,abs(line));
        float ebb=.115*sin(2.55*q.z+1.43*tideTime)+.071*sin(4.21*q.x-2.03*tideTime);
        float veil=smoothstep(-.05,.63,q.y+ebb);
        float h=q.y+.15*sin(.81*q.z+.32*q.x);
        float shimmer=.5+.5*sin(h*5.13+sin(3.44*q.x+.83*tideTime)+2.64*tideTime);
        vec3 face=cross(dFdx(vWard),dFdy(vWard));
        float horizontal=abs(face.y)/max(.0000001,length(face));
        float stone=smoothstep(.26,.74,diffuseColor.r);
        // The cornice is a closed box across the entire room. Keep gold on
        // its edges and glazing, never on the hidden slab beneath the roof.
        float pane=stone*(1.-smoothstep(.48,.92,horizontal));
        float arc=smoothstep(.14,.64,diffuseColor.g)*(1.-stone);
        float glow=max(lift*.79,ward.y*.66);
        diffuseColor.a=veil*max(edge*.94,glow*(.32+.43*pane+.16*arc+.12*shimmer)*(1.-.93*horizontal*stone));
        if(diffuseColor.a<.007)discard;
        vec3 turquoise=mix(vec3(.026,.161,.196),vec3(.099,.57,.71),arc);
        vec3 oldLight=mix(turquoise,vec3(1.36,.76,.19),pane);
        diffuseColor.rgb=oldLight*(.38+.38*shimmer+.41*lift)+edge*vec3(1.67,.92,.37);
      `);
  };
}

// A seven-leaf iris. The curved leaves rotate about fixed shoulder screws,
// exposing the aligned dome and the leaning tower through their centre.
function diaphragm() {
  const leaf=new Carving(),r=.716;
  const point=(u,v)=>{
    const a=(v-.5)*.963+.49*(1-u),radius=.012+u*r;
    return [radius*cos(a)-r,.032*v+.018*sin(u*Math.PI),-radius*sin(a)];
  };
  leaf.grid(17,10,(u,v,i,j)=>j===10 || i===17?gold:j===1?brass:j<5?0x20555b:0x153643,point);
  for(let i=0;i<14;i++){
    const u=i/14;
    const stripe=(s,v)=>{const p=point(s,v);p[1]+=.003;return p;};
    leaf.rod(gold,stripe(u,.846),stripe(u+1/14,.846),.008,5);
    if(i>=6)leaf.rod(i%2?ivory:brass,stripe(u,.72),stripe(u+.044,.32),.006,4);
  }
  leaf.lathe(gold,0,0,0,[[.021,.051],[.061,.053],[.076,0]],10);
  const wheel=fitting(leaf,"Tidal shutter");
  const mount=new Group(),leaves=[];
  for(let j=0;j<7;j++){
    const a=j*tau/7;
    const part=j?wheel.clone():wheel;
    part.raycast=wheel.raycast;
    part.position.fromArray(radial(a,r,0));
    part.rotation.y=a;
    mount.add(part);
    leaves.push(part);
  }
  mount.open=u=>{
    for(const [i,leaf] of leaves.entries())leaf.rotation.y=i*tau/7+1.458*u;
    wheel.material.emissive.setRGB(.018,.118,.142).multiplyScalar(u);
  };
  return mount;
}

function instrument(frame) {
  const stone=new Carving(),bronze=new Carving(),dial=new Carving();
  for(const sign of [-1,1]){
    const z=sign*.603;
    stone.lathe((u,v,i,j)=>j%2?0xae9472:0xc4b79e,0,0,z,
      [[-.13,.24],[.12,.24],[.144,.19],[.204,.19],[.23,.161],[.23,0]],8);
    bronze.lathe(brass,0,0,z,[[.227,.123],[.276,.146],[.32,.098],[.67,.087],[.693,.11],[.74,.097]],12);
    for(const h of [.332,.46,.599])bronze.torus(gold,0,h,z,.092,.014,14,5);
    bronze.rod(patina,[0,.24,z],[0,1.174,.944*sign],.059,8,.032);
    for(const side of [-1,1]){
      const y=1.104,v=.901*sign;
      bronze.rod(gold,[side*.061,y,v],[side*.151,y,v],.102,14,.061);
      bronze.rod(patina,[side*.15,y,v],[side*.183,y,v],.059,12,.015);
    }
  }
  stone.box(0x8a7b69,0,.103,0,.411,.224,1.27);
  bronze.box(brass,0,.241,0,.388,.064,1.307);
  const pedestal=fitting(bronze,"Sounding frame");
  pedestal.add(stone.mesh("Marble feet"));
  frame.add(pedestal);
  pedestal.position.set(316.92,.026,105.18);
  const mount=new Group(),ring=diaphragm();
  mount.rotation.z=Math.PI/2;
  mount.position.y=1.173;
  pedestal.add(mount);
  dial.lathe((u,v,i,j)=>[patina,ink,brass,gold,ink,brass,patina,brass][j],0,0,0,
    [[-.08,.673],[-.092,.882],[-.064,.946],[.044,.947],[.111,.9],[.117,.68],[.098,.643],[.068,.641],[-.08,.673]],84);
  for(const r of [.649,.752,.892])dial.torus(gold,0,.121,0,r,.016,84,5);
  pinion(dial,.935,.035,.054,.031,56);
  for(let j=0;j<84;j++){
    const a=j*tau/84;
    const p=(da,r)=>radial(a+da,r,.124);
    if(j%12===0){
      dial.face(patina,p(-.103,.811),p(0,.698),p(.103,.811),p(0,.889));
      const point=radial(a,.815,.116);
      dial.lathe(ivory,...point,[[0,.046],[.043,.042],[.049,0]],9);
    }else if(j%12>1 && j%12<11){
      dial.rod(j%3?brass:ivory,p(0,j%3?.828:.779),p(0,.871),.007,5);
    }
  }
  const escutcheon=new Carving();
  emblem(escutcheon,"ward",0);
  const badge=fitting(escutcheon,"Drowned arcade");
  badge.position.set(-.928,.16,0);
  badge.scale.setScalar(.601);
  dial.lathe(ink,-.928,0,0,[[.071,.176],[.149,.18],[.149,0]],28);
  dial.torus(gold,-.928,.147,0,.172,.017,32,6);
  mount.add(fitting(dial,"Seventh ward sight"),badge,ring);
  return {ring,pedestal,badge};
}

export function bindTide(frame) {
  const echo=frame.getObjectByName("Street_Echo");
  if(!echo?.tide)return;
  const trigger=register(frame,"ward",314.5,.026,105.5,1.97);
  const {ring,pedestal,badge}=instrument(frame);
  frame.parent.ward=echo.tide;
  let stage=0;
  return (seconds,dt,eye,people)=>{
    const f=trigger(people,dt,eye);
    pedestal.visible=pedestal.position.distanceToSquared(eye)<203*203;
    ring.open(f);
    badge.material.emissive.setRGB(.101,.84,1.23).multiplyScalar(f);
    stage=MathUtils.clamp(stage+dt*(f>.63?.275:-.46),0,1);
    echo.tide.value.x=stage;
  };
}
