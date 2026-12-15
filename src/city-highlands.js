import { Box3, Frustum, DataTexture, DynamicDrawUsage, SRGBColorSpace, LinearFilter, LinearMipmapLinearFilter, RGFormat, BufferGeometry, Uint32BufferAttribute, Color, DoubleSide, BufferAttribute, Float32BufferAttribute, Group, InstancedMesh,
  Matrix4, Mesh, MeshStandardMaterial, Vector3 } from "three";
import grove from "./data/city-groves.json" with { type:"json" };
import terrain from "./data/city-highlands.json" with { type:"json" };
import { Carving, decoration, noise, spin, tau } from "./city-craft.js";
import { loadScans, decodeScans, cliffUniforms, escarpment, limestoneShelves, stoneBanks } from "./city-outcrop.js";
import { blendFields, woodlandShade, countryRoad } from "./city-ground.js";
import { terraces } from "./city-terraces.js";
import { joinPlain, cultivate, plantRoad } from "./city-country.js";
import { joinInlet } from "./city-inlet.js";
import { connectCanal } from "./city-headworks.js";
import { reliefShade } from "./city-field.js";
import { inflateScenery } from "./city-assets.js";
import { windField } from "./vegetation.js";
import { meadowEnd } from "./city-verges.js";
import { isWonderCity } from "./city-wonders.js";

export async function loadHighlands(descriptor,signal) {
  if(!isWonderCity(descriptor) || !globalThis.DecompressionStream)return null;
  try {
    const unpack=(path,entry)=>inflateScenery(new URL(path,import.meta.url),entry,signal);
    const [field,leaves,scans]=await Promise.all([unpack("../assets/city-highlands.bin",terrain),unpack("../assets/city-groves.bin",grove),loadScans(signal)]);
    return field && leaves ? {field,leaves,scans}:null;
  } catch(e) {
    if(!signal.aborted)console.warn("远山数据不可用，保留海岸原有地形",e);
    return null;
  }
}

