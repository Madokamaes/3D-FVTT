import { supportedMajor } from './runtime-version.js';
import {authorizeAerialCollision} from './aerial-native-collision.js';
import {compileAerialNavigation,findAerialPath,searchAerialPath,planAerialSegment} from './aerial-navigation.js';
import {routeCandidate} from './route-candidate.js';
import {readSurfaceNavigation} from './surface-navigation.js';
import {levelFloorRectangles} from './level-floors.js';
import { movementSegmentVisible } from './movement-budget.js';
import { flightMode } from './flight-control.js';
const finite=Number.isFinite;
const fail=message=>{throw new Error(message);};
const values=collection=>Array.from(collection?.values?.()??collection??[]);
let nextSubmission=0;
const geometryStamp=scene=>JSON.stringify([scene.grid,scene.width,scene.height,scene.padding,scene.flags,values(scene.walls).map(w=>[w.c,w.move,w.door,w.ds,w.dir,w.flags]),values(scene.tiles).map(t=>[t.x,t.y,t.width,t.height,t.elevation,t.rotation,t.texture,t.flags])]);
const status = (effect, id) => effect?.statuses?.has?.(id) === true
  || (Array.isArray(effect?.statuses) && effect.statuses.includes(id));
const liveEffect = effect => !!effect && effect.disabled !== true && effect.isSuppressed !== true && effect.active !== false;

