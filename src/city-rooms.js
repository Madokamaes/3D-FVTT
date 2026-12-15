import { BufferAttribute, Group, Vector4 } from "three";
import { ensureSharedWorldPos, MaterialBindings } from "./camera-occlusion-fade.js";
import { nativeTerrainVisible, visionPolicy } from "./vision.js";
import { getGarrison } from "./garrison-assets.js";
import city from "./data/constantinople-city.json" with {type:"json"};
import kit from "./data/city-rooms.json" with {type:"json"};
import { interiorFinish, landmarkUniforms } from "./landmark-light.js";
import { makeAir } from "./landmark-air.js";
import { mirrorCity } from "./landmark-projections.js";
import landmarks from "./data/city-landmarks.json" with {type:"json"};

export const cityRoomKit=asset=>asset?.revision===landmarks.revision?landmarks:kit;

export function hasCityRooms(asset) {
  return asset?.revision === cityRoomKit(asset).revision && asset.sha256 === city.sha256 && getGarrison(asset)?.peninsula === true;
}
export const isRoomDoor = id => /^city-room-(?:divan-s|rector-s|salon-s|cargo-[ns]|oracle-s|basilica-s|lamps-n)$/.test(id);

// Preserve vertex indices. The baked light atlas maps to vertices of the
// published city. Its optional block batching runs after this operation.
export function openFacades(source, halls, streets) {
  const { masks, revision, stalls } = halls.userData;
  if (revision !== cityRoomKit({revision}).revision) throw Error("室内布局版本不符");
  for (const {name,x,z,moveX} of stalls) {
    const site = streets?.getObjectByName(name)?.userData.sites?.find(p => p[0]===x && p[2]===z);
    if (site) site[0]=moveX;
  }
  trimSource(source,masks);
}

function trimSource(source,masks) {
  for (const [name, [size,...cuts]] of Object.entries(masks)) {
    const g = source.getObjectByName(name)?.geometry;
    if (g?.index?.count !== size) throw Error("城区外墙与室内测绘不符 " + name);
    const a = g.index.array;
    let length = size;
    for (let i=0; i<cuts.length; i+=2) length -= cuts[i+1] - cuts[i];
    const kept = new a.constructor(length);
    let start = 0, write = 0;
    for (let i=0; i<cuts.length; i+=2) {
      kept.set(a.subarray(start, cuts[i]), write);
      write += cuts[i] - start;
      start = cuts[i+1];
    }
    kept.set(a.subarray(start), write);
    g.setIndex(new BufferAttribute(kept,1));
  }
}

export function addSacredArt(source,art,descriptor){
  if(art.userData.base!==descriptor.sha256)throw Error("圣像与原殿不符");
  trimSource(source,art.userData.masks);
  const bindings=new MaterialBindings(),light=landmarkUniforms();
  for(const mesh of art.children){
    mesh.raycast=noPick;
    mesh.userData.sceneShadowCaster=false;
    mesh.userData.sceneShadowReceiver=false;
    interiorFinish(bindings,mesh.material,{id:"icons",w:64,d:80},-1,light);
  }
  source.add(art);
  const board=source.parent;
  if(!board||!art.userData.residents)return;
  const frame=new Group();
  frame.scale.setScalar(1/board.scale.x);
  frame.position.copy(board.position).multiplyScalar(-frame.scale.x);
  board.add(frame);
  const air=makeAir({id:"sophia"},light);
  frame.add(air);
  air.visible=false;
  function show(eye,_target,quality,seconds,{active=true,calm=false,cut=null}={}){
    light.lmTime.value=seconds%4096;
    light.lmCalm.value=Number(calm);
    air.visible=active&&cut==null&&quality!=="economy"&&eye.z>41&&eye.y<16;
    return "sophia";
  }
  return {id:"sophia",frame,residents:art.userData.residents,air,show};
}

function finish(shader) {
  shader.vertexShader = "attribute vec4 _finish; varying vec4 hallSurface;\n" + shader.vertexShader
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nhallSurface = _finish;");
  shader.fragmentShader = "varying vec4 hallSurface;\n" + shader.fragmentShader
    .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor=hallSurface.x;")
    .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor-=.34*hallSurface.x;")
    .replace("#include <opaque_fragment>", `
      vec3 materialTint = diffuseColor.rgb;
      outgoingLight += materialTint*(vec3(.14,.117,.104) + hallSurface.a * vec3(1.14,.604,.239));
      outgoingLight *= hallSurface.b;
      outgoingLight += hallSurface.g * materialTint * vec3(3.24,2.98,2.53);
      #include <opaque_fragment>`);
}