// One material from shore to summit. The shared scalar field contains horizon
// occlusion and arable land coverage. Sparse grass also supplies the lichen
// and bedding detail of the steeper rock faces.
function slopes(map,sky,ground) {
  const mat=new MeshStandardMaterial({name:"Karst",map,side:DoubleSide,roughness:.92});
  if(ground.field)mat.defines={VALLEY_RELIEF:1};
  mat.onBeforeCompile=shader=>{
    if(ground.field)Object.assign(shader.uniforms,{cityField:{value:ground.field},
      surveySun:sky.sunDirection,surveyOvercast:sky.overcast});
    const scans=ground.scans;
    if(ground.atlas)shader.uniforms.apronAtlas={value:ground.atlas};
    if(scans)Object.assign(shader.uniforms,scans);
    shader.uniforms.landContact={value:ground.texture};
    shader.uniforms.landPhase=sky.fieldPhase;
    shader.uniforms.woodSun=sky.sunDirection;
    shader.uniforms.landWet=sky.rainIntensity;
    shader.vertexShader="varying vec3 rangeP,rangeN;varying vec2 rangeLand;\n"+shader.vertexShader.replace(
      "#include <begin_vertex>","#include <begin_vertex>\nrangeP=position;rangeN=normal;rangeLand=uv;");
    shader.fragmentShader=(ground.field?reliefShade:"")+(scans?cliffUniforms:"")+`
      ${woodlandShade}
      ${ground.atlas?countryRoad:""}
      varying vec3 rangeP,rangeN;
      varying vec2 rangeLand;
      uniform float landPhase,landWet;
      uniform sampler2D landContact;
      float fieldSeed(vec2 p){
        vec3 a=fract(p.xyx*vec3(.1031,.11369,.13787));
        a+=dot(a,a.yzx+19.19);
        return fract((a.x+a.y)*a.z);
      }
      float strataNoise(vec2 p){
        vec2 k=floor(p),t=fract(p); t=t*t*(3.-2.*t);
        return mix(mix(fieldSeed(k),fieldSeed(k+vec2(1.,0.)),t.x),
          mix(fieldSeed(k+vec2(0.,1.)),fieldSeed(k+1.),t.x),t.y);
      }
      float hedge(float f,float w){
        float aa=max(.002,fwidth(f));
        return (1.-smoothstep(w-aa*.45,w+aa,abs(fract(f)-.5)))*(1.-smoothstep(.23,.7,aa));
      }
    `+shader.fragmentShader.replace("#include <map_fragment>",`
      vec3 P=rangeP;
      vec2 xz=P.xz;
      vec3 normalLand=normalize(rangeN);
      float slope=1.-abs(normalLand.y);
      vec2 warp=vec2(sin(xz.x*.023+xz.y*.014),cos(xz.y*.035+xz.x*.018));
      vec3 grass=texture2D(map,xz*.126+warp*.13).rgb;
      vec3 scrub=texture2D(map,mat2(.015,.008,-.008,.015)*xz+warp*.041).rgb;
      float fine=clamp(dot(grass,vec3(.94,1.38,.69)),.09,1.29);
      float moisture=clamp(dot(scrub,vec3(1.2,1.53,.65))*.75,.17,1.);
      float variation=.5+.16*warp.x+.14*warp.y+.22*sin(P.x*.046+P.z*.041+.18*P.y);
      vec3 land=mix(vec3(.035,.081,.052),vec3(.191,.213,.079),variation);
      land*=.78+.25*fine+.29*moisture;
      vec2 field=mat2(.021,.009,-.010,.027)*xz+.18*warp+.016*P.y;
      field.y+=.24*sin(floor(field.x)*2.14);
      float cropId=fieldSeed(floor(field));
      vec3 crop=mix(vec3(.119,.181,.062),vec3(.42,.301,.108),cropId);
      crop=mix(crop,vec3(.185,.102,.056),smoothstep(.81,.92,cropId));
      // Alternate ploughed strips and pasture. Suppress the furrows when
      // their spacing falls below a pixel, retaining the larger headlands.
      float till=mix(field.y*25.+.53*field.x,field.x*31.-.47*field.y,step(.56,cropId));
      float row=hedge(till,.18);
      float rows=hedge(till*.25+.13,.096);
      float border=max(hedge(field.x+.5,.012),hedge(field.y+.5,.017));
      float bank=max(hedge(field.x+.5,.034),hedge(field.y+.5,.049));
      float track=hedge(field.x/3.+.5,.009);
      float wind=sin(landPhase*10.-.22*xz.x-.091*xz.y+.57*warp.x);
      float tufts=strataNoise(xz*.69+2.4*warp);
      float harvest=strataNoise(xz*.157+1.8*warp);
      crop*=.54+.29*fine+.16*moisture+.21*tufts+.32*harvest-.29*row-.115*rows+.054*wind;
      crop=mix(crop,vec3(.213,.162,.064)*(.48+.88*harvest),bank*.66);
      crop=mix(crop,vec3(.039,.073,.028)*(.58+.82*tufts),border*.91);
      crop=mix(crop,vec3(.39,.29,.18),track*.94);
      land*=.64+.39*harvest+.34*tufts;
      land=mix(land,crop,smoothstep(.04,.86,rangeLand.y));
      vec2 face=vec2(dot(P.xz,vec2(.89,.61)),P.y*1.24+.19*P.x+4.7*warp.x);
      float grain=dot(texture2D(map,face*.13).rgb,vec3(1.1,1.4,1.1));
      float strata=strataNoise(face*vec2(.047,.14)+2.3*warp);
      float fracture=strataNoise(face*vec2(.19,.43)+.81*strata);
      float fold=strataNoise(xz*.078+1.27*warp);
      vec3 rock=mix(vec3(.051,.047,.043),vec3(.287,.244,.186),.49*strata+.25*fracture+.21*fold);
      rock*=.63+.37*grain+.16*fine+.18*moisture;
      float bare=smoothstep(.186,.546,slope+.17*(.55-fine)+.18*(fold-.5)+.0008*P.y);
      vec2 contact=texture2D(landContact,(xz+vec2(672.,384.))/1536.).rg;
      ${scans?escarpment:""}
      land=mix(land,rock,bare);
      land=mix(land,vec3(.173,.129,.082)*(.64+.54*fine+.24*fold),smoothstep(.064,.68,contact.g));
      // Sheltered ravines and abandoned stone terraces gather darker scrub.
      float orchard=smoothstep(.36,.81,contact.r+fine*.38+.25*moisture)*smoothstep(-1.7,3.,P.y);
      land=mix(land,vec3(.032,.073,.021)*(.68+.79*fine),.54*orchard);
      float frost=smoothstep(221.,283.,P.y+34.*fold+9.*moisture-121.*slope);
      land=mix(land,vec3(.62,.68,.74),frost);
      float waterMark=1.-smoothstep(-2.92,-2.35,P.y+.26*(fracture-.5)+.21*(fine-.35));
      ${scans?`
      vec3 shingle=texture2D(site_scree,xz*.41+warp*.13).rgb;
      vec3 sand=mix(loam*vec3(.93,1.,1.07),shingle,smoothstep(.21,.81,fold+.23*fine));
      float shelf=1.-smoothstep(-2.2,.61,P.y+.52*fracture-.27);
      land=mix(land,sand*(.86+.41*strata),shelf*(1.-.71*bare));
      `:"land=mix(vec3(.122,.094,.061)*(.62+fine*.43),land,smoothstep(-2.1,1.5,P.y));"}
      land*=mix(vec3(1.),vec3(.41,.57,.54),waterMark);
      if(xz.y>=686.){
        float q=xz.y-632.;
        float verge=abs(xz.x-(175.5433+.24*q+7.2*sin(.037*q))+.34*(fold-.5));
        float road=(1.-smoothstep(1.02,1.98,verge))*(1.-smoothstep(1120.,1460.,xz.y));
        float meadow=(1.-smoothstep(688.,779.,xz.y))*(.38+.37*fold);
        vec3 turf=mix(vec3(.106,.073,.039),vec3(.121,.164,.061),fracture);
        land=mix(land,turf*(.71+.53*fine),meadow);
        float wheel=1.-smoothstep(.02,.192,abs(verge-.557));
        land=mix(land,vec3(.172,.103,.052)*(.68+.57*fine-.24*wheel),road);
      }
      float wood=woodlandShadow(landContact,xz);
      land*=1.-.72*max(max(contact.r,wood),smoothstep(.53,1.,contact.g));
      diffuseColor.rgb=land*rangeLand.x*mix(1.,.73,landWet);
      diffuseColor.rgb*=.86+.23*fold;
      ${ground.atlas?`
      if(xz.y>=685.99 && xz.y<994.){
        float lane;
        vec3 earth=carriageWay(P,lane);
        float edge=1.-smoothstep(691.,782.,xz.y+13.*(fold-.5));
        float overlap=max(edge,lane*(1.-smoothstep(836.,989.,xz.y)));
        vec3 track=earth*(1.-.74*max(contact.r,wood))*(1.-.22*landWet);
        diffuseColor.rgb=mix(diffuseColor.rgb,track,overlap);
      }`:""}
      #ifdef VALLEY_RELIEF
        diffuseColor.rgb*=valleyShadow(P,.45);
      #endif
    `).replace("#include <roughnessmap_fragment>",`#include <roughnessmap_fragment>
      ${scans?"roughnessFactor=mix(roughnessFactor,rockRough,bare);":""}
      roughnessFactor=mix(roughnessFactor-.24*landWet*bare,.31,waterMark);`);
    if(scans)shader.fragmentShader=shader.fragmentShader.replace("#include <normal_fragment_maps>",`
      #include <normal_fragment_maps>
      vec2 groundBump=texture2D(site_relief,mat2(.219,.11,-.11,.219)*xz).rg*2.-1.;
      vec3 grit=vec3(groundBump.x,0.,groundBump.y)*.42;
      float ripple=sin(6.283185*till)*(1.-smoothstep(.18,.5,fwidth(till)));
      grit.xz+=mix(vec2(.31,.95),vec2(.91,-.41),step(.56,cropId))*.28*ripple*rangeLand.y;
      normal=normalize(normal+(viewMatrix*vec4(mix(grit,detail*1.13,bare),0.)).xyz);`);
  };
  mat.addEventListener("dispose",()=>ground.texture.dispose());
  return mat;
}

