import { InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, DoubleSide } from "three";
import survey from "./data/constantinople-city.json" with {type:"json"};
import { Carving, decoration, noise, tau, brass, ivory, steel, ink, patina, fitting, gold, walnut } from "./city-craft.js";
import { frameLots } from "./city-streets.js";

const {sin,cos,PI}=Math;
const quay=survey.shore;

// The white points indicate the bearings of the two stations. Keep the
// metal rim almost flush. The seals are still accessible from every side.
function windRose(c,x,z,bearing) {
  const p=(a,r,h=.062)=>[x+r*cos(a+bearing),h,z+r*sin(a+bearing)];
  const steps=80;
  c.lathe((u,v,i,j)=>[ink,brass,patina,ink][j],x,0,z,[[0,1.35],[.037,1.35],[.046,1.306],[.047,1.21],[.047,.7]],steps);
  for(const r of [.741,.866,1.21,1.295])c.torus(r>1?brass:gold,x,.05,z,r,.011,steps,4);
  for(let i=0;i<16;i++){
    const a=i*tau/16,r=i%2?1.072:i%4?1.163:1.26;
    c.face(i?brass:ivory,p(a-.146,.941),p(a,.798),p(a,r,.071));
    c.face(i?patina:gold,p(a+.146,.941),p(a,.798),p(a,r,.071));
    c.face(0x43817a,p(a+.14,1.113),p(a+.196,1.04),p(a+.25,1.113),p(a+.196,1.19));
  }
  for(let j=-1;j<=1;j++){
    const a=j*.073;
    c.rod(j?brass:gold,p(a,1.351,.048),p(.49*a,1.996,.048),j?.012:.023);
  }
}

// Several turns round the post and another rope coiled at its foot.
// +Z is the water side. The pendant hangs below the walkable surface.
function fender() {
  const c=new Carving();
  const cord=(tint,n,at,r)=>c.grid(n,5,(u,v,i,j)=>j===2?0x8c6d45:tint,(u,v)=>{
    const [x,y,z,a]=at(u);
    return [x+r*cos(a)*cos(tau*v),y+r*sin(tau*v),z+r*sin(a)*cos(tau*v)];
  });
  cord(0xc39962,48,u=>{
    const a=u*2.31*tau;
    return [.243*cos(a),.078+.15*u,.243*sin(a),a];
  },.031);
  for(const s of [-1,1]){
    const p=t=>[s*(.208-.085*t),.131-.61*t,.139+.344*Math.sqrt(t)];
    for(let i=0;i<5;i++)c.rod(0xb78f57,p(i/5),p((i+1)/5),.027,5);
  }
  c.lathe(walnut,0,0,.502,[[-1.52,0],[-1.385,.13],[-.574,.125],[-.419,0]],8);
  for(const b of [-1.29,-.587])c.lathe(steel,0,b,.502,[[-.05,.14],[.056,.14]],8);
  // Each coiled line is level with the paving. Keep the middle hollow.
  cord(0xbe975e,66,u=>{
    const a=u*3.43*tau,r=.117+.194*u;
    return [.682+r*cos(a),.084,-.413+.8*r*sin(a),a];
  },.032);
  return c.geometry();
}

