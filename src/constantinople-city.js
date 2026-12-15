import { refreshStaticBounds } from "./static-bounds.js";
import { ensureSharedWorldPos } from "./camera-occlusion-fade.js";
import { bindCityGround } from "./city-ground.js";
import city from "./data/constantinople-city.json" with {type:"json"};

// The exporter splits every quad at UV seams. Average normals across those
// splits without welding positions, changing the atlas or rounding cornices.
function smoothSeams(geometry, minDot) {
  const {position:p, normal:n}=geometry.attributes;
  if (!p || !n) return;
  const heads=new Map(), next=new Int32Array(p.count);
  const original=new Float32Array(n.count*3);
  for (let i=0;i<p.count;i++) {
    const x=Math.round(p.getX(i)*1024), y=Math.round(p.getY(i)*1024), z=Math.round(p.getZ(i)*1024);
    const hash=Math.imul(x,73856093)^Math.imul(y,19349663)^Math.imul(z,83492791);
    next[i]=heads.get(hash) ?? -1;
    heads.set(hash,i);
    original[3*i]=n.getX(i); original[3*i+1]=n.getY(i); original[3*i+2]=n.getZ(i);
  }
  for (const head of heads.values()) {
    if (next[head]<0) continue;
    for (let i=head;i>=0;i=next[i]) {
      const a=original[3*i], b=original[3*i+1], c=original[3*i+2];
      let x=0,y=0,z=0;
      for (let j=head;j>=0;j=next[j]) {
        if (p.getX(i)!==p.getX(j) || p.getY(i)!==p.getY(j) || p.getZ(i)!==p.getZ(j)) continue;
        const u=original[3*j], v=original[3*j+1], w=original[3*j+2];
        if (a*u+b*v+c*w>=minDot) { x+=u; y+=v; z+=w; }
      }
      const length=Math.hypot(x,y,z);
      if (length>1e-6) n.setXYZ(i,x/length,y/length,z/length);
    }
  }
  n.needsUpdate=true;
}

// The far bank's old vertex tint used three intersecting sine waves.
// Keep the photographed grass texture and vary its tint with the slope.
function finishHills(g) {
  smoothSeams(g,0);
  const {position:p, normal:n, color}=g.attributes;
  if (!color) return;
  for (let i=0;i<p.count;i++) {
    const slope=Math.min(1,Math.max(0,1-n.getY(i))*4);
    const ridge=Math.min(1,Math.max(0,p.getY(i)/95));
    color.setXYZ(i,.72+.13*slope+.06*ridge,.77-.025*slope+.04*ridge,.55+.055*slope+.085*ridge);
  }
  color.needsUpdate=true;
}

// The decorative wall extensions use separate four-vertex quads. Each
// block front is followed by a 0.015-cell lip. At this distance an upward
// normal on the lip reads as a flashing white dash across the dark wall.
function finishRamparts(g) {
  const {position:p, normal:n}=g.attributes;
  for (let i=4;i+3<p.count;i+=4) {
    if (n.getY(i)<.9 || Math.abs(n.getY(i-4))>.1) continue;
    const width=Math.hypot(p.getX(i)-p.getX(i+3),p.getZ(i)-p.getZ(i+3));
    if (width<.013 || width>.017) continue;
    const x=n.getX(i-4), z=n.getZ(i-4);
    for (let k=i;k<i+4;k++) n.setXYZ(k,x,.12,z);
  }
  n.needsUpdate=true;
}