function ridge(data,{cols,rows,origin,name},material,root,ground) {
  const g=new BufferGeometry(),p=new Float32Array(rows*cols*3),uv=new Float32Array(rows*cols*2);
  const index=new Uint32Array((rows-1)*(cols-1)*6);
  const reverse=name!=="Bithynia";
  for(let i=0,k=0;i<rows*cols;i++){
    p[3*i]=origin[0]+data[i*4]/16;
    p[3*i+1]=origin[1]+data[i*4+1]/128;
    p[3*i+2]=origin[2]+data[i*4+2]/16;
    uv[i*2]=(data[i*4+3]&255)/255;
    uv[i*2+1]=(data[i*4+3]>>8)/255;
    if(i<cols || i%cols===0)continue;
    const a=i-cols-1,b=i-cols,c=i-1;
    index[k++]=a;index[k++]=reverse?c:b;index[k++]=reverse?b:c;
    index[k++]=i;index[k++]=reverse?b:c;index[k++]=reverse?c:b;
  }
  if(name==="Thrace")ground.plain=joinPlain(root,p,cols);
  g.setAttribute("position",new Float32BufferAttribute(p,3));
  g.setAttribute("uv",new Float32BufferAttribute(uv,2));
  g.setIndex(new Uint32BufferAttribute(index,1));
  g.computeVertexNormals();
  if(name==="Thrace")ground.plain.weld(g.attributes.normal);
  // Compute normals on the uncut grid, then split at shared rows. A town
  // vista should not submit the other two shores. Duplicate only the seam
  // vertices and keep the per-tile indices and camera lookup compact.
  const chain=new Group(),size=ground.detail?.size??96;
  chain.name=name;
  for(let y=0;y<rows-1;y+=size)for(let x=0;x<cols-1;x+=size){
    const w=Math.min(size+1,cols-x),h=Math.min(size+1,rows-y);
    const geo=new BufferGeometry();
    for(const key of ["position","normal","uv"]){
      const {array,itemSize:n}=g.attributes[key];
      const dst=new Float32Array(w*h*n);
      for(let j=0;j<h;j++){
        const a=((y+j)*cols+x)*n;
        dst.set(array.subarray(a,a+w*n),j*w*n);
      }
      geo.setAttribute(key,new BufferAttribute(dst,n));
    }
    const low=ground.detail?.tiles[ground.detailIndex++];
    const count=(w-1)*(h-1)*6,alternate=low?.count===w*h ? low.indices : null;
    const faces=new Uint16Array(count+(alternate?.length??0));
    for(let j=0,k=0;j<h-1;j++)for(let i=0;i<w-1;i++){
      const a=j*w+i,b=a+1,c=a+w;
      faces[k++]=a;faces[k++]=reverse?c:b;faces[k++]=reverse?b:c;
      faces[k++]=c+1;faces[k++]=reverse?b:c;faces[k++]=reverse?c:b;
    }
    if(alternate)faces.set(alternate,count);
    geo.setIndex(new BufferAttribute(faces,1));
    geo.setDrawRange(0,count);
    const tile=decoration(new Mesh(geo,material),name);
    if(alternate){
      // Keep all borders, positions and normals. A box near the camera
      // uses the full index range, including in a narrow field of view.
      geo.computeBoundingBox();
      tile.onBeforeRender=(_renderer,_scene,camera)=>{
        const lens=Math.max(.8,camera.projectionMatrix.elements[5]*.5);
        const allowance=geo.drawRange.start ? 1.41:1.08;
        const d=geo.boundingBox.distanceToPoint(camera.position);
        if(d>meadowEnd && allowance*d>Math.max(122,low.error*671)*lens)geo.setDrawRange(count,alternate.length);
        else geo.setDrawRange(0,count);
      };
    }
    tile.heightGrid={w,h};
    chain.add(tile);
  }
  return chain;
}