// The native target effect often points to a caster concentration ActiveEffect,
// not directly to an Item on the target. Resolve only readable owned documents;
// concentration itself is bookkeeping, never proof that its caster is a target.
export function hasNativeLevitateEffect(context, actor) {
  const concentrating = (context.CONFIG ?? globalThis.CONFIG)?.specialStatusEffects?.CONCENTRATING ?? 'concentrating';
  const isConcentration = effect => status(effect, concentrating) || status(effect, 'concentrating');
  const items = values(actor?.items);
  const resolve = uuid => {
    if (typeof uuid !== 'string' || !uuid) return null;
    const local = items.find(item => item.uuid === uuid) ?? values(actor?.effects).find(effect => effect.uuid === uuid);
    if (local) return local;
    const lookup = context.fromUuidSync ?? globalThis.fromUuidSync;
    if (typeof lookup !== 'function') return null;
    try { return lookup(uuid); } catch { return null; }
  };
  const readable = document => {
    if (!document) return false;
    try {
      const owner = document.actor ?? (document.parent?.documentName === 'Actor' ? document.parent : document.parent?.actor);
      return owner === actor || items.includes(document) || values(actor?.effects).includes(document)
        || context.game?.user?.isGM === true
        || owner?.testUserPermission?.(context.game?.user, 'OBSERVER') === true;
    } catch { return false; }
  };
  const sourceIsLevitate = (source, seen = new Set()) => {
    if (!readable(source) || seen.has(source) || seen.size >= 4) return false;
    seen.add(source);
    if (source.system?.identifier === 'levitate') return source.type === 'spell';
    if (!liveEffect(source)) return false;
    if (source.parent?.documentName === 'Item') return sourceIsLevitate(source.parent, seen);
    return sourceIsLevitate(resolve(source.origin), seen);
  };
  return values(actor?.appliedEffects ?? actor?.effects).some(effect => {
    if (!liveEffect(effect) || isConcentration(effect)) return false;
    const dependency = effect.flags?.dnd5e?.dependentOn;
    if (dependency) {
      const parent = resolve(dependency);
      if (!readable(parent) || !liveEffect(parent)) return false;
    }
    if (status(effect, 'levitating')) return true;
    if (effect.parent?.documentName === 'Item' && sourceIsLevitate(effect.parent)) return true;
    return sourceIsLevitate(resolve(effect.origin));
  });
}
export function aerialMovementModes(context,doc){
  const modes=[];
  if(context.game?.system?.id==='dnd5e'&&finite(doc.actor?.system?.attributes?.movement?.fly)&&doc.actor.system.attributes.movement.fly>0)modes.push('fly');
  if(context.game?.system?.id==='dnd5e'&&hasNativeLevitateEffect(context,doc.actor))modes.push('levitate');
  if(context.game?.user?.isGM===true)modes.push('free');
  return modes;
}
// Wall/terrain normalization is independent of altitude, token size and user
// motion. Native tile bounds can change after a texture has finished loading,
// so compare their actual current extents as well as the document revision.
function prepareAirspace({ canvas, geometryCache: cache },scene,dim,grid){
  const solids=[];
  // Levels tests tile elevation planes only when a ray changes elevation.
  // Sparse rays cannot establish whole-body clearance (especially horizontal
  // flight). Use the native rotated/scaled bounds as a conservative full plane.
  // Transparent holes require native movement; they are not inferred as safe.
  for(const tile of values(scene.tiles)){
    if(tile.flags?.levels?.noCollision||tile.elevation===-Infinity)continue;
    if(!finite(tile.elevation))fail('原生楼板高程无效，不能验证三维飞行');
    const bounds=tile.object?.bounds??canvas.tiles?.get?.(tile.id)?.bounds;
    if(!bounds||![bounds.x,bounds.y,bounds.width,bounds.height].every(finite)||bounds.width<=0||bounds.height<=0)
      fail('原生楼板边界尚未就绪，不能验证三维飞行');
    solids.push({minX:(bounds.x-dim.sceneX)/grid.size,minY:(bounds.y-dim.sceneY)/grid.size,
      maxX:(bounds.x+bounds.width-dim.sceneX)/grid.size,maxY:(bounds.y+bounds.height-dim.sceneY)/grid.size,
      bottom:tile.elevation,top:tile.elevation});
  }
  const tiles=JSON.stringify(solids);
  const live=cache?.scene===scene&&!cache.invalid;
  if(live&&cache.airspace?.tiles===tiles)return cache.airspace;
  const surface=scene.flags?.['fvtt-browser-3d']?.surfaceNavigation?.version===2 && readSurfaceNavigation(scene,dim,cache);
  if(surface?.version===2)for(const level of surface.levels)for(const ceiling of [false,true]){
    if(!(ceiling?level.ceiling:level.slab))continue;
    for(const r of levelFloorRectangles(level,surface,{ceiling}))solids.push({minX:r.x,minY:r.y,maxX:r.x+r.width,maxY:r.y+r.depth,bottom:r.bottom,top:r.top});
  }
  const walls=[];
  for(const wall of scene.walls??[]){
    if(wall.move===0||(wall.door>0&&wall.ds===1))continue;
    const c=wall.c?.map((v,i)=>(v-(i%2?dim.sceneY:dim.sceneX))/grid.size);
    walls.push({c,bottom:wall.flags?.['wall-height']?.bottom,top:wall.flags?.['wall-height']?.top});
  }
  let highest=-Infinity;
  for(const list of [walls,solids])for(const o of list)for(const z of [o.bottom,o.top])if(finite(z))highest=Math.max(highest,z);
  const base=compileAerialNavigation({bounds:{minX:0,minY:0,maxX:dim.sceneWidth/grid.size,
    maxY:dim.sceneHeight/grid.size,minElevation:0,maxElevation:1},distance:grid.distance,walls,solids});
  const airspace={base,highest,tiles};
  if(live)cache.airspace=airspace;
  return airspace;
}
const fullGeometry = ({canvas,game,gmVisionPreview}) => canvas.scene.tokenVision === false
  || (game.user.isGM === true && gmVisionPreview !== true);

function levelsClear(api, doc, grid, bodyHeight, origin, target) {
  for(const dx of [-doc.width*grid.size/2+0.01,0,doc.width*grid.size/2-0.01])
    for(const dy of [-doc.height*grid.size/2+0.01,0,doc.height*grid.size/2-0.01])
      for(const z of [0.01,bodyHeight/2,bodyHeight-0.01]){
        const p={x:origin.x+dx,y:origin.y+dy,z:origin.elevation+z},q={x:target.x+dx,y:target.y+dy,z:target.elevation+z};
        if(api.testCollision(p,q,'collision')!==false)return false;
      }
  return true;
}