// The panorama uses the old camp origin. Keep only the opposite banks and
// sea within the new playable extent. Never leave a second town above it.
export async function retainFarBanks(root,signal,boats=[]) {
  const [dx,dz]=city.offset;
  root.position.set(dx,0,dz);
  const coast=city.shore;
  const inside=(x,z,margin=16)=>{
    x+=dx; z+=dz;
    if (z<coast[0][0]-margin || z>655) return false;
    let i=1;
    while(i<coast.length-1 && z>coast[i][0]) i++;
    const a=coast[i-1],b=coast[i],t=Math.max(0,(z-a[0])/(b[0]-a[0]));
    return x>a[1]+t*(b[1]-a[1])-margin && x<a[2]+t*(b[2]-a[2])+margin;
  };
  // The cut line may pass between a hull and its rigging. Classify
  // all of their triangles by the same mooring point.
  const vesselMask=new Map();
  for(const boat of boats) {
    boat.hidden=inside(boat.x,boat.z,22);
    for(const {mesh,first,count} of boat.parts) {
      if(!vesselMask.has(mesh)) vesselMask.set(mesh,new Int8Array(mesh.geometry.attributes.position.count));
      vesselMask.get(mesh).fill(boat.hidden?-1:1,first,first+count);
    }
  }
  for (const obj of root.children) {
    if(!obj.isMesh)continue;
    const name=obj.material.name;
    if(name==="Grassland"){finishHills(obj.geometry);continue;}
    if(name==="Strait"){
      // This long translucent sheet spans both sides of the camera. Its
      // bounding centre cannot sort against a nearby lantern or the dome.
      // Keep opaque depth testing and draw it first in the transparent pass.
      obj.renderOrder=-100;
      continue;
    }
    if(/^(RampartStone|RampartWalk|BondingBrick|VergeFerns|LandVerge)$/.test(name)){
      obj.visible=false;
      continue;
    }
    const g=obj.geometry,p=g.attributes.position;
    if(name==="PeninsulaGround"){
      // Keep the unbroken survey terrain just below the quay and pier deck.
      for(let i=0;i<p.count;i++){
        const x=p.getX(i),z=p.getZ(i);
        if(z+dz<684 && inside(x,Math.min(z,655-dz),22)){
          const blend=Math.min(1,Math.max(0,(z+dz-655)/29));
          const y=p.getY(i);
          p.setY(i,Math.min(y,-.24)*(1-blend)+y*blend);
        }
      }
      p.needsUpdate=true;
      g.computeVertexNormals();
    } else {
      const keep=[], index=g.index, ships=vesselMask.get(obj);
      for(let k=0;k<(index?.count??p.count);k+=3){
        const i=index?index.getX(k):k,j=index?index.getX(k+1):k+1,l=index?index.getX(k+2):k+2;
        const keepFace=ships?.[i] ? ships[i]>0 :
          !inside((p.getX(i)+p.getX(j)+p.getX(l))/3,(p.getZ(i)+p.getZ(j)+p.getZ(l))/3,22);
        if(keepFace) keep.push(i,j,l);
      }
      if(!keep.length){obj.visible=false;continue;}
      g.setIndex(keep);
    }
    refreshStaticBounds(g);
    await new Promise(resolve=>setTimeout(resolve,0));
    signal?.throwIfAborted();
  }
}