// Keep placement independent of the current draw order. The orchard masks a
// handful of near instances by index when it substitutes the actual branches.
function hillsideStand(group,material,forms,kind,patches,trees) {
  const count=patches.reduce((sum,p)=>sum+p.ids.length,0);
  const transforms=new Float32Array(count*16),colors=new Float32Array(count*3);
  const placements={kind,transforms,hidden:new Uint8Array(count),dirty:true};
  const m=new Matrix4(),v=new Vector3();
  let cursor=0;
  for(const patch of patches){
    const bounds=patch.box=new Box3();
    patch.start=cursor;
    patch.maxHeight=0;
    for(const i of patch.ids){
      const h=trees[i+3]*(kind===3?.548:1),r=h*(.86+noise(i)*.32);
      const x=trees[i],y=trees[i+1],z=trees[i+2];
      m.makeRotationY(tau*noise(i+1)).scale(v.set(r,h,r)).setPosition(x,y,z).toArray(transforms,cursor*16);
      const light=.65+.57*noise(i+2);
      colors[cursor*3]=light*(.94+.19*noise(i+8));
      colors[cursor*3+1]=light;
      colors[cursor*3+2]=light*.97;
      bounds.expandByPoint(v.set(x-r*.93,y-.08*h,z-r*.93));
      bounds.expandByPoint(v.set(x+r*.93,y+1.04*h,z+r*.93));
      patch.maxHeight=Math.max(patch.maxHeight,h);
      cursor++;
    }
    patch.end=cursor;
    delete patch.ids;
  }
  const draws=forms.map(geometry=>{
    const batch=decoration(new InstancedMesh(geometry,material,count),"Wooded hillside");
    batch.setColorAt(0,new Color());
    batch.count=0;
    batch.frustumCulled=false;
    for(const a of [batch.instanceMatrix,batch.instanceColor])a.setUsage(DynamicDrawUsage);
    group.add(batch);
    return batch;
  });
  function cull(view,eye,lens){
    let dirty=placements.dirty;
    for(const patch of patches){
      const reach=patch.maxHeight*lens*(patch.tier===0?51:43);
      const tier=!view.intersectsBox(patch.box)?-1:patch.box.distanceToPoint(eye)<reach?0:1;
      if(tier!==patch.tier){dirty=true;patch.tier=tier;}
    }
    if(!dirty)return;
    placements.dirty=false;
    // Compact contiguous runs of visible trees. Upload only when the set
    // of patches, their tier or a detailed replacement has changed.
    for(const batch of draws)batch.count=0;
    for(const {start,end,tier} of patches)if(tier>=0){
      const batch=draws[tier];
      let first=start;
      for(let i=start;i<=end;i++){
        if(i<end && !placements.hidden[i])continue;
        if(i>first){
          batch.instanceMatrix.array.set(transforms.subarray(first*16,i*16),batch.count*16);
          batch.instanceColor.array.set(colors.subarray(first*3,i*3),batch.count*3);
          batch.count+=i-first;
        }
        first=i+1;
      }
    }
    for(const batch of draws)if(batch.count){
      for(const a of [batch.instanceMatrix,batch.instanceColor]){
        a.clearUpdateRanges();
        a.addUpdateRange(0,batch.count*a.itemSize);
        a.needsUpdate=true;
      }
    }
  }
  return {placements,cull};
}

