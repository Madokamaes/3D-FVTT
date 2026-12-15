import { Color, DoubleSide, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh,
  MeshStandardMaterial, Vector3 } from "three";
import { Carving, decoration, noise, tau, spin } from "./city-craft.js";
import { reliefShade } from "./city-field.js";
import { frameLots } from "./city-streets.js";
import { readHarbourShips } from "./harbour-ships.js";

const {sin,cos,PI}=Math;
const wood=0x543725, iron=0x413733, cream=0xe2ceaa, stone=0xb2a995;
const plaster=[0xf3dab7,0xf2d5a2,0xe5e4ce,0xd8b793,0xe4b28b,0xc6cab6,0xf4e0b0,0xf1e5bf];

class Cottage extends Carving {
  fabric=[];
  finish(channel) {
    while(this.fabric.length<this.p.length/3)this.fabric.push(channel);
  }
  geometry() {
    this.finish(0);
    const g=super.geometry();
    g.setAttribute("fabric",new Float32BufferAttribute(this.fabric,1));
    return g;
  }
}

// One instanced material. Packed vertex tags select limewash, actual slate
// and terracotta maps, or recessed glazing. Roof pitch and wood trim vary
// independently, so a terrace retains its silhouette across the inlet.
function district(root,sky,field) {
  const mat=new MeshStandardMaterial({name:"Hillside tenements",vertexColors:true,side:DoubleSide,roughness:.83});
  const tex=n=>({value:root.getObjectByName(n).material.map});
  const maps={courseMap:tex("Ashlar"),stuccoMap:tex("Limestone"),tileMap:tex("Terracotta"),
    quayNight:sky.night,quayWet:sky.rainIntensity};
  if(field)mat.defines={DISTRICT_RELIEF:1};
  mat.onBeforeCompile=shader=>{
    if(field)Object.assign(shader.uniforms,{cityField:{value:field},surveySun:sky.sunDirection,surveyOvercast:sky.overcast});
    Object.assign(shader.uniforms,maps);
    shader.vertexShader="attribute float fabric;varying vec3 houseUV;varying vec2 plot;varying vec3 tenement; varying float floorH;\n"+shader.vertexShader.replace(
      "#include <begin_vertex>",`#include <begin_vertex>
      houseUV=vec3(uv,fabric);
      plot=vec2(0.);
      tenement=position;
      floorH=position.y;
      #ifdef USE_INSTANCING
        plot=instanceMatrix[3].xz;
        tenement=(instanceMatrix*vec4(position,1.)).xyz;
      #endif`);
    shader.fragmentShader=(field?reliefShade:"")+`
      varying vec3 houseUV,tenement;
      varying float floorH;
      varying vec2 plot;
      uniform sampler2D courseMap,tileMap,stuccoMap;
      uniform float quayNight,quayWet;
    `+shader.fragmentShader.replace("#include <color_fragment>",`#include <color_fragment>
      if(houseUV.z>.5 && houseUV.z<3.5) {
        vec2 uv=houseUV.xy+plot*.44;
        vec3 texel;
        if(houseUV.z<1.5){
          vec2 joints=vec2(tenement.x+tenement.z,tenement.y)*vec2(.38,.53);
          texel=texture2D(courseMap,joints).rgb;
          float rainline=.31*clamp(1.08-tenement.y*.13,0.,1.);
          texel*=mix(vec3(1.),vec3(.51,.68,.46),rainline);
        }
        else if(houseUV.z<2.5)texel=texture2D(stuccoMap,uv*1.8).rgb;
        else texel=texture2D(tileMap,uv*1.75).rgb;
        diffuseColor.rgb*=clamp(texel*1.41+.057,.071,1.19);
        diffuseColor.rgb*=1.-.22*quayWet;
      }
      #ifdef DISTRICT_RELIEF
        diffuseColor.rgb*=valleyShadow(tenement,1.22);
      #endif
      #ifdef USE_INSTANCING
        float ground=.57+.43*smoothstep(-1.46,1.16,floorH);
        float upper=smoothstep(4.04,4.94,floorH)*(1.-step(4.951,floorH));
        float sill=smoothstep(1.68,2.32,floorH)*(1.-step(2.33,floorH));
        diffuseColor.rgb*=ground*(1.-.48*upper-.29*sill);
      #endif
    `).replace("#include <emissivemap_fragment>",`
      #include <emissivemap_fragment>
      if(houseUV.z>=3.5){
        float pane=fract(.18*plot.x+.127*plot.y+.173*houseUV.z);
        totalEmissiveRadiance+=vec3(1.,.436,.153)*smoothstep(.38,.73,pane)*quayNight;
      }`);
  };
  return mat;
}