// The coast is in pre-expansion grid units. Clear its old hillside where the
// street-level quarter now stands. Keep the surrounding hills, sea and ramparts.
export async function fitPeninsula(root, signal, detailed=false) {
  const [dx,dz] = [36,140];
  root.position.set(dx,0,dz);
  const distance = (x,z) => Math.max(-dx-x,x-108,-dz-z,z);
  const ground=root.getObjectByName("PeninsulaGround").geometry;
  const points=ground.attributes.position;
  // Interpolate original triangle heights once. Apply the same displacement
  // to buildings and their supporting terrain, with a broad transition to
  // the surrounding ridge instead of cutting a vertical trench at the edge.
  const field=new Float32Array(300*300);
  const at=(x,z)=>(z+215)*300+x+110;
  for (let i=0;i<ground.index.count;i+=3) {
    const a=ground.index.getX(i),b=ground.index.getX(i+1),c=ground.index.getX(i+2);
    const x=points.getX(a),z=points.getZ(a);
    if (distance(x,z)>76) continue;
    const u=points.getX(b)-x,v=points.getZ(b)-z,r=points.getX(c)-x,t=points.getZ(c)-z;
    const det=u*t-r*v;
    if (Math.abs(det)<1e-7) continue;
    for(let k=Math.max(-215,Math.ceil(z+Math.min(0,v,t)));k<=Math.min(84,z+Math.max(0,v,t));k++)
      for(let j=Math.max(-110,Math.ceil(x+Math.min(0,u,r)));j<=Math.min(189,x+Math.max(0,u,r));j++) {
        const f=((j-x)*t-(k-z)*r)/det, g=((k-z)*u-(j-x)*v)/det;
        if(f>=-1e-5 && g>=-1e-5 && f+g<=1.00001)
          field[at(j,k)]=points.getY(a)*(1-f-g)+points.getY(b)*f+points.getY(c)*g;
      }
  }
  let start = performance.now();
  const falloff=d=>{
    const f=Math.max(0,(d-4)/49);
    return 1-f*f*(3-2*f);
  };
  const monasteryShift=field[at(-14,-158)]*(1-falloff(18))-field[at(-14,-151)];
  for (const mesh of root.children) {
    if (!mesh.isMesh) continue;
    const name=mesh.material.name, g=mesh.geometry, p=g.attributes.position;
    if (name==="RampartStone") { finishRamparts(g); continue; }
    if (name==="Grassland") {
      finishHills(g);
      await new Promise(resolve=>setTimeout(resolve,0));
      signal?.throwIfAborted();
      continue;
    }
    const land=name==="PeninsulaGround" || name==="LandVerge";
    if (!land && !/^(Limestone|Ashlar|Lead|HouseFronts|Terracotta|TreeCrowns|Timber|Canvas)$/.test(name)) continue;
    const rigid = detailed && (name==="HouseFronts" || name==="Terracotta" || name==="Ashlar");
    const originalY=rigid ? Float32Array.from({length:p.count},(_,i)=>p.getY(i)) : null;
    for (let i=0;i<p.count;i++) {
      const x=p.getX(i),z=p.getZ(i),d=distance(x,z);
      if (d>=53) continue;
      // The old monastery in build-city.py would straddle the new north
      // street. Move its foundation, drum and apses together onto the ridge.
      if (!land && (x+14)**2+(z+151)**2<13**2) {
        p.setZ(i,z-7);
        p.setY(i,p.getY(i)+monasteryShift);
        continue;
      }
      const w=falloff(d);
      const j=Math.floor(x),k=Math.floor(z),a=x-j,b=z-k;
      const base=land ? p.getY(i) : (1-b)*((1-a)*field[at(j,k)]+a*field[at(j+1,k)])+
        b*((1-a)*field[at(j,k+1)]+a*field[at(j+1,k+1)]);
      p.setY(i,p.getY(i)-w*(base+.065));
    }
    // Survey the average displacement once per box or hip. Applying it to
    // the whole piece keeps cornices horizontal while the graded roads slope.
    if (rigid) {
      const roof=name==="Terracotta", size=roof?14:20;
      const same=(a,b)=>p.getX(a)===p.getX(b) && p.getZ(a)===p.getZ(b);
      for(let i=0;i+size<=p.count;) {
        if(roof ? !(same(i,i+11)&&same(i+1,i+3)&&same(i+4,i+7)&&same(i+8,i+10)) :
          !(same(i,i+3)&&same(i+1,i+2)&&same(i+1,i+4)&&same(i+5,i+8)&&same(i+9,i+12))) {i++;continue;}
        const d=distance(p.getX(i),p.getZ(i));
        if(d>=4 && d<62) {
          let dy=0;
          for(const j of (roof?[0,1,4,8]:[0,4,8,12]))dy+=(p.getY(i+j)-originalY[i+j])*.25;
          for(let k=i;k<i+size;k++)p.setY(k,originalY[k]+dy);
          // Continue the house plinth below the downhill edge of the street.
          if(name==="Ashlar" && originalY[i+2]-originalY[i]<5)
            for(let k=i;k<i+16;k+=4)for(const j of [k,k+1])p.setY(j,p.getY(j)-2.4);
        }
        i+=size;
      }
      g.computeVertexNormals();
    }
    p.needsUpdate=true;
    if (land) {
      g.computeVertexNormals();
      smoothSeams(g,0);
    }
    else {
      const index=g.index, count=index?.count ?? p.count;
      const vertex=i=>index ? index.getX(i) : i;
      const inside=i=>distance(p.getX(i),p.getZ(i)) < 5;
      const keep=[];
      for(let i=0;i<count;i+=3) {
        const a=vertex(i),b=vertex(i+1),c=vertex(i+2);
        if (!inside(a) && !inside(b) && !inside(c)) keep.push(a,b,c);
      }
      g.setIndex(keep);
    }
    refreshStaticBounds(g);
    if(performance.now()-start>8) {
      await new Promise(resolve=>setTimeout(resolve,0));
      signal?.throwIfAborted();
      start=performance.now();
    }
  }
}

