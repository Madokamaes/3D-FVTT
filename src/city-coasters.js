import { Color, DataTexture, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, InstancedMesh, Matrix4,
  MeshStandardMaterial, RedFormat, Sphere, Vector3, Vector4 } from "three";
import { Carving, decoration, brass, gold, ivory, noise, oak, patina, tau, walnut } from "./city-craft.js";
import { windField } from "./vegetation.js";
import { SHORE_SEA_LEVEL } from "./water-shaders.js";

const {sin,cos,PI,pow}=Math;
const teak=0x996442, lime=0xefce97, pitch=0x442c29, hemp=0xc19863;
const zAt=t=>-3.07+6.47*t;
const beam=t=>.871*pow(Math.max(0,sin(PI*t)),.707)*(1.047-.19*t);
const rail=t=>.625+.159*(2*t-1)**2+.31*t**6;

function curve(draw,p,n,r,tint) {
  let a=p(0);
  for(let j=1;j<=n;j++){
    const b=p(j/n);
    draw.rod(tint,a,b,r,5);
    a=b;
  }
}

function hull(sailing) {
  const c=new Carving();
  const boards=[pitch,0x543327,0x7a4327,teak,0xa36b3e,walnut,0x9b6333,patina,gold,teak];
  for(const s of [-1,1]){
    // A shallow planked hull, with a real hollow between the two gunwales.
    const point=(t,j)=>{
      const [h,k]=[[-.33,.04],[-.16,.52],[.05,.76],[.24,.922],[.35,.951],[.37,.99],
        [.51,1],[.66,1.03],[.83,1.037],[.91,1.018],[1,1.05],[1,.943],[.53,.856]][j];
      return [s*beam(t)*k,h*rail(t),zAt(t)];
    };
    for(let j=0;j<12;j++)c.grid(22,1,boards[j]??walnut,(t,v)=>point(t,j+v));
    for(const j of [3,5,7,9]){
      c.grid(22,2,(u,v)=>v===1?oak:pitch,(t,v)=>{
        const a=point(t,j);
        a[1]+=.023*(2*v-1);a[0]+=s*(.009+.017*sin(PI*v));
        return a;
      });
    }
    curve(c,t=>point(t,10),17,.033,lime);
    const bow=[s*.02,1.487,3.706];
    c.rod(walnut,point(1,0),[s*.02,.814,3.44],.083,6);
    c.rod(walnut,[s*.02,.746,3.43],bow,.105,7,.063);
    c.rod(gold,[s*.02,1.329,3.65],bow,.082,6,.047);
    // Standing rigging and thole pins.
    for(const t of [.23,.35,.657,.82]){
      const foot=point(t,10);
      c.rod(pitch,foot,[foot[0],foot[1]+.143,foot[2]],.039,5,.027);
      if(sailing && t<.6)c.rod(hemp,foot,[0,4.448,-.169],.012,5);
    }
    if(!sailing)for(let k=0;k<2;k++){
      const x=s*(.347+.089*k),z=.341;
      c.rod(oak,[x,.833,z-1.779],[x,.93,z+1.349],.018);
      c.box(lime,x,.948,z+1.54,.078,.032,.487);
    }
  }
  // Thwarts, curved foredeck, two coopered barrels and a coil of line.
  for(let j=0;j<11;j++)c.grid(1,22,j%2?walnut:0x643e2d,(u,t)=>
    [((j+.03+u*.94)*2/11-1)*beam(t)*.91,.368,zAt(t)]);
  c.grid(1,22,pitch,(u,t)=>[(u*2-1)*beam(t)*.91,.344,zAt(t)]);
  for(let j=0;j<6;j++){
    const t=.146+.132*j;
    c.box(j%2?teak:oak,0,.549,zAt(t),1.91*beam(t),.067,.245);
  }
  c.grid(4,6,(u,v,i,j)=>j%2?oak:teak,(u,v)=>{
    const t=.768+v*.232;
    return [(u*2-1)*beam(t),rail(t)*.849,zAt(t)];
  });
  if(sailing)for(const x of [-.277,.263]){
    c.lathe(teak,x,.568,-1.058,[[0,.196],[.23,.223],[.522,.195],[.537,.176],[.527,0]],10);
    for(const h of [.058,.36,.467])c.lathe(pitch,x,.568,-1.058,[[h,.228],[h+.037,.228]],10);
    for(let j=0;j<10;j++){
      const a=tau*j/10;
      c.rod(walnut,[x+.203*cos(a),.62,-1.058+.203*sin(a)],[x+.209*cos(a),1.08,-1.058+.209*sin(a)],.009,4);
    }
  }
  for(let i=0;i<4;i++)c.torus(hemp,sailing?.344:0,.608+i*.009,.431,.086+i*.024,.015,12,4);
  if(sailing){
    c.lathe(walnut,0,.38,-.169,[[0,.133],[.51,.106],[4.765,.047],[4.777,0]],9);
    c.rod(teak,[.05,.958,2.873],[.05,5.39,-1.214],.051,8,.034);
    c.rod(brass,[.05,5.276,-1.1],[.05,5.41,-1.229],.05,8,.038);
    c.rod(hemp,[0,4.76,-.169],[0,1.304,3.628],.011);
    c.rod(hemp,[0,4.76,-.169],[0,.75,-3.06],.014);
    c.rod(hemp,[.058,1.047,-2.671],[0,.75,-3.06],.019);
    for(let i=0;i<5;i++)c.torus(hemp,0,.795+.039*i,-.169,.111,.021,10,4);
    for(const s of [-1,1])c.rod(hemp,[s*.773,.644,-.79],[.058,1.047,-2.671],.009,4);
  }else{
    c.box(pitch,0,.768,-1.96,.98,.225,.61);
    for(let i=0;i<5;i++)c.box(teak,-.38+.19*i,.893,-1.96,.18,.047,.62);
    for(const x of [-.317,.317])c.box(hemp,x,.924,-1.96,.033,.031,.68);
    c.rod(oak,[.53,.499,-2.22],[1.317,1.128,-3.7],.044,6,.034);
    c.rod(walnut,[.53,.548,-2.22],[.1,.05,-1.51],.071);
  }
  return c.geometry();
}