function residence(k) {
  const c=new Cottage(),wall=plaster[k];
  const hip=k%3!==0,bay=k%2===1,shutter=[0x2e594f,0x834a3e,0x544e42,0x465960][k%4];
  const tiles=[0xbb6944,0xab553d,0x635958,0x975140][k%4];
  // The stone substructure continues past the deepest corner of a cut.
  c.box(stone,0,-4.78,.46,5.11,9.48,5.43);
  c.box(0xcbbfa6,0,-.091,.46,5.18,.227,5.51);
  for(const s of [-1,1])c.box(stone,2.28*s,-3.54,3.232,.39,7.23,.47);
  c.box(cream,0,.089,3.14,5.079,.274,.188);
  c.finish(1);
  // Load-bearing returns at the base of the house. Recessed mouths give
  // the retaining walls human scale where a flight of steps exposes them.
  for(const side of [-1,1]){
    const x=side*1.094;
    c.box(wood,x,-.961,3.191,.87,1.48,.068);
    c.box(iron,x,-.913,3.232,.711,1.327,.031);
    for(const a of [-1,1])c.box(cream,x+.487*a,-1.129,3.223,.102,1.12,.13);
    for(let j=0;j<7;j++){
      const p=(k,r)=>[x+r*cos(k*Math.PI/7),-.578+r*sin(k*Math.PI/7),3.275];
      c.face(j%2?cream:stone,p(j,.448),p(j,.572),p(j+1,.572),p(j+1,.448));
    }
    c.box(cream,x,-1.761,3.241,1.22,.082,.127);
  }
  c.finish(0);
  c.box(wall,0,1.16,0,4.75,2.39,4.16);
  c.box(wall,0,3.62,.126,4.91,2.59,4.34);
  if(bay)c.box(wall,.27,3.61,2.54,2.44,2.35,.7);
  if(!hip)for(const s of [1,-1])c.face(wall,[-2.45,4.89,s*2.17+.126],
    [2.45,4.89,s*2.17+.126],[0,6.95,s*2.17+.126]);
  c.finish(2);
  for(const s of [1,-1]){
    const a=hip?1.67:2.823,b=2.839;
    const ridge=(x,z)=>[x,hip?6.37:7.02,z+.15];
    const eave=(x,z)=>[x,4.952,z+.15];
    if(hip){
      c.face(tiles,eave(-b,s*2.5),eave(b,s*2.5),ridge(a,0),ridge(-a,0));
      c.face(tiles,eave(b*s,-2.5),eave(b*s,2.5),ridge(s*a,0));
    }else c.face(tiles,eave(b*s,-2.5),eave(b*s,2.5),ridge(0,2.5),ridge(0,-2.5));
  }
  if(bay)c.face(tiles,[-1.12,4.7,3.034],[1.64,4.7,3.034],[1.64,5.07,2.16],[-1.12,5.07,2.16]);
  c.finish(3);
  // The dark returns under the eaves and the bit of sky visible between
  // the wooden brackets stay legible even as the small window panes merge.
  c.box(wood,0,4.862,.151,5.63,.142,4.98);
  c.box(wood,0,2.34,.12,5.036,.174,4.61);
  if(bay)c.box(wood,.27,2.36,2.52,2.57,.18,.91);
  const panes=[];
  for(const s of [-1,1]){
    c.box(wood,s*2.366,3.61,2.28,.156,2.43,.123);
    c.box(wood,s*2.328,1.12,2.055,.193,2.36,.16);
    c.rod(wood,[.27+s*.91,1.42,2.06],[.27+s*.91,2.33,bay?2.83:2.268],.092,5);
    for(const h of [1.12,3.57])for(const l of [-1,1]){
      const z=l*1.05;
      const x=(h<2?2.39:2.46)*s;
      c.box(wood,x,h,z,.12,1.35,.825);
      panes.push([[x+.065*s,h+.49,z-.292],[x+.065*s,h-.52,z-.292],
        [x+.065*s,h-.52,z+.292],[x+.065*s,h+.49,z+.292]]);
    }
    c.box(iron,1.39*s,1.214,2.091,.651,1.05,.089);
    c.box(shutter,1.39*s,1.163,2.152,.539,.78,.028);
  }
  for(let i=0;i<4;i++){
    const x=(i-1.5)*1.11,z=bay && i>0 && i<3?2.907:2.305;
    c.box(wood,x,3.69,z,.785,1.49,.165);
    c.box(cream,x,2.975,z,.877,.11,.381);
    c.box(shutter,x-.438,3.66,z+.082,.181,1.36,.138);
    panes.push([[x-.294,3.12,z+.092],[x+.294,3.12,z+.092],[x+.294,4.25,z+.092],[x-.294,4.25,z+.092]]);
  }
  c.box(wood,-.11,.993,2.14,1.09,2.013,.22);
  c.box(shutter,-.11,.926,2.26,.88,1.83,.04);
  if(k%4!==1){
    c.box(cream,-1.085,5.956,-.841,.481,2.103,.554);
    c.box(wood,-1.085,7.009,-.841,.66,.154,.721);
  }
  if(k===4||k===6){
    c.box(wood,0,2.726,2.948,4.81,.125,1.271);
    c.box(wood,0,3.392,3.5,4.82,.096,.123);
    for(let j=-4;j<=4;j++)c.box(shutter,j*.562,3.093,3.5,.112,.67,.117);
  }
  c.finish(0);
  for(const [i,p] of panes.entries()){c.face(0x352b26,...p);c.finish(4+i);}
  return c.geometry();
}