// Fixed north/east/overhead views of the same four canopy models. Bent cards keep
// some crown area in a steep view. No billboards turn with the camera.
function copses(group,trees,atlas,ground,board,sky) {
  const tex=new DataTexture(new Uint8Array(atlas),grove.width,grove.height);
  tex.colorSpace=SRGBColorSpace;
  tex.magFilter=LinearFilter;
  tex.minFilter=LinearMipmapLinearFilter;
  tex.generateMipmaps=true;
  tex.needsUpdate=true;
  const material=new MeshStandardMaterial({name:"Coppice",map:tex,roughness:.94,alphaTest:.35,
    alphaToCoverage:true,side:DoubleSide,vertexColors:true});
  material.onBeforeCompile=shader=>{
    shader.uniforms.fieldPhase=sky.fieldPhase;
    shader.vertexShader=windField+"varying float canopyCoverage;\n"+shader.vertexShader.replace(
      "#include <begin_vertex>",`
      #include <begin_vertex>
      vec3 origin=(modelMatrix*instanceMatrix[3]).xyz;
      float weight=smoothstep(.12,.97,position.y);
      float sway=.018*fieldWind(origin.xz)*weight;
      transformed.xz+=sway*vec2(dot(instanceMatrix[0].xz,breeze),dot(instanceMatrix[2].xz,breeze))
                        /max(.001,length(instanceMatrix[0].xyz));
      float highView=normalize(cameraPosition-origin).y;
      canopyCoverage=uv.y>.666667 ? smoothstep(.23,.68,highView) : 1.-smoothstep(.72,.97,highView);
    `);
    shader.fragmentShader="varying float canopyCoverage;\n"+shader.fragmentShader.replace("#include <alphatest_fragment>",`
      vec2 footprint=fwidth(vMapUv)*vec2(1536.,1152.);
      diffuseColor.a*=canopyCoverage;
      float treeLod=log2(max(1.,max(footprint.x,footprint.y)));
      float edge=mix(.46,.286,smoothstep(2.1,6.6,treeLod));
      #ifdef ALPHA_TO_COVERAGE
        float w=max(.082,fwidth(diffuseColor.a)*.41);
        diffuseColor.a=smoothstep(edge-w,edge+w,diffuseColor.a);
        if(diffuseColor.a<=.001)discard;
      #else
        if(diffuseColor.a<edge)discard;
      #endif`).replace("#include <normal_fragment_begin>","#include <normal_fragment_begin>\nnormal=normalize(mix(normal,(viewMatrix*vec4(0.,1.,0.,0.)).xyz,.61));");
  };
  const patches=Array.from({length:4},()=>new Map());
  function form(k,n){
    const crown=new Carving();
    for(let i=0;i<3;i++){
      crown.grid(n,n,(u,v)=>i===2 ? [1.23,1.32,1.32]:[.64+.76*v,.69+.81*v,.71+.91*v],(u,v)=>{
        const w=[.32,1.48,1.04,.96][k];
        if(i===2){
          const radius=Math.hypot(u-.5,v-.5)*1.6;
          const top=n===1?.66:[.87,.89,.90,.86][k]-radius*[.41,.34,.36,.46][k];
          return [(u-.5)*w,top,(.5-v)*w];
        }
        const bend=n===1?0:w*(.053-.12*Math.abs(u-.5))*(v===.5?1:-.5);
        const point=[(u-.5)*w,v-.032,bend];
        return i ? [-point[2],point[1],point[0]]:point;
      });
      for(let j=crown.uv.length-2*(n+1)*(n+1);j<crown.uv.length;j+=2){
        crown.uv[j]=(.006+crown.uv[j]*.988+k)*.25;
        crown.uv[j+1]=(.006+crown.uv[j+1]*.988+i)/3;
      }
    }
    return crown.geometry();
  }
  const forms=patches.map((_,k)=>form(k,2));
  for(let i=0;i<trees.length;i+=5){
    const x=trees[i],z=trees[i+2],h=trees[i+3],kind=trees[i+4]===3 ? 3 : trees[i+4]===0?0:
      trees[i+4]===2?(noise(i+12)<.43?3:noise(i+21)<.51?2:1):noise(i+5)<.38?1:noise(i+11)<.89?2:3;
    const k=Math.floor(x/52)+256*Math.floor(z/52);
    const areas=patches[kind];
    if(!areas.has(k))areas.set(k,{ids:[]});
    areas.get(k).ids.push(i);
    ground.stamp(x,z,h*(kind===0 ? .32:kind===3?.41:.59),0,.61);
  }
  const stands=patches.map((areas,k)=>hillsideStand(group,material,[forms[k],form(k,1)],k,[...areas.values()],trees));
  const view=new Frustum(),matrix=new Matrix4();
  group.parent.frameGroves=camera=>{
    view.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    const lens=Math.max(.74,camera.projectionMatrix.elements[5]*.5);
    for(const stand of stands)stand.cull(view,camera.position,lens);
  };
  const orchard=board?.children.find(o=>o.adoptGroves);
  if(orchard){
    // At the scale of a city overview the on-board undergrowth can use the
    // same baked crowns. Keep ownership and disposal on this coast root.
    const capacity=orchard.userData.orchard.length;
    const far=forms.map(g=>{
      const batch=decoration(new InstancedMesh(g,material,capacity),"Distant city foliage");
      batch.count=0;
      batch.frustumCulled=false;
      batch.instanceMatrix.setUsage(DynamicDrawUsage);
      group.add(batch);
      return batch;
    });
    return ()=>{
      const release=orchard.adoptGroves(stands.map(s=>s.placements),far);
      material.addEventListener("dispose",release);
    };
  }
}

