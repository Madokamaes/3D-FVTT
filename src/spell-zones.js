import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { feet } from './basic-attack-rules.js';
import { areaRayWidth, bodyCenter, solidInterval, spellBody, spellVolume } from './spell-volume.js';
import { contactFor, spellTarget } from './spell-targets.js';

export function areaData(cast) {
  const {id,turn,spell,plan} = cast;
  const {point,grid} = plan, {shape} = spell;
  const ray = shape.kind === 'cube' || shape.kind==='line';
  const a = point.direction * Math.PI/180, r = shape.centered ? shape.size * grid.size / grid.distance / 2 : 0;
  return {t:ray ? 'ray' : 'circle', x:Math.round(point.x-Math.cos(a)*r), y:Math.round(point.y-Math.sin(a)*r),
    elevation:point.elevation,direction:point.direction,distance:shape.size,...(ray ? {width:areaRayWidth(shape)} : {}),
    fillColor:spell.when.obscures ? '#737e9a' : '#81b9ee', borderColor:'#a9d5fa',
    flags:{[ID]:{obscures:!!spell.when.obscures,...(spell.when.lightlyObscured?{lightlyObscured:true}:{}),
      volume:{version:2,cast:id,combat:turn.combat.id,
      shape,pitch:point.pitch,anchorElevation:point.elevation}}}};
}

// Use a native Region so the dnd5e terrain sampler and the recorded movement
// history both see the very same magical surcharge, including immunities.
export function terrainShape(point,shape,grid,layer=0) {
  const side=shape.size*grid.size/grid.distance, inset=.02*grid.distance;
  if (shape.kind==='sphere') {
    // v13 Regions extrude a flat shape. Approximate a 20-foot sphere by
    // five nested cylinders, exact at the central 0/5/10/15-foot planes.
    // dnd5e combines difficult terrain as a single non-stacking surcharge.
    const offset=layer===4?15/16:layer/4;
    const half=shape.size*Math.min(1,(layer+.5)/4);
    return {shapes:[{type:'circle',x:point.x,y:point.y,radius:side*Math.sqrt(1-offset**2)}],
      elevation:{bottom:point.elevation-half,top:point.elevation+half}};
  }
  const across=shape.kind==='line'?shape.width*grid.size/grid.distance:side;
  return {shapes:[shape.kind==='cylinder' ? {type:'circle',x:point.x,y:point.y,radius:side} : {type:'rectangle', x:point.x-side/2, y:point.y-across/2,
    width:side, height:across, rotation:point.direction}],
    elevation:{bottom:point.elevation-inset,top:point.elevation+(shape.depth ? shape.depth-inset : inset)}};
}

export function terrainData({spell,turn,id,plan},template,layer=0) {
  const layers=spell.shape.kind==='sphere';
  const generic=layers || spell.when.storm || spell.when.mischief || ['tentacles','blades','earth','liquid'].includes(spell.when.terrain);
  const footprint=spell.when.pull?{...spell.shape,size:spell.shape.size*6}:spell.shape;
  return {name:spell.when.terrain==='swarm'?'昆虫疫群 · 困难地形与轻度遮蔽':'三维战斗 · 困难地形',color:'#788ac0',locked:true,
    ...terrainShape(plan.point??plan.origin,footprint,plan.grid,layer),
    flags:{[ID]:{spellTerrain:{cast:id,combat:turn.combat.id,template,...(layers?{layer}:{})}}},
    behaviors:[{name:'困难地形',type:'dnd5e.difficultTerrain',system:{magical:true,types:generic?[]:[spell.when.terrain],ignoredDispositions:[]}}]};
}

// No concentration or template. Register the temporary variant on the
// combat as well as the native region so a GM handover can clean it up.
function rubbleStamp(r) {
  return JSON.stringify([r._stats?.modifiedTime,r.name,r.locked,r.shapes,r.elevation,
    [...r.behaviors.values()].map(b=>[b.id,b.type,b.disabled,b.system])]);
}
export async function clearRubble(scene,combat,check,all) {
  for (const [key,ref] of Object.entries(combat.flags?.[ID]?.rubble??{})) {
    const r=scene.regions.get(key),tag=r?.flags?.[ID]?.rubble;
    if (r && ref?.scene===scene.id && tag?.temporary && tag.combat===combat.id &&
        tag.cast===ref.cast && rubbleStamp(r)===ref.stamp) {
      check();await r.delete();check();
      if (scene.regions.has(key)) throw Error('碎石区域仍在场景中，请 GM 核对');
    }
    if (!all) {check();await combat.unsetFlag(ID,'rubble.'+key);}
  }
}