// The existing tower shaft and conical lead cap define the levels. A wide
// viewing gallery, a ribbed roof and three rings of arched lights carry the
// lighthouse silhouette from the summit to the retaining courses below.
function galata(c) {
  const x=-74.88,z=335,h=36.159;
  const jade=0x296057,copper=0xc58536,basalt=0x584739;
  const at=(a,r,v)=>[x+r*cos(a),h+v,z+r*sin(a)];
  c.lathe(stone,x,h,z,[[-6,3.37],[-.23,3.31],[.148,3.13],[.43,2.94],[.62,2.75]],24);
  c.finish(1);
  for(const [v,r,b] of [[2,2.674,.123],[5.345,2.593,.104],[8.732,2.49,.151],
      [11.11,2.57,.133],[11.439,3.18,.194],[11.69,3.241,.08],[13.286,2.79,.18]]){
    c.lathe(cream,x,h,z,[[v-.043,r-.043],[v,r+.067],[v+b,r+.073],[v+b+.086,r-.052]],32);
  }
  for(const [v,r,num,w,H] of [[2.563,2.657,8,.345,1.58],[6.016,2.556,11,.36,1.67],[11.821,2.745,14,.379,1.151]]){
    for(let i=0;i<num;i++){
      const a=i*tau/num,point=(u,l,rise=0)=>at(a+u/r,r+rise,v+l);
      c.box(cream,...point(0,-.057),.182,.099,2*w+.23,-a);
      c.face(iron,point(-w,0),point(w,0),point(w,H),point(-w,H));
      c.grid(8,1,iron,(s,t)=>point(w*cos(PI*s),H+t*w*sin(PI*s)));
      c.finish(4+i%5);
      for(const s of [-1,1])c.box(stone,...point(s*(w+.047),H*.5),.117,H,.114,-a);
      c.grid(8,1,cream,(s,t)=>point((w+.112*t)*cos(PI*s),H+(w+.112*t)*sin(PI*s),.065));
      c.box(basalt,...point(0,H*.5,.035),.06,H,.041,-a);
      c.box(copper,...point(0,H*.7,.049),.036,.037,w*1.93,-a);
      c.finish(0);
    }
  }
  for(let j=0;j<32;j++){
    const a=tau*j/32;
    c.rod(stone,at(a,2.34,10.44),at(a,3.173,11.49),.112,5,.171);
    c.rod(jade,at(a,3.18,11.742),at(a,3.18,12.373),.045);
    c.rod(copper,at(a,3.18,12.373),at(a+tau/32,3.18,12.373),.047);
    c.rod(jade,at(a,2.974,13.514),at(a,.124,18.092),.021,5);
  }
  c.lathe(copper,x,h,z,[[18,.172],[18.24,.153],[18.451,.071],[18.642,.189],[18.817,.031],[19.704,0]],12);
  c.finish(0);
}