function farms(group,rows) {
  const kit=new Carving();
  for(let i=0;i<rows.length;i+=4){
    const azimuth=rows[i+3];
    for(let k=0;k<3;k++){
      const [dx,dz]=spin(k===1?-5:0,k===2?6:0,azimuth);
      const x=rows[i]+dx,y=rows[i+1],z=rows[i+2]+dz;
      const a=azimuth+(k===1?Math.PI/2:0),w=k?3:4.4,d=k?4.1:6,h=k?2.56:4;
      kit.box(0xd4bd98,x,y+h*.5-1,z,w,h+2,d,a);
      const q=(u,v,l)=>{
        const [ox,oz]=spin(u,l,a);return [x+ox,y+h+v,z+oz];
      };
      for(const s of [-1,1]){
        const l=d/2+.28,r=s*(w/2+.27);
        kit.face(k?0x90472f:0x984a2f,q(0,1.3,l),q(r,0,l),q(r,0,-l),q(0,1.3,-l));
        kit.face(0xcaab80,q(-w/2,0,l*s),q(w/2,0,l*s),q(0,1.3,l*s));
        for(const b of [-1,1])kit.box(0x3b3429,...q(s*w/2,-1.1,b*1.1),.12,1,.56,a);
        kit.box(0xac9275,...q(0,-h-.51,s*(l+.85)),w+2,2.1,.28,a);
      }
    }
  }
  group.add(kit.mesh("Farmsteads"));
}