export function furnishQuays(frame) {
  const stone=new Carving(),trim=new Carving(),rose=new Carving(),posts=[];
  let paving,ashlar;
  frame.parent.traverse(o=>{
    if(o.material?.name==="City / grey_stone_path")paving=o.material;
    if(o.material?.name==="City / marble_01")ashlar=o.material;
  });
  if(!paving || !ashlar)return;
  // Follow the original fractional breakpoints and half-spacing used to
  // plant bollards in the exterior. No change to the coast or click mesh.
  for(const s of [1,-1])for(let j=1;j<quay.length;j++){
    const k=s>0?1:2;
    const z=quay[j-1][0],x=quay[j-1][k],dz=quay[j][0]-z,dx=quay[j][k]-x;
    const length=Math.hypot(dx,dz),steps=Math.floor(length/4);
    const a=Math.atan2(-s*dz,s*dx);
    const pier=(u,d,y)=>[x+dx*u+d*s,y,z+dz*u];
    // Get real-world UVs even at the bends and keep the first two joints
    // parallel to the drop. The backing edge disappears under the soil.
    const surface=(c,color,u,v,d,e,h,b=h)=>{
      c.face(color,pier(u,d,h),pier(v,d,h),pier(v,e,b),pier(u,e,b));
      const count=c.uv.length;
      for(let t=count-8;t<count;t+=2){
        const l=c.uv[t],r=c.uv[t+1];
        c.uv[t]=(z+dz*(u+l*(v-u)))*.627;
        c.uv[t+1]=(d+(e-d)*r)*.621;
      }
    };
    // An inset run of worn kerbstones makes the transition to compacted
    // earth read as a laid course. The bed spans joints and ramp ends, so
    // standing water does not trace a row of disconnected rectangles.
    surface(stone,0xbfae94,0,1,.196,1.728,.035,.021);
    surface(stone,0x998568,0,1,1.728,1.941,.021,.013);
    surface(stone,0x958467,0,1,1.941,2.046,.013,-.022);
    const count=Math.max(2,Math.round(length/.762));
    for(let t=0;t<count;t++){
      const h=noise(81*j+t*5+s),r=noise(129*j+t+s);
      const tone=.4+.28*r;
      const u=(t+.008)/count,v=(t+.989)/count;
      const cap=.032+h*.008;
      const color=[tone*.82,tone*.694,tone*.5];
      surface(trim,color,u,v,1.716,1.751,.018,cap);
      surface(trim,color,u,v,1.751,1.913,cap,cap-.003);
      surface(trim,color,u,v,1.913,1.96,cap-.003,.009);
    }
    surface(trim,0x6f6354,0,1,-.19,.21,.04);
    surface(trim,0x8a7d65,0,1,-.229,-.19,-.11,.041);
    for(let i=0;i<steps;i++){
      const u=(i+.5)/steps;
      if(noise(131*j+59*i+s)>.68)posts.push([...pier(u,0,0),a]);
      for(let t=0;t<4;t++){
        const l=(i+t/4)/steps,r=l+.242/steps;
        const shade=.73+.31*noise(i*4+t+7*j);
        surface(trim,[shade,shade*.865,shade*.686],l,r,-.235,.212,.066);
        surface(trim,0x9d8e71,l,r,-.235,-.235,.066,-.071);
        surface(trim,0x9d8e71,l,r,.212,.212,.066,.041);
      }
    }
  }
  for(const [x,z,a] of [[314.5,105.5,-.128],[103.5,169.5,PI+.026]]){
    windRose(rose,x,z,a);
    for(let i=0;i<28;i++){
      const p=(j,r,h)=>[x+r*cos(j*tau/28),h,z+r*sin(j*tau/28)];
      const h=.052+noise(i+z)*.004;
      trim.face(i%2?0xd3bea1:0xcbaf8e,p(i,1.323,h),p(i,1.655,h),p(i+1,1.655,h),p(i+1,1.323,h));
      trim.face(0x756757,p(i,1.655,h),p(i,1.685,-.011),p(i+1,1.685,-.011),p(i+1,1.655,h));
    }
  }
  for(const [c,source,name] of [[stone,paving,"City_Harbour towpath"],[trim,ashlar,"City_Harbour coping"]]){
    const mat=source.clone();
    mat.polygonOffset=true;
    mat.polygonOffsetFactor=-.62;
    mat.polygonOffsetUnits=-1;
    frame.add(decoration(new Mesh(c.geometry(),mat),name));
  }
  const compass=fitting(rose,"Pilot stones");
  compass.position.y=.015;
  frame.add(compass);
  const hemp=new MeshStandardMaterial({name:"Hemp and tar",vertexColors:true,side:DoubleSide,roughness:.91});
  const cordage=decoration(new InstancedMesh(fender(),hemp,posts.length),"City_Harbour cordage");
  const m=new Matrix4();
  posts.forEach(([x,y,z,a],i)=>cordage.setMatrixAt(i,m.makeRotationY(a).setPosition(x,y,z)));
  frame.add(cordage);
  return frameLots([{mesh:cordage,range:71}]);
}