// The shore, the promenades and the perpendicular stairs use the same
// samples as the terrain, including the gap carrying the aqueduct.
function ramparts(quay,sites,ground) {
  const c=new Cottage();
  galata(c);
  for(let i=3;i<quay.length;i+=3){
    const a=quay[i-3],b=quay[i-1],x=quay[i],z=quay[i+2];
    const point=(h,l)=>[a-l,h,b],next=(h,l)=>[x-l,h,z];
    c.face(stone,point(-4.6,-1),next(-4.6,-1),next(-.99,-1),point(-.99,-1));
    c.face(0xccb28f,point(-.99,4.26),next(-.99,4.26),next(-.99,-1),point(-.99,-1));
    c.face(cream,point(-1.19,-1.03),next(-1.19,-1.03),next(-.95,-1.03),point(-.95,-1.03));
    if(i%9===0)c.box(stone,x+.986,-2.314,z,.926,3.18,1.14);
    if(i%51===0){
      for(let j=-2;j<=2;j++)c.box(wood,x+3.071,-1.241,z+j*.451,5.91,.194,.419);
      for(const j of [-1,1])c.box(iron,x+5.193,-2.31,z+j,.33,3.211,.382);
    }
  }
  c.finish(1);
  for(let i=0;i<sites.length;i+=8){
    const x=sites[i],z=sites[i+2],y=sites[i+1];
    ground.stamp(x,z,5.81,1,1.64);
    // Short connections along the contour make the old masonry continuous.
    const angle=sites[i+3], reach=3.12*sites[i+6]/4.16;
    let to=-1,best=13;
    for(let j=0;j<sites.length;j+=8){
      const [u,v]=spin(sites[j]-x,sites[j+2]-z,-angle);
      const score=u+1.56*Math.abs(v)+.18*Math.abs(sites[j+1]-y);
      if(u>4 && Math.abs(v)<3.6 && score<best){best=score;to=j;}
    }
    if(to<0)continue;
    const end=sites[to+1],n=Math.max(1,Math.ceil(Math.abs(y-end)*3.1));
    const pos=(k,h,depth)=>{
      const t=k/n;
      const r=reach+(3.12*sites[to+6]/4.16-reach)*t+depth;
      const a=angle+(sites[to+3]-angle)*t;
      return [x+t*(sites[to]-x)+r*sin(a),h,z+t*(sites[to+2]-z)+r*cos(a)];
    };
    for(let j=0;j<n;j++){
      const level=y+(end-y)*j/n,next=y+(end-y)*(j+1)/n;
      c.face(0xaca08d,pos(j,level,.42),pos(j+1,level,.42),pos(j+1,level,-.55),pos(j,level,-.55));
      c.face(stone,pos(j,level,.42),pos(j+1,level,.42),pos(j+1,level-4,.42),pos(j,level-4,.42));
      if(n!==1)c.face(cream,pos(j+1,level,-.55),pos(j+1,next,-.55),pos(j+1,next,.42),pos(j+1,level,.42));
    }
  }
  c.finish(1);
  return c.geometry();
}