// A shared soft contact field for the off-board groves, farmsteads and
// harbour houses. It never contains actors or data from the active world.
function contacts() {
  const size=1536,data=new Uint8Array(size*size*2);
  const texture=new DataTexture(data,size,size,RGFormat);
  texture.magFilter=LinearFilter;
  texture.minFilter=LinearMipmapLinearFilter;
  texture.generateMipmaps=true;
  texture.needsUpdate=true;
  function stamp(x,z,r,k,tint) {
    x+=672;z+=384;
    for(let v=Math.max(0,Math.floor(z-r));v<Math.min(size,z+r);v++)
      for(let u=Math.max(0,Math.floor(x-r));u<Math.min(size,x+r);u++){
        const d=((u+.5-x)**2+(v+.5-z)**2)/(r*r);
        const i=2*(v*size+u)+k;
        if(d<1)data[i]=Math.max(data[i],Math.min(255,255*tint*(1-d)**2));
      }
  }
  return {texture,stamp};
}

function replant(root,trees,plain) {
  const crowns=root.getObjectByName("TreeCrowns");
  if(crowns){
    const g=crowns.geometry,p=g.attributes.position,old=new Set();
    for(let i=0;i<g.index.count;i+=3){
      const a=g.index.getX(i);
      old.add(a-a%16);
    }
    for(const j of old){
      const x=(p.getX(j)+p.getX(j+1))*.5+136,z=(p.getZ(j)+p.getZ(j+1))*.5+556;
      if(z<621 || z>809)continue;
      const h=p.getY(j+6)-p.getY(j);
      if(z<plain.edge)trees.push(x,p.getY(j),z,h,noise(j)<.34?0:1);
      else{
        const path=175.5433+.24*(z-632)+7.2*Math.sin(.037*(z-632));
        if(Math.abs(x-path)<(z<786?42:8))continue;
        const y=plain.altitude(x,z);
        if(Number.isFinite(y))trees.push(x,y-.14,z,h,noise(j)<.34?0:1);
      }
    }
    return crowns;
  }
}