function flightRuntime(context) {
  const {game}=context;
  if(!supportedMajor(game.version, 13)||game.system?.id!=='dnd5e'||!supportedMajor(game.system.version, 5))fail('三维飞行目前只适配 FVTT 13 与 D&D5e 5');
  const api=(context.CONFIG??globalThis.CONFIG)?.Levels?.API;
  const levels=game.modules?.get('levels'), walls=game.modules?.get('wall-height');
  if(levels?.active!==true||!supportedMajor(levels.version,6)||walls?.active!==true||!supportedMajor(walls.version,7)
    ||typeof api?.testCollision!=='function')fail('三维飞行需要启用 Levels 6 与 Wall Height 7；原生移动保持可用');
  return api;
}

export function aerialMoveDestination(context,doc,destination,{movementMode,preview=false,origin,runSearch,keyboard=false,direct=false}={}){
  if(!aerialMovementModes(context,doc).includes(movementMode))fail('当前棋子没有此飞行／悬浮能力；自由三维移动仅供 GM 裁定');
  const {canvas,game}=context,scene=canvas.scene,grid=scene.grid,dim=canvas.dimensions;
  const manual = keyboard && !preview && flightMode(movementMode);
  const masked = !fullGeometry(context);
  if(masked && (!manual || context.gmVisionPreview || movementMode!=='fly'))fail('当前视野未公开完整几何，不能探测隐藏空间进行三维寻路；请使用原生移动');
  const api=flightRuntime(context);
  const object=canvas.tokens.get(doc.id),source=origin??doc._source??doc;
  const bodyHeight=object?.losHeight-doc.elevation;
  if(!finite(bodyHeight)||bodyHeight<=0||!finite(grid.distance)||grid.distance<=0||typeof object?.checkCollision!=='function')fail('棋子原生规则高度或移动碰撞接口尚未就绪');
  const start={x:(source.x-dim.sceneX)/grid.size,y:(source.y-dim.sceneY)/grid.size,elevation:source.elevation,width:doc.width,height:doc.height,bodyHeight};
  const end={x:(destination.x-dim.sceneX)/grid.size,y:(destination.y-dim.sceneY)/grid.size,elevation:destination.elevation};
  if(![start.x,start.y,start.elevation,end.x,end.y,end.elevation].every(finite))fail('棋子三维起点或落点无效');
  if (masked) {
    // Only a direct command on the visible footprint. Do not enumerate walls,
    // tiles, alternatives or future cells. Let Foundry constrain it first.
    if (Math.max(Math.abs(start.x-end.x), Math.abs(start.y-end.y))>1.00001
      || !movementSegmentVisible(context,doc,source,destination)) fail('飞行方向超出当前视野，已停下');
    const point = {...destination,action:'fly'};
    return {...point,nativeFlight:true,movementMode,surfacePath:[point]};
  }
  const {base,highest}=prepareAirspace(context,scene,dim,grid);
  // The finite search envelope expands with each pair of endpoints.
  const margin=Math.max(grid.distance*4,bodyHeight*2);
  const ground=scene.flags?.levels?.backgroundElevation??scene.flags?.['fvtt-browser-3d']?.groundElevation??0;
  if(!finite(ground))fail('场景地面高程无效');
  const bottom=Math.min(start.elevation,end.elevation,ground);
  const top=Math.max(highest,start.elevation,end.elevation)+margin+bodyHeight;
  if(!finite(top)||top<=bottom)fail('三维导航需要有效的上下高程');
  const nav={...base,bounds:{...base.bounds,minElevation:bottom,maxElevation:top}};
  const nativePoint=p=>({x:dim.sceneX+(p.x+doc.width/2)*grid.size,y:dim.sceneY+(p.y+doc.height/2)*grid.size,elevation:p.elevation});
  let nativeQueries=0;
  const canTraverse=(a,b)=>{
    if(++nativeQueries>256)return false;
    const origin=nativePoint(a),target=nativePoint(b);
    const release=authorizeAerialCollision(context,object,[[origin,target]],bodyHeight,()=>aerialMovementModes(context,doc).includes(movementMode));
    try {if(object.checkCollision(target,{origin,type:'move',mode:'any'})!==false)return false;} finally {release();}
    // Levels additionally knows native tiles/roofs not present in authored data.
    // Sample footprint corners and centre at feet and head; authored geometry
    // above still applies continuous full-volume clipping rather than just rays.
    return levelsClear(api,doc,grid,bodyHeight,origin,target);
  };
  const levitate=movementMode==='levitate';
  // This is only the route bound for levitate, not action expenditure or a grant
  // of flying speed. Native costs/history/permissions still decide submission.
  if(levitate&&grid.units!=='ft')fail('悬浮术的 20 尺限制目前仅适配 ft 场景单位');
  const revision=context.geometryCache?.routeRevision;
  const check=()=>{
    if(nativeQueries>=256)fail('三维原生碰撞查询达到上限；请缩短路径');
    if(context.geometryCache?.invalid||context.geometryCache?.routeRevision!==revision
      ||canvas.scene!==scene||canvas.tokens.get(doc.id)!==object||object.losHeight-doc.elevation!==bodyHeight
      ||!(scene.tokenVision===false||(game.user.isGM===true&&context.gmVisionPreview!==true)))
      fail('三维通路已变化，请重新选取落点');
  };
  const options={action:levitate?'levitate':'fly',budget:levitate?20:Infinity,canTraverse,maxNodes:8000,check};
  const candidate=!manual&&!direct&&(preview||runSearch)&&routeCandidate(context,doc,['air',movementMode,bodyHeight],
    start,end,preview,()=>JSON.stringify([dim,geometryStamp(scene)]));
  const cached=candidate&&candidate.read((a,b)=>{
    // A moving tile or a changed native backend can invalidate even the last
    // known path. Check the full volume as well as all native samples.
    try { planAerialSegment(nav,{...start,...a},b,options); return true; } catch { return false; }
  });
  function finish(path){
    if(!aerialMovementModes(context,doc).includes(movementMode))fail('当前棋子已失去此移动能力');
    if(candidate)candidate.save(path);
    const surfacePath=path.map((p,i)=>({x:dim.sceneX+p.x*grid.size,y:dim.sceneY+p.y*grid.size,
      elevation:p.elevation,action:'fly',snapped:false,explicit:true,checkpoint:i===path.length-1}));
    return {...destination,action:'fly',surfaceTarget:true,surfacePath,surfaceWallsChecked:true,aerialRoute:true,movementMode,
      ...(levitate?{aerialNotice:'仅规划悬浮垂直位移；不授予飞行速度；施法者操控其他目标及动作消耗仍需原生法术／GM 处理'}:{})};
  }
  if(manual||direct)return finish(planAerialSegment(nav,start,end,options).path);
  if(cached)return finish(cached);
  if(runSearch)return Promise.resolve(runSearch(searchAerialPath(nav,start,end,options))).then(result=>finish(result.path));
  return finish(findAerialPath(nav,start,end,options).path);
}