export async function createRubble({turn,spell,plan,id},check) {
  const {scene,combat}=turn;
  const tag=r=>r?.flags?.[ID]?.rubble;
  check();
  if ([...scene.regions.values()].some(r=>tag(r)?.cast===id && tag(r).combat===combat.id))
    throw Error('场景已有本次土石喷发的碎石区域，请 GM 核对');
  const data={name:spell.gameRules?'土石喷发 · 碎石（本场战斗）':'土石喷发 · 碎石（清理后编辑或删除）',color:'#987044',locked:false,
    ...terrainShape(plan.point,{...spell.shape,depth:0},plan.grid),
    flags:{[ID]:{rubble:{cast:id,combat:combat.id,...(spell.gameRules?{temporary:true}:{})}}},
    behaviors:[{name:'碎石 · 困难地形',type:'dnd5e.difficultTerrain',
      system:{magical:false,types:[],ignoredDispositions:[]}}]};
  const [r]=await scene.createEmbeddedDocuments('Region',[data]);
  check();
  if (!r?.id || scene.regions.get(r.id)!==r || tag(r)?.cast!==id || tag(r)?.combat!==combat.id ||
      ![...r.behaviors.values()].some(b=>b.type==='dnd5e.difficultTerrain' && !b.disabled && !b.system.magical))
    throw Error('碎石地形未确认，请 GM 核对区域列表');
  if (!spell.gameRules) return;
  const ref={scene:scene.id,cast:id,stamp:rubbleStamp(r)};
  try {
    await combat.setFlag(ID,'rubble.'+r.id,ref);
    check();
    if (combat.flags?.[ID]?.rubble?.[r.id]?.cast!==id) throw Error('碎石区域未登记');
  } catch (error) {
    check();
    if (scene.regions.get(r.id)===r && tag(r)?.cast===id && tag(r).temporary &&
        rubbleStamp(r)===ref.stamp && combat.flags?.[ID]?.rubble?.[r.id]?.cast!==id) await r.delete();
    throw error;
  }
}

// Sweep the foot of each occupied column against an upright zone extruded
// down by the body's height. This catches a fast pass with both ends outside.
function crossing(plan, body, start, end, probe) {
  const {grid,volume:v,spell} = plan, {size,distance} = grid;
  const height = spell.when.ground && !spell.shape.depth ? 0 : (body.top-body.elevation)/distance;
  const swept = {...v, origin:v.origin.slice()};
  let mouth;
  if (v.startRadius) {
    // The highest part of a swimming creature determines contact. A
    // surface-straddling body uses the full mouth, a submerged one the
    // sloped sides. Clip both portions, including a diagonal dive.
    mouth={...v,startRadius:undefined,radius:v.startRadius,length:height};
    swept.origin[1]-=height;
  } else if (v.kind === 'cylinder') { swept.origin[1]-=height; swept.length+=height; }
  else if (v.kind === 'cube' || v.kind==='line' && !v.pitch) { swept.origin[1]-=height/2; swept.height+=height; }
  else return;
  const d = [(end.x-start.x)/size,(end.elevation-start.elevation)/distance,(end.y-start.y)/size];
  const nx = Math.ceil(body.width/distance), nz = Math.ceil(body.depth/distance);
  for (let i=0;i<nx;i++) for (let j=0;j<nz;j++) {
    const p = [start.x/size+(i+.5)*body.width/distance/nx,start.elevation/distance,
      start.y/size+(j+.5)*body.depth/distance/nz];
    let hit = solidInterval(swept,p,d,0,1);
    if (mouth) {
      const rim=solidInterval(mouth,p,d,0,1);
      if (rim) hit=hit?[Math.min(hit[0],rim[0]),Math.max(hit[1],rim[1])]:rim;
    }
    if (!hit || hit[1]-hit[0]<1e-7) continue;
    const mid = (hit[0]+hit[1])/2;
    if (probe) {
      const entry=probe(mid);
      if (entry) return entry;
      continue;
    }
    const sample = bodyAt(body,grid,{x:start.x+mid*d[0]*size,y:start.y+mid*d[2]*size,
      elevation:start.elevation+mid*d[1]*distance});
    if (contactFor(plan,sample)?.hit) return sample;
  }
}