const masonry=`
// Stains accumulate above the water line and under the lower brick courses.
// Use the stone UV for pores, world coordinates for coherent weathering.
float mortarNoise(vec2 uv) {
  vec2 i=floor(uv),f=fract(uv); f=f*f*(3.-2.*f);
  vec4 dots=vec4(dot(i,vec2(128.71,317.53)))+vec4(0.,128.71,317.53,446.24);
  vec4 h=fract(sin(dots)*4375.63);
  return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);
}
vec3 patina(vec3 p,vec3 color) {
  vec2 seam=vec2(p.x+p.z,.82*p.y);
  float slow=mortarNoise(seam*vec2(.29,.64));
  float pores=mortarNoise(seam*vec2(1.47,2.3));
  float drip=mortarNoise(seam*vec2(3.48,.54));
  float tide=1.-smoothstep(-.1,.34+.56*slow+.44*pores,p.y);
  float lichen=smoothstep(.42,.94,pores*.54+slow*.32+drip*.31)*tide;
  return color*mix(vec3(.78,.74,.69),vec3(1.15,1.09,.94),slow)
    *mix(vec3(1.),vec3(.59,.62,.58),tide)*mix(vec3(1.),vec3(.4,.59,.23),lichen);
}`;
const observatory=height=>`vec3 jewelLight(vec3 p) {
  vec3 d=p-vec3(157.,${height}.,225.);
  vec2 polar=abs(d.xz);
  float border=abs(length(polar)-15.);
  float torch=length(polar-vec2(10.61,10.61));
  float node=min(torch,length(polar-vec2(15.,0.)));
  float caustic=exp(-.11*dot(polar,polar))+.34*exp(-.08*node*node);
  float path=1./(1.+border*border*1.5);
  float lift=1.-smoothstep(3.,12.,d.y);
  float bounce=(.028*path+.41*caustic+.063*exp(-.012*dot(polar,polar)))*lift;
  return vec3(.055,.79,1.48)*bounce;
}`;

// The fittings atlas is private to this board. Illuminate recessed panes,
// leaving shutters, fabric, paving and vegetation on the same draw untouched.
function lightCity(material, glow, peninsula, raised) {
  if(!glow || !material?.map) return;
  const stars=observatory(2);
  const panes=material.name==="City inlay";
  const stone=material.name==="City fortress ashlar";
  const previous=material.onBeforeCompile, key=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>key+"/city-lamps/"+panes+peninsula+stone+raised;
  material.onBeforeCompile=function(shader,renderer) {
    previous.call(this,shader,renderer);
    ensureSharedWorldPos(shader);
    shader.uniforms.uPaneGlow=glow;
    shader.fragmentShader="uniform float uPaneGlow;\n"+(stone?masonry:"")+(peninsula&&!raised?stars:"")+shader.fragmentShader.replace(
      "#include <emissivemap_fragment>", `#include <emissivemap_fragment>
      ${stone?"diffuseColor.rgb=patina(fvttSharedWorldPos,diffuseColor.rgb);":""}
      ${peninsula&&!raised?`if(abs(fvttSharedWorldPos.x-157.)<43. && abs(fvttSharedWorldPos.z-225.)<47.){
        totalEmissiveRadiance+=jewelLight(fvttSharedWorldPos)*(.38+uPaneGlow)*(.27+diffuseColor.rgb);
      }`:""}
      if (uPaneGlow>0. && fvttSharedWorldPos.z<${peninsula?"556.":"140."}) {
        vec3 place=fvttSharedWorldPos-${peninsula?"vec3(100.,0.,416.)":"vec3(0.)"};
        float glow=0.;
        if (place.x>51. && place.x<93. && place.z>10. && place.z<58.) {
          // The rings light the stone beneath them and the bases of the piers.
          vec2 fromRing=vec2(abs(place.x-72.),place.z);
          fromRing.y-=clamp(round((place.z-33.)/12.5),-1.,1.)*12.5+33.;
          vec2 sideRing=fromRing-vec2(15.,0.);
          glow=.54/(1.+.034*dot(fromRing,fromRing))+.27/(1.+.09*dot(sideRing,sideRing));
          glow*=1.-.78*smoothstep(3.,15.,place.y);
        }
        totalEmissiveRadiance+=diffuseColor.rgb*glow*vec3(1.,.50,.18)*uPaneGlow;
      }
      ${panes ? `vec2 bay=floor(vMapUv*4.);
      float tile=bay.x+4.*bay.y;
      if (uPaneGlow>0. && (tile<2.5 || (tile>8.5 && tile<11.5))) {
        vec2 cell=fract(vMapUv*4.);
        float pane=step(.105,cell.x)*step(cell.x,.895)*step(.11,cell.y)*step(cell.y,.89);
        float shine=tile<2.5 ? 1.-smoothstep(.013,.052,diffuseColor.r)
          : smoothstep(.07,.56,diffuseColor.g);
        totalEmissiveRadiance+=uPaneGlow*pane*shine*vec3(.74,.32,.083);
      }` : ""}`);
  };
}