// The last cancellable hook receives the actual prefix allowed by core.
// No alternate paths, collision previews or geometry stamps under fog.
export function validateNativeFlight(context,doc,origin,movement,mode) {
  const {canvas}=context, grid=canvas.scene.grid;
  const actor=canvas.tokens.get(doc.id), height=actor.losHeight-doc.elevation;
  const passed=movement.passed?.waypoints;
  if(!Array.isArray(passed)||!passed.length||mode!=='fly'||fullGeometry(context)||context.gmVisionPreview
    || !aerialMovementModes(context,doc).includes(mode) || !(height>0) || !finite(height))return false;
  // Snapped intermediate grid centres are cost samples, not path corners.
  const points=passed.filter(p=>!p?.intermediate);
  if(!points.length||points.length>256)return false;
  // Native terrain may subdivide the requested edge. Check the entire receipt
  // before any Levels query, never just the chord to the final waypoint.
  let from=origin;
  for(const p of points) {
    if(p?.action!=='fly'||![p.x,p.y,p.elevation].every(finite)
      || p.width!==doc.width || p.height!==doc.height || p.shape!==origin.shape
      || Math.max(Math.abs(p.x-origin.x),Math.abs(p.y-origin.y))>grid.size
      || !movementSegmentVisible(context,doc,from,p))return false;
    from=p;
  }
  const api=flightRuntime(context);
  const center=p=>({x:p.x+doc.width*grid.size/2,y:p.y+doc.height*grid.size/2,elevation:p.elevation});
  return points.every((p,i)=>levelsClear(api,doc,grid,height,center(i ? points[i-1] : origin),center(p)));
}