function lateen() {
  const c=new Carving(),weight=[];
  // Cut panels on a diagonal spar. The leech and foot move with the wind
  // while the luff, tack and clew remain tied to the wooden frame.
  c.grid(25,16,(u,v,i)=>i%4===1?0xeadbc3:ivory,(u,v)=>{
    const sag=u*(1-u),billow=sin(u*PI)*sin(PI*(v*.77+.136))*(1-v);
    weight.push(billow);
    return [.062+.616*billow+.028*sin(34*u+4*v)*billow,
      1.048+v*4.29-.113*sag*(1-v),
      ((1-u)*2.763-u*2.676)*(1-v)-1.174*v+.081*u*sin(v*PI)];
  });
  const cloth=c.p.length/3;
  // A split wool pennant, also pinned to the yard.
  c.grid(12,3,0xae2b1e,(u,v)=>{
    weight.push(1.55*u);
    return [.05+.115*sin(tau*u)*u,5.31-.32*v-.18*u+.14*sin(u*7.),-1.184-u*(1.31-.39*sin(v*PI)*u**3)];
  });
  const g=c.geometry();
  for(let j=cloth;j<c.p.length/3;j++)g.attributes.uv.setXY(j,-1,-1);
  g.setAttribute("billow",new Float32BufferAttribute(weight,1));
  return g;
}