// Translate a cylinder/cube relative to the stationary creature, then test
// propagation from the actual intermediate origin. A token can be outside
// both endpoints while still being swept by the moving zone.
export function movingZoneEntry(plan,previous,token) {
  const {grid,spell,origin:end}=plan, body=spellBody(token,grid);
  if (!previous || contactFor(previous,body)?.hit) return;
  const current=spellTarget(plan,token,body);
  if (current && !current.reason) return current;
  // The 2024 Cloud of Daggers teleports. It has no intervening path.
  if (spell.id==='cloud-of-daggers') return;
  const start=previous.origin;
  if (spell.shape.kind==='cube' && start.direction!==end.direction) return;
  const dx=end.x-start.x,dy=end.y-start.y,dz=end.elevation-start.elevation;
  const p=token.document._source??token.document;
  const probe=f=>{
    const origin={...start,x:start.x+dx*f,y:start.y+dy*f,elevation:start.elevation+dz*f};
    const sample={...plan,origin,volume:spellVolume(spell.shape,origin,grid)};
    const entry=spellTarget(sample,token,body);
    if (entry && !entry.reason) return entry;
  };
  if (spell.shape.kind==='sphere')
    return sweepSphere({body,origin:start},{body,origin:end},body,grid,plan.volume,probe);
  return crossing(previous,body,p,{x:p.x-dx,y:p.y-dy,elevation:p.elevation-dz},probe);
}

function bodyAt(body,grid,p) {
  return {...body,x:p.x+body.width*grid.size/grid.distance/2,y:p.y+body.depth*grid.size/grid.distance/2,
    elevation:p.elevation,top:p.elevation+(body.top-body.elevation)};
}

function pathOf(movement) {
  const points = [movement?.origin,...(movement?.passed?.waypoints ?? []).filter(p=>!p.intermediate)];
  if (points.length < 2 || points.length > 1025 || points.some(p=>![p?.x,p?.y,p?.elevation].every(Number.isFinite)))
    throw Error('无法核实穿越区域的原生移动路径');
  return points;
}

// Clip the confirmed polyline to the ground layer. Merge intervals across
// all occupied columns before counting feet: a large creature pays once.
export function thornTravel(plan,token,movement) {
  const {grid,volume}=plan, {size,distance}=grid, points=pathOf(movement);
  const body=spellBody(token,grid), nx=Math.ceil(body.width/distance), nz=Math.ceil(body.depth/distance);
  const layer={...volume,origin:volume.origin.slice(),length:.0398};
  layer.origin[1]-=.0199;
  if (nx*nz*(points.length-1)>16384) throw Error('地面路径过长，需 GM 核对');
  let length=0, entry;
  for (let i=1;i<points.length;i++) {
    const p=points[i-1], q=points[i];
    if (movement.teleport || q.teleport || q.action==='teleport' || q.action==='fly' || p.x===q.x && p.y===q.y) continue;
    const d=[(q.x-p.x)/size,(q.elevation-p.elevation)/distance,(q.y-p.y)/size];
    const len=Math.hypot(...d);
    if (!len) continue;
    const intervals=[];
    for (let x=0;x<nx;x++) for (let y=0;y<nz;y++) {
      const start=[p.x/size+(x+.5)*body.width/distance/nx,p.elevation/distance,p.y/size+(y+.5)*body.depth/distance/nz];
      const hit=solidInterval(layer,start,d,0,1);
      if (hit && hit[1]>hit[0]) intervals.push(hit);
    }
    let until=0;
    for (const [lo,hi] of intervals.sort((a,b)=>a[0]-b[0])) {
      const low=Math.max(lo,until);
      if (hi<=low) continue;
      until=hi;
      const n=Math.ceil((hi-low)*len*2);
      for (let j=0;j<n;j++) {
        const f=low+(j+.5)*(hi-low)/n;
        const at=bodyAt(body,grid,{x:p.x+f*d[0]*size,y:p.y+f*d[2]*size,elevation:p.elevation+f*d[1]*distance});
        const target=spellTarget(plan,token,at);
        if (!target || target.reason) continue;
        entry=target;
        length+=(hi-low)*len/n;
      }
    }
  }
  return {entry,feet:length*distance*feet(grid.units)};
}