export function authorizeAerialSubmission(context,doc,destination,validateCurrent=()=>true){
  const object=context.canvas.tokens.get(doc.id),source=doc._source??doc,grid=context.canvas.scene.grid;
  const center=p=>({x:p.x+doc.width*grid.size/2,y:p.y+doc.height*grid.size/2,elevation:p.elevation});
  const points=[source,...destination.surfacePath].map(center),scene=context.canvas.scene,user=context.game.user;
  // A live scene revision is revoked by wall, door, tile and scene updates.
  // Don't stringify a multi-megabyte height field on every polygon sample.
  // Isolated callers without the native hook subscription still compare data.
  const cache=context.geometryCache,revision=cache?.routeRevision;
  const live=cache?.scene===scene && cache.stamp && !cache.invalid;
  const stamp=live ? null : geometryStamp(scene);
  const unchanged=live ? ()=>!cache.invalid && cache.routeRevision===revision : ()=>geometryStamp(scene)===stamp;
  const size=[doc.width,doc.height,object.losHeight-doc.elevation];
  const hooks=context.Hooks??globalThis.Hooks;
  if(typeof hooks?.on!=='function'||typeof hooks?.off!=='function')fail('原生移动提交校验接口不可用');
  const dimensions=JSON.stringify(context.canvas.dimensions);
  const sourcePosition=JSON.stringify([source.x,source.y,source.elevation,source.shape]);
  const stillAllowed=()=>
    validateCurrent()===true&&context.game.ready===true&&context.game.socket?.connected===true&&context.canvas.ready===true&&context.canvas.scene===scene&&context.game.user===user
    &&(!context.game.paused||user.isGM===true)&&context.canvas.tokens.get(doc.id)===object&&scene.tokens.get(doc.id)===doc&&doc.rendered===true
    &&doc.canUserModify?.(user,'update')===true&&(user.isGM===true||doc.actor?.testUserPermission?.(user,'OWNER')===true)
    &&(scene.tokenVision===false||(user.isGM===true&&context.gmVisionPreview!==true))
    &&(user.isGM===true||(!doc.hidden&&doc.isSecret!==true&&object.visible===true&&object.isVisible===true))
    &&doc.width===size[0]&&doc.height===size[1]&&object.losHeight-doc.elevation===size[2]&&unchanged()
    &&JSON.stringify([(doc._source??doc).x,(doc._source??doc).y,(doc._source??doc).elevation,(doc._source??doc).shape])===sourcePosition
    &&JSON.stringify(context.canvas.dimensions)===dimensions&&aerialMovementModes(context,doc).includes(destination.movementMode);
  const submission=++nextSubmission;
  // Core awaits the system pre-update movement handler AFTER collision checks.
  // The synchronous hook below is its final cancellation point before commit.
  const hook=hooks.on('preMoveToken',(token,movement,operation)=>{
    if(token!==doc||operation?.fvtt3dAerialSubmission!==submission)return;
    try{return stillAllowed()===true?undefined:false;}catch{return false;}
  });
  let release;
  try{release=authorizeAerialCollision(context,object,points.slice(1).map((p,i)=>[points[i],p]),size[2],stillAllowed);}
  catch(error){hooks.off('preMoveToken',hook);throw error;}
  const cleanup=()=>{try{release();}finally{hooks.off('preMoveToken',hook);}};
  cleanup.options={fvtt3dAerialSubmission:submission};
  return cleanup;
}