function vesselMaterial(sail,uniforms,planks) {
  const m=new MeshStandardMaterial({name:sail?"Lateen linen":"Cedar and pine tar",
    vertexColors:true,side:DoubleSide,roughness:sail?.86:.674});
  m.onBeforeCompile=shader=>{
    const shared="varying vec3 shipCoord; varying vec2 rigUV;\n";
    shader.vertexShader=shared+(sail?windField+"\nattribute float billow;\n":"")+shader.vertexShader.replace(
      "#include <begin_vertex>",`#include <begin_vertex>
        shipCoord=position;rigUV=uv;
      `+(sail?`
        vec3 origin=(modelMatrix*instanceMatrix[3]).xyz;
        float gust=fieldWind(origin.xz);
        float wave=sin(dot(position.yz,vec2(-1.46,3.28))+origin.z-fieldPhase*31.);
        transformed.x+=billow*(.256*gust+.086*wave);
        transformed.z+=billow*(.049*wave-.037*gust);
        transformed.y+=billow*.044*sin(wave+position.z);
      `:""));
    if(sail)shader.uniforms.fieldPhase=uniforms.fieldPhase;
    if(planks)shader.uniforms.cedarScan={value:planks};
    shader.fragmentShader=shared+(planks?"uniform sampler2D cedarScan;\n":"")+shader.fragmentShader.replace("#include <color_fragment>",`
      #include <color_fragment>
      vec3 timber=shipCoord*vec3(3.7,41.7,1.9);
      float band=timber.y+1.8*timber.x+.72*sin(timber.z*2.1+timber.x);
      float grain=sin(band*4.+.83*sin(band*.8+timber.z));
      float fade=1.-smoothstep(.002,.051,length(fwidth(shipCoord)));
    `+(sail?`
      vec2 aa=clamp(fwidth(rigUV),vec2(.0001),vec2(.08));
      if(rigUV.x>-.5){
        float edge=min(abs(rigUV.x-.025),abs(rigUV.x-.975));
        float ribbon=max(1.-smoothstep(.014-aa.x,.014+aa.x,edge),
          1.-smoothstep(.013-aa.y,.013+aa.y,abs(rigUV.y-.036)));
        float cord=1.-smoothstep(.008-aa.y,.008+aa.y,abs(rigUV.y-.077));
        float seam=abs(fract(5.*rigUV.x+.5)-.5);
        float stitch=1.-smoothstep(.014-aa.x*2.5,.014+aa.x*2.5,seam);
        diffuseColor.rgb*=mix(vec3(1.),vec3(.036,.29,.28),cord);
        diffuseColor.rgb*=mix(vec3(1.),vec3(.476,.067,.038),ribbon);
        diffuseColor.rgb*=.83+.1*smoothstep(1.,3.18,shipCoord.y)+.069*fade*grain-.21*stitch;
      }
    `:`
      ${planks?"vec3 wood=texture2D(cedarScan,vec2(shipCoord.z*.354+shipCoord.x*.116,shipCoord.y*.81+shipCoord.x*.23)).rgb;diffuseColor.rgb*=.55+1.43*wood;":""}
      diffuseColor.rgb*=(.62+.38*smoothstep(.056,.61,shipCoord.y))*(1.+.136*grain*fade);
    `));
  };
  m.customProgramCacheKey=()=>"coaster/"+sail+"/"+!!planks;
  return m;
}

function waterline(root,fleet) {
  const mat=root.getObjectByName("Strait")?.material;
  if(!mat?.defines?.FVTT_CITY_SEA || fleet.length>48)return;
  const size=512;
  const ids=new Uint8Array(size*size),nearest=new Float32Array(ids.length).fill(96);
  const anchors=Array.from({length:48},()=>new Vector4());
  for(const [i,b] of fleet.entries()){
    const u=(b.x+root.position.x+260)*.5,v=(b.z+root.position.z+165)*.5;
    for(let x=Math.floor(u)-5;x<=u+5;x++)for(let z=Math.floor(v)-5;z<=v+5;z++){
      const dx=2*(x+.5-u),dz=2*(z+.5-v);
      const dist=((dx*b.fz-dz*b.fx)**2+(.34*(dx*b.fx+dz*b.fz))**2)/(b.scale*b.scale);
      const k=z*size+x;
      if(dist>12 || x<0 || z<0 || x>=size || z>=size || dist>=nearest[k])continue;
      ids[k]=i+1;nearest[k]=dist;
    }
    b.waterline=anchors[i];
  }
  const texture=new DataTexture(ids,size,size,RedFormat);
  texture.needsUpdate=true;
  mat.defines.FVTT_COASTERS=1;
  mat.uniforms.boatCells={value:texture};
  mat.uniforms.boatAnchors={value:anchors};
  mat.addEventListener("dispose",()=>texture.dispose());
}