export function bindBasilica(source, uniforms, peninsula=false, descriptor) {
  const vault=[], orbits=[], materials=new Set();
  let survey,terrain;
  source.traverse(o=>{
    if(o.name.startsWith("Botanical_"))o.visible=false;
    if(o.material?.name==="Library ground transition atlas")survey=o.material.map;
    if(o.material?.name==="City orchard ground")terrain=o.material;
    if(peninsula && o.name==="City_ShadowHull" && o.isMesh){
      Object.assign(o.material,{transparent:false,opacity:1,colorWrite:false,depthWrite:false,depthTest:false,fog:false});
      o.raycast=()=>{};
      return;
    }
    const orbit=peninsula && o.isMesh && /^City_Orbit(190|225)x(\d)_/.exec(o.name);
    if(orbit){
      // Each orbit has a brass and an enamel draw with one shared pivot.
      // The pivot is in exported metres, before the scene-origin transform.
      const cx=(157-152)*1.524,cz=(Number(orbit[1])-584)*1.524;
      o.geometry.translate(-cx,0,-cz);
      o.position.set(cx,0,cz);
      o.userData.sceneShadowReceiver=false;
      orbits.push([o,[.022,-.039,.064,-.047,.095][Number(orbit[2])]]);
    }
    if(peninsula && o.isMesh && /^City_(Ward|Bastion|Towers|Quays|Lanes|Meridian|Divan|Shipyard|Gates|BathGarden|Cistern|Scriptorium|Weavers|Barracks|Hill|Marina)/.test(o.name)){
      // Roof planes plus one compact shell cast shadows. Detailed surfaces
      // receive the same shadows and baked hemispherical light.
      if(!o.name.endsWith("_15")){
        o.userData.sceneShadowReceiver=false;
        o.userData.sceneShadowBackdropReceiver=true;
      }
      if(o.material.name==="City fortress ashlar" || o.material.name==="City inlay" || o.name.startsWith("City_Meridian_"))materials.add(o.material);
    }
    if (o.isMesh && /^City_(Vault|Thermae|Palace|Forum|Nave)_(46|50)$/.test(o.name))
      smoothSeams(o.geometry,.81);
    if (o.isMesh && /^City_(Nave|Vault|Paving|Forum)_/.test(o.name)) materials.add(o.material);
    if (descriptor?.sha256!==city.sha256 && o.name.startsWith("City_Vault_")) vault.push(o);
    // Rocks and stumps already have a compact caster in createGroundShadowBatch.
    // Keep their full-resolution colour receiver out of the bounds scan.
    if (/^(rock_moss_set_01|tree_stump_01)$/.test(o.material?.name) ||
        /^City_(Paving|Fringe|Details)/.test(o.name) || /^City_.*_(56|57|47)$/.test(o.name)) {
      o.userData.sceneShadowReceiver=false;
      o.userData.sceneShadowBackdropReceiver=true;
    }
  });
  if(terrain)bindCityGround(terrain,survey,descriptor?.sha256===city.sha256,source.userData.orchard);
  for (const material of materials) lightCity(material,uniforms?.uCityGlow,peninsula,descriptor?.sha256===city.sha256);
  const [left,back,right,front]=peninsula ? city.sophia : [51,10,93,58];
  let inside=false;
  return (tokens, camera, elapsed)=>{
    if(!tokens)for(const [mesh,speed] of orbits)mesh.rotation.y=speed*(elapsed??uniforms?.uCityTime?.value??0);
    if (tokens) inside=tokens.some(({owner,controlled,position:p})=>owner && controlled && p &&
      p[0]>left && p[0]<right && p[2]>back && p[2]<front && p[1]>=-.1 && p[1]<8.5);
    const below=camera && camera.x>left+.4 && camera.x<right-.4 &&
      camera.z>back+.4 && camera.z<front-.4 && camera.y<7.8;
    for (const o of vault) o.visible=!inside || !!below;
  };
}