// Cut the stairs down from the little villages to open-sided ferry sheds.
// The third sample of the northern profile is the dry boundary after the
// two submerged rows. Interpolate on it so docks follow the coves.
function landings(north,{cols,origin,villages}) {
  const c=new Cottage();
  for(const [id,axis] of villages.entries()){
    const xAt=i=>origin[0]+north[4*(cols*2+i)]/16;
    const zAt=i=>origin[2]+north[4*(cols*2+i)+2]/16;
    const x=xAt(axis),z=zAt(axis),a=Math.atan2(zAt(axis-1)-zAt(axis+1),xAt(axis+1)-xAt(axis-1));
    const point=(u,v,h)=>{
      const [dx,dz]=spin(u,v,a);
      return [x+dx,h,z+dz];
    };
    const box=(color,u,v,h,w,d,height)=>c.box(color,...point(u,v,h),w,height,d,a);
    // Follow the slight change of grade across each bay.
    const span=2+Math.floor((13+noise(id)*6)/(xAt(axis+1)-x));
    for(let j=axis-span;j<axis+span;j++){
      const edge=(k,v,h)=>[xAt(k),h,zAt(k)+v];
      const y=-1.329-.046*noise(j);
      c.face(stone,edge(j,.33,-4.9),edge(j,.33,y),edge(j+1,.33,y),edge(j+1,.33,-4.9));
      c.face(cream,edge(j,.33,y),edge(j,-4.28,y),edge(j+1,-4.28,y),edge(j+1,.33,y));
      if(j%2===0)c.box(stone,xAt(j),-2.71,zAt(j)+.41,.716,3.11,.799,a);
    }
    for(let j=0;j<11;j++){
      const top=.838-.197*j;
      box(j%2?0xaca18f:0xd0c1a5,0,-6.89+.46*j,top-1.08,2.67,.485,2.16);
      for(const s of [-1,1])box(cream,s*1.46,-6.89+.46*j,top-.48,.27,.485,1.79);
    }
    c.finish(1);
    const length=9.56+noise(id+81)*8.19,width=id%2?1.52:1.24;
    for(let j=0;j<4;j++){
      box(j%2?0x7b5136:0x8e6845,(j-1.5)*width*.5,length*.466,-1.62,.491*width,length+.87,.274);
    }
    for(const s of [-1,1])for(let i=0;i<6;i++){
      const d=length*(.03+.18*i);
      box(wood,s*(width-.071),d,-3.004,.226,.246,4.54);
      box(iron,s*(width-.071),d,-.952,.276,.29,.122);
      if(i>0 && i<5)c.rod(wood,point(s*width,d,-2.927),point(s*width,d+1.61,-1.703),.123,4);
    }
    const front=id%2?5.21:3.49;
    for(const s of [-1,1]){
      for(let j=0;j<3;j++){
        const d=front+2.34*j;
        box(wood,s*1.057,d,-.329,.167,.158,2.71);
        c.rod(wood,point(s*1.057,d,.304),point(s*.451,d,1.064),.049,4);
      }
      box(0x673c29,s*1.084,front+2.32,.981,.156,5.662,.18);
    }
    box(wood,0,front+2.3,1.73,.183,5.674,.17);
    c.finish(0);
    for(const s of [-1,1]){
      const q=(t,l)=>point(1.61*t*s,front-.54+5.64*l,1.817-.934*t);
      c.face(id%3===0?0x54827d:0xad4f2d,q(0,0),q(0,1),q(1,1),q(1,0));
    }
    c.finish(3);
    const bazaar=id%2?-5.33:6.21;
    for(const s of [-1,1]){
      for(const v of [-.24,-2.11])box(wood,bazaar+1.88*s,v,-.599,.107,.11,1.89);
      box(wood,bazaar+1.68*s,-1.414,-1.079,.734,1.104,.59);
    }
    const cover=(j,v)=>point(bazaar+j*.543-2.172,-2.5+v*2.69,.497-.42*v-.158*sin(PI*v));
    for(let j=0;j<8;j++)for(let t=0;t<3;t++){
      c.face(j%2?0xd3b994:id%2?0x2c614f:0x9b3826,cover(j,t/3),cover(j,(t+1)/3),cover(j+1,(t+1)/3),cover(j+1,t/3));
    }
    c.finish(0);
  }
  return c.geometry();
}