// Use the old bearings, wave probes and hull pivots. Only those validated
// triangles are retired, never adjacent jetties in the same timber batch.
export function fitCoasters(boats,root,uniforms,board) {
  const retire=new Map(),scale=new Vector3(),color=new Color();
  const wood=vesselMaterial(false,uniforms,board.getObjectByName("City_Shipyard-1_19")?.material.map);
  for(const sailing of [false,true]){
    const row=boats.filter(b=>(b.parts.length>1)===sailing);
    if(!row.length)continue;
    const sheets=sailing?[new InstancedMesh(lateen(),vesselMaterial(true,uniforms),row.length)]:[];
    const parts=[new InstancedMesh(hull(sailing),wood,row.length),...sheets];
    for(const [j,b] of row.entries()){
      // Two small lighters in the original panorama intersected a lateen
      // hull. Move their mooring points and all five of their probes as one.
      if(!sailing && Math.abs(b.z+143.98)<.2)b.z-=6.48;
      if(!sailing && Math.abs(b.z+144.5)<.2)b.x-=3.07;
      const base=new Matrix4().makeRotationY(Math.atan2(b.fx,b.fz));
      base.scale(scale.setScalar(b.scale)).setPosition(b.x,SHORE_SEA_LEVEL,b.z);
      const tint=color.setRGB(.81+.28*noise(j),.64+.36*noise(j+12),.53+.46*noise(j+21)).clone();
      b.outfit={parts,j,base,tint,bounds:new Sphere(new Vector3(),b.scale*(sailing?7.1:5.13)+.35)};
      for(const o of parts){
        o.setMatrixAt(j,base);
        o.setColorAt(j,tint);
      }
      for(const {mesh,first,count} of b.parts){
        if(!retire.has(mesh))retire.set(mesh,new Uint8Array(mesh.geometry.attributes.position.count));
        retire.get(mesh).fill(1,first,first+count);
      }
    }
    for(const o of parts){
      o.instanceMatrix.setUsage(DynamicDrawUsage);
      o.instanceColor.setUsage(DynamicDrawUsage);
      o.frustumCulled=false;
      root.add(decoration(o,"Golden Horn / "+o.material.name));
    }
  }
  for(const [mesh,mask] of retire){
    const g=mesh.geometry,indices=[];
    for(let i=0;i<g.index.count;i+=3){
      const a=g.index.getX(i),b=g.index.getX(i+1),c=g.index.getX(i+2);
      if(!mask[a] || !mask[b] || !mask[c])indices.push(a,b,c);
    }
    if(indices.length)g.setIndex(indices);
    else mesh.visible=false;
  }
  waterline(root,boats);
}

const transform=new Matrix4();
export function floatCoaster(boat,pose,origin,frustum) {
  const {parts,j,base,tint,bounds}=boat.outfit;
  if(pose)transform.multiplyMatrices(pose,base);
  else transform.copy(base);
  const e=transform.elements;
  boat.waterline?.set(origin.x+e[12],origin.z+e[14],e[8],e[10]);
  // Keep the wave and reflection state continuous even outside the lens.
  // Only compact the hull and sail transforms submitted to the colour pass.
  if(j===0)for(const part of parts){
    part.count=0;
    part.instanceMatrix.needsUpdate=part.instanceColor.needsUpdate=true;
  }
  bounds.center.setFromMatrixPosition(transform).add(origin);
  if(frustum && !frustum.intersectsSphere(bounds))return;
  for(const part of parts){
    part.setMatrixAt(part.count,transform);
    part.setColorAt(part.count++,tint);
  }
}