export function areaEntry(plan, token, movement) {
  const body = spellBody(token,plan.grid), points=pathOf(movement);
  let inside = contactFor(plan,bodyAt(body,plan.grid,points[0]))?.hit;
  for (let i=1;i<points.length;i++) {
    const p = points[i], current = bodyAt(body,plan.grid,p), hit = contactFor(plan,current)?.hit;
    if (!inside) {
      if (hit) return current;
      if (!movement.teleport && !p.teleport && p.action !== 'teleport') {
        const crossed = crossing(plan,body,points[i-1],p);
        if (crossed) return crossed;
      }
    }
    inside = hit;
  }
}

// Sweep the sphere relative to each occupied vertical column. The Minkowski
// sum is a capsule. Its cylinder and two caps give exact crossing intervals,
// even for a dashing caster or a flyer that passes above both endpoints.
function sweepSphere(start,end,body,grid,volume,at) {
  const {size,distance}=grid, h=(body.top-body.elevation)/distance;
  const a=start.body,b=end.body,c=start.origin,d=end.origin;
  const v=[(b.x-a.x-d.x+c.x)/size,(b.elevation-a.elevation-d.elevation+c.elevation)/distance,(b.y-a.y-d.y+c.y)/size];
  const cap={...volume,origin:[0,-h,0]};
  const solids=[{...volume,origin:[0,0,0]},cap,{...cap,kind:'cylinder',direction:0,pitch:Math.PI/2,length:h}];
  const nx=Math.ceil(body.width/distance), nz=Math.ceil(body.depth/distance);
  for (let i=0;i<nx;i++) for (let j=0;j<nz;j++) {
    const p=[(a.x-c.x)/size+((i+.5)/nx-.5)*body.width/distance,(a.elevation-c.elevation)/distance,
      (a.y-c.y)/size+((j+.5)/nz-.5)*body.depth/distance];
    for (const solid of solids) {
      const interval=solidInterval(solid,p,v,0,1);
      if (!interval || interval[1]-interval[0]<1e-7) continue;
      const hit=at((interval[0]+interval[1])*.5);
      if (hit) return hit;
    }
  }
}

export function sphereEntry(plan,token,movement,casting) {
  if (plan.spell.when.follow && (token===plan.source || plan.spell.warded.includes(token.id))) return;
  const {grid,spell}=plan, body=spellBody(token,grid), mover=casting ? spellBody(plan.source,grid) : body;
  const sample=p=>{
    const at=bodyAt(mover,grid,p);
    const origin=casting ? bodyCenter(at) : plan.origin;
    return {origin,body:casting ? body : at,plan:casting ? {...plan,origin,volume:spellVolume(spell.shape,origin,grid)} : plan};
  };
  const hit=s=>contactFor(s.plan,s.body)?.hit;
  const points=pathOf(movement);
  let start=sample(points[0]), inside=hit(start);
  for (let i=1;i<points.length;i++) {
    const p=points[i-1], q=points[i], end=sample(q), entered=hit(end);
    if (!inside) {
      if (entered) return spellTarget(end.plan,token,end.body);
      if (!movement.teleport && !q.teleport && q.action!=='teleport') {
        const found=sweepSphere(start,end,body,grid,plan.volume,t=>{
          const s=sample({x:p.x+t*(q.x-p.x),y:p.y+t*(q.y-p.y),elevation:p.elevation+t*(q.elevation-p.elevation)});
          if (hit(s)) return spellTarget(s.plan,token,s.body);
        });
        if (found) return found;
      }
    }
    inside=entered;start=end;
  }
}