function retireFronts(root,boats) {
  const updates=[];
  // The verified peninsula cache batches all the old residential fronts,
  // plus one historic watchtower and the sailing fleet in two shared buffers.
  for(const name of ["Timber","Ashlar"]){
    const o=root.getObjectByName(name),g=o.geometry,p=g.attributes.position;
    const keep=new Uint8Array(p.count),index=[];
    if(name==="Timber"){
      for(const boat of boats)for(const part of boat.parts)
        if(part.mesh===o)keep.fill(1,part.first,part.first+part.count);
    }else{
      for(let i=0;i<p.count;i++)if(p.getY(i)>34.86 &&
        Math.hypot(p.getX(i)+210.88,p.getZ(i)+221)<2.86)keep[i]=1;
    }
    for(let j=0;j<g.index.count;j+=3){
      const a=g.index.getX(j),b=g.index.getX(j+1),c=g.index.getX(j+2);
      if(keep[a]&&keep[b]&&keep[c])index.push(a,b,c);
    }
    updates.push([g,index]);
  }
  const fronts=["HouseFronts","Terracotta","Limestone"].map(name=>root.getObjectByName(name));
  if(fronts.some(m=>!m))throw new Error("旧岸线缺少住宅组");
  return ()=>{
    for(const [g,index] of updates)g.setIndex(index);
    for(const mesh of fronts)mesh.visible=false;
  };
}

export function terraces(root,group,sites,quay,ground,sky,boats,north,profile) {
  const material=district(root,sky,ground.field),batches=[];
  const kit=new Mesh(ramparts(quay,sites,ground),material);
  group.add(decoration(kit,"Galata quay"));
  group.add(decoration(new Mesh(landings(north,profile),material),"Anatolian ferries"));
  for(let k=0;k<8;k++){
    const ids=[];
    for(let i=0;i<sites.length;i+=8)if(sites[i+7]===k)ids.push(i);
    const batch=new InstancedMesh(residence(k),material,ids.length);
    const color=new Color(),m=new Matrix4(),v=new Vector3();
    for(const [j,i] of ids.entries()){
      m.makeRotationY(sites[i+3]).scale(v.set(sites[i+4]/4.91,sites[i+5]/4.95,sites[i+6]/4.16));
      batch.setMatrixAt(j,m.setPosition(sites[i],sites[i+1],sites[i+2]));
      const grain=.78+.57*noise(i);
      batch.setColorAt(j,color.setRGB(grain,grain*(.94+.11*noise(j)),grain*(.89+.22*noise(i+2))));
    }
    group.add(decoration(batch,"Harbour courtyards"));
    batches.push({mesh:batch});
  }
  const retire=retireFronts(root,boats?.length?boats:readHarbourShips(root));
  const draw=frameLots(batches);
  return ()=>{
    retire();
    root.frameTerraces=camera=>draw(camera.position,"high",camera);
  };
}