export async function raiseHighlands(root,bundle,board,sky,signal,boats) {
  const data=bundle?.field,old=root.getObjectByName("Grassland");
  if(!old?.material.map || !data)return;
  const group=new Group();
  group.name="Watershed";
  group.position.copy(root.position).multiplyScalar(-1);
  root.add(group);
  const ground=contacts();
  ground.field=board?.cityField;
  ground.detail=board?.cityDetail;ground.detailIndex=0;
  const mat=slopes(old.material.map,sky,ground);
  let offset=0;
  for(const grid of terrain.grids){
    const len=grid.rows*grid.cols*4;
    group.add(ridge(new Uint16Array(data,offset,len),grid,mat,root,ground));
    offset+=len*2;
    await new Promise(resolve=>setTimeout(resolve,0));
    signal.throwIfAborted();
  }
  ground.scans=await decodeScans(bundle.scans,signal,mat);
  const table=n=>{const a=new Float32Array(data,offset,n);offset+=4*n;return a;};
  const trees=Array.from(table(terrain.trees*5)),houses=table(terrain.farms*4);
  for(let i=0;i<houses.length;i+=4)ground.stamp(houses[i],houses[i+2],9,1,1.6);
  farms(group,houses);
  const stream=table(terrain.stream*4);
  if(board?.headworks)connectCanal(group,stream,board.headworks,root.getObjectByName("RampartStone")?.material);
  stoneBanks(group,ground.scans);
  const crowns=replant(root,trees,ground.plain);
  const holdings=cultivate(group,ground.plain,trees,ground);
  const adopt=copses(group,trees,bundle.leaves,ground,board,sky);
  let atlas;
  board?.traverse(o=>{if(o.material?.name==="City orchard ground")atlas=o.material.map;});
  ground.atlas=atlas;
  const [pera,asia]=terrain.grids;
  const north=new Uint16Array(data,8*pera.rows*pera.cols,4*asia.rows*asia.cols);
  const sites=new Float32Array(terrain.homes*8+holdings.length);
  sites.set(table(terrain.homes*8));sites.set(holdings,terrain.homes*8);
  const installDistrict=terraces(root,group,sites,table(terrain.quay*3),ground,sky,boats,north,asia);
  limestoneShelves(group,table(terrain.crags*6),ground);
  // Only retire the old rows and crowns once all optional data and
  // geometry are ready. An unavailable survey keeps its old shoreline.
  signal.throwIfAborted();
  joinInlet(root,new Uint16Array(data,0,4*pera.rows*pera.cols),pera);
  plantRoad(group,ground.plain,board,root.position,ground.texture);
  adopt?.();
  installDistrict();
  ground.plain.install();
  blendFields(root.getObjectByName("PeninsulaGround").material,atlas,ground.texture,sky);
  if(crowns)crowns.visible=false;
  old.visible=false;
}