// The neighbouring roofs share materials and, on fast clients, a merged
// geometry. Only cut the ceiling over the active room, in board coordinates.
function roofOpening(board, bindings) {
  const area = {value:new Vector4(0,0,-1,-1)}, bottom = {value:0};
  const patch = shader => {
    if (!shader.vertexShader.includes("#include <project_vertex>")) return;
    ensureSharedWorldPos(shader);
    Object.assign(shader.uniforms,{roomCut:area,roomSill:bottom});
    shader.fragmentShader = "uniform vec4 roomCut; uniform float roomSill;\n" + shader.fragmentShader
      .replace(/void\s+main\s*\(\s*\)\s*\{/, `void main() {
        if (roomCut.z>0. && fvttSharedWorldPos.y>roomSill &&
            all(lessThan(abs(fvttSharedWorldPos.xz-roomCut.xy),roomCut.zw))) discard;`);
  };
  board.traverse(mesh => {
    if (!mesh.isMesh || !/^(City_(?:Divan|Meridian|Orbit|Shipyard|Ward|Weavers|Scriptorium|BathGarden|Speculum|Galata|Levant)|Street_MirrorScreen)/.test(mesh.name)) return;
    for (const m of [].concat(mesh.material)) bindings.add(m,"city-ceiling",patch);
  });
  return r => {
    if (!r) { area.value.z=-1; return; }
    const margin=r.id==="divan"?3.85:r.id==="salon"?1.49:1.18;
    area.value.set(r.x,r.z,r.w*.5+margin,r.d*.5+margin);
    bottom.value=r.base+2.67;
  };
}

const noPick=()=>{};
export function bindHalls(board, halls) {
  const {rooms}=halls.userData;
  const bindings = new MaterialBindings();
  const cut = roofOpening(board, bindings);
  const frame=new Group();
  frame.name="君士坦丁堡 · 室内";
  frame.scale.setScalar(1/board.scale.x);
  frame.position.copy(board.position).multiplyScalar(-frame.scale.x);
  board.add(frame);
  frame.add(halls);
  const modern=halls.userData.revision===landmarks.revision;
  const byId=new Map(rooms.map((r,index)=>[r.id,{...r,index,parts:{},light:modern?landmarkUniforms():null}]));
  const doors=new Map();
  let inside,open;
  for (const r of byId.values()) for (const p of r.portals) if (p.door) doors.set(p.id,p);
  for (const mesh of halls.children) {
    if(mesh.userData.address){
      mesh.position.fromArray(mesh.userData.address);
      mesh.raycast=noPick;
      bindings.add(mesh.material,"city-furnishings",finish);
      continue;
    }
    const {room,part}=mesh.userData,r=byId.get(room);
    mesh.position.set(r.x,r.base,r.z);
    r.parts[part]=mesh;
    mesh.raycast=noPick;
    mesh.userData.sceneShadowReceiver=false;
    mesh.userData.sceneShadowCaster=false;
    mesh.userData.sceneShadowBackdropReceiver=true;
    if(modern && part!=="shell"){
      if(!r.material){
        r.material=mesh.material.clone();
        interiorFinish(bindings,r.material,r,r.index,r.light);
      }
      mesh.material=r.material;
    }else bindings.add(mesh.material,"city-furnishings",finish);
  }

  if(modern)for(const r of byId.values()){
    r.air=makeAir(r,r.light);
    if(r.id==="watermirror"){
      r.projection=mirrorCity(r.light);
      r.air.add(r.projection);
    }
    if(r.air){r.air.position.set(r.x,r.base,r.z);frame.add(r.air);}
  }
  function containing(point) {
    if (!point) return;
    for (const r of byId.values()) {
      if (Math.abs(point.x-r.x)<r.w*.5 && Math.abs(point.z-r.z)<r.d*.5 &&
          point.y>=r.base-.32 && point.y<r.base+r.h-.21) return r;
    }
  }
  // A camera inside a shop should not draw passers-by behind its shelves.
  // Likewise, a distant street view only needs the cast through a doorway.
  // This is conservative render culling in addition to native visibility.
  function through(r,eye,x,y,z) {
    for (const p of r.portals) {
      if (p.door && !p.open) continue;
      const endZ=r.z+p.z;
      if (Math.max((eye.z-endZ)*p.dir,(z-endZ)*p.dir)<-.24) continue;
      const t=(endZ-eye.z)/(z-eye.z || .001);
      if (t<0 || t>1) continue;
      if (Math.abs(eye.x+(x-eye.x)*t-r.x)<p.width*.5+.62 &&
          eye.y+(y-eye.y)*t < r.base+p.lintel+.22) return true;
    }
    return false;
  }
  function exposed(eye,x,y,z,id) {
    if (inside && inside.id!==id && !through(inside,eye,x,y,z)) return false;
    if (!id || id===inside?.id || id===open?.id) return true;
    return through(byId.get(id),eye,x,y,z);
  }
  function setOpen(id,value) {
    const p=doors.get(id);
    if (p) p.open=value;
  }
  function show(eye,focus,quality,seconds=0,calm=false,cues) {
    const under=containing(eye);
    // Drop the beam layer before the lens reaches the first joist.
    inside=under && eye.y<under.base+under.h-1.19 ? under : undefined;
    const room=inside ?? containing(focus) ?? under;
    open=inside || !room || (focus && eye.y<room.base+3.15 &&
      (Math.abs(focus.z-room.z)>room.d/2-.88 || Math.abs(focus.x-room.x)>room.w/2-.88)) ? null : room;
    cut(open);
    for (const r of byId.values()) {
      const p=r.parts, dx=eye.x-r.x, dz=eye.z-r.z;
      const d2=Math.max(0,Math.abs(dx)-r.w*.5)**2 + Math.max(0,Math.abs(dz)-r.d*.5)**2 + (eye.y-r.base)**2;
      const detail=room===r || d2 < (quality==="economy"?30:quality==="balanced"?46:60)**2;
      p.shell.visible=!detail;
      const near=room===r || (d2 < (quality==="economy"?21:34)**2 &&
        r.portals.some(q=>(!q.door || q.open) && (eye.z-r.z-q.z)*q.dir>-.25));
      p.fittings.visible=near;
      p.floor.visible=near || d2<25**2;
      p.vault.visible=near && open!==r;
      if(r.light){
        r.light.lmTime.value=seconds%4096;
        r.light.lmCalm.value=calm||quality==="economy"?1:0;
        const mirror=r.id==="lamps" && doors.get("city-room-lamps-n")?.open;
        const show=mirror || (r.id!=="lamps" && cues?.[r.id]===true);
        const state=r.light.lmState.value;
        const advance=r.time==null?1:Math.min(1,Math.max(0,seconds-r.time)*3.5);
        r.time=seconds;
        state.x+=(Number(!!show)-state.x)*advance;
        state.y=r.id==="baths"?state.x:0;
        state.w=r.id==="watermirror"?1:0;
        if(r.projection)r.projection.visible=state.x>.07&&!calm;
        if(r.air)r.air.visible=near && open!==r && (quality!=="economy"||r.id==="baths") && (inside===r||d2<11**2);
      }
      // Only the near panels fold out. Keep a low plinth and the real door
      // pick target, so it remains possible to walk out or shut the door.
      p.S.visible=detail && (open!==r || dz<r.d*.5);
      p.N.visible=detail && (open!==r || dz>-r.d*.5);
      p.E.visible=detail && (open!==r || dx<r.w*.5);
      p.W.visible=detail && (open!==r || dx>-r.w*.5);
    }
    return room?.id;
  }
  return {frame,show,containing,exposed,setOpen};
}

// The public exterior terrain is deliberately exempt from the coarse fog
// texture. Neither its permission nor discovery is sufficient to see people
// or the state of a door. Always use the current native, zero-tolerance LOS.
export function citySight(snapshot, context) {
  const v=snapshot?.vision, {game,canvas}=context??{}, grid=snapshot?.coordinateFrame;
  if (!v?.ready || v.withdrawing || !grid || !game || !canvas?.scene ||
      snapshot.key!==`${game.world?.id ?? "world"}/${canvas.scene.id}`) return false;
  const policy=visionPolicy({...context,gmVisionPreview:v.preview===true});
  if (!policy.ready || policy.mode!==v.mode) return false;
  if (policy.mode==="off" || policy.mode==="full") return true;
  if (policy.mode!=="masked" || !(grid.size>0 && grid.distance>0)) return false;
  const point={};
  return (x,y,z,threshold=false)=>{
    point.x=grid.sceneX+x*grid.size;
    point.y=grid.sceneY+z*grid.size;
    point.elevation=grid.baseElevation+y*grid.distance;
    try {
      // Like FVTT v13 DoorControl, probe three native pixels on each
      // side of the threshold. The doors in the crypt run north-south.
      if (threshold) {
        const axis=threshold==="vertical"?"x":"y";
        point[axis]+=3;
        if (nativeTerrainVisible(canvas,point)) return true;
        point[axis]-=6;
      }
      return nativeTerrainVisible(canvas,point);
    }
    catch { return false; }
  };
}
