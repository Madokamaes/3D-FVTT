// Only world Actor references are accepted. All dimensions, flags and images
// come from the live Actor's prototype, never from the drag payload.
import { nativeSurfacePosition, readSurfaceNavigation, surfaceSupport } from './surface-navigation.js';

const fail = message => { throw new Error(message); };
const unavailable = () => fail('这里无法放置棋子，请选择可见、空旷且能完整站立的位置。');
const finite = Number.isFinite;
const values = collection => collection?.values?.() ?? [];

// Clip a wall segment against the open footprint. Touching its boundary is OK.
function crosses([x,y,u,v], left,top,right,bottom) {
  let lo=0, hi=1;
  for (const [p,d,min,max] of [[x,u-x,left,right],[y,v-y,top,bottom]]) {
    if (!d) { if (p<=min || p>=max) return false; continue; }
    const a=(min-p)/d, b=(max-p)/d;
    lo=Math.max(lo,Math.min(a,b)); hi=Math.min(hi,Math.max(a,b));
    if (lo>=hi) return false;
  }
  return true;
}

export function validateActorLanding(ctx, position) {
  const {canvas,game}=ctx, {scene,dimensions:d}=canvas, {grid}=scene;
  const {x,y,width,height,elevation}=position;
  const right=x+width*grid.size, bottom=y+height*grid.size;
  if (![0,1].includes(grid.type) || ![x,y,width,height,elevation,grid.size,grid.distance,
    d.sceneX,d.sceneY,d.sceneWidth,d.sceneHeight].every(finite) || Math.min(width,height,grid.size,grid.distance)<=0
    || x<d.sceneX || y<d.sceneY || right>d.sceneX+d.sceneWidth || bottom>d.sceneY+d.sceneHeight) unavailable();
  const full=scene.tokenVision===false || (game.user.isGM && !ctx.gmVisionPreview);
  if (!full) {
    // Never query undisclosed topology, occupancy or walls by dropping a token.
    if (scene.flags?.['fvtt-browser-3d']?.surfaceNavigation?.enabled || ctx.gmVisionPreview) unavailable();
    for (const a of [.01,.5,.99]) for (const b of [.01,.5,.99])
      if (canvas.visibility?.testVisibility?.({x:x+a*(right-x),y:y+b*(bottom-y)},{tolerance:0,object:null})!==true) unavailable();
  }
  const top=elevation+Math.max(width,height)*grid.distance;
  const nav=full && readSurfaceNavigation(scene,d);
  if (nav) {
    const support=surfaceSupport(nav,nativeSurfacePosition(nav,position));
    if (!support.graded && Math.abs(support.elevation-elevation)>1e-6) unavailable();
    position.elevation=support.elevation;
    for (const level of nav.levels ?? []) for (const solid of [level.slab,level.ceiling]) {
      if (!solid) continue;
      for (const [i,j] of support.cells) {
        const h=level.heights[j][i];
        if (!finite(h) || solid.openings.some(([a,b])=>a===i && b===j)) continue;
        const low=solid===level.slab ? h-solid.thickness : solid.elevation;
        if (low<top-1e-6 && low+solid.thickness>elevation+1e-6) unavailable();
      }
    }
  }
  for (const wall of values(scene.walls)) {
    if (!full && wall.object?.visible!==true) continue;
    if (!wall.move || (wall.door && wall.ds===1)) continue;
    const band=wall.flags?.['wall-height'];
    if ((finite(band?.top) && band.top<=elevation) || (finite(band?.bottom) && band.bottom>=top)) continue;
    if (crosses(wall.c,x,y,right,bottom)) unavailable();
  }
  for (const other of values(scene.tokens)) {
    if (!game.user.isGM && (other.hidden || other.isSecret || !other.object?.isVisible || !other.object.visible)) continue;
    const ceiling=other.object?.losHeight ?? other.elevation+Math.max(other.width,other.height)*grid.distance;
    if (other.elevation>=top || ceiling<=elevation) continue;
    if (x<other.x+other.width*grid.size && right>other.x && y<other.y+other.height*grid.size && bottom>other.y) unavailable();
  }
  return position;
}

export async function dropWorldActor(view,event,data,active) {
  const {game,canvas,geometryCache}=view.getContext();
  const scene=canvas.scene, user=game.user, revision=geometryCache?.routeRevision;
  if (data?.type!=='Actor') unavailable();
  const id=/^Actor\.([a-zA-Z0-9_-]+)$/.exec(data.uuid)?.[1] ?? (!data.uuid && !data.pack ? data.id : null);
  const actor=id && game.actors.get(id);
  if (!actor) fail('请从当前世界的角色目录拖入人物卡。');
  function check() {
    const ctx=view.getContext();
    if (view.snapshot?.vision?.ready!==true || view.snapshot.vision.withdrawing || !active() || !game.ready || !canvas.ready || !game.socket?.connected || scene!==canvas.scene
      || ctx.game!==game || ctx.canvas!==canvas || game.user!==user || game.actors.get(id)!==actor
      || view.key!==game.world.id+'/'+scene.id || view.snapshot?.key!==view.key
      || geometryCache!==ctx.geometryCache || geometryCache?.invalid || geometryCache?.routeRevision!==revision) fail('场景或操作已变化，请重新拖放。');
    if (!user.can('TOKEN_CREATE') || !actor.isOwner || (game.paused && !user.isGM))
      fail('当前无法创建这张人物卡的棋子，请检查所有权、创建权限与暂停状态。');
    return ctx;
  }
  const ctx=check(), frame=view.snapshot.coordinateFrame;
  if (!frame || frame.size!==scene.grid.size || frame.sceneX!==canvas.dimensions.sceneX || frame.sceneY!==canvas.dimensions.sceneY
    || view.snapshot.vision?.ready!==true || view.snapshot.vision.withdrawing) unavailable();
  if (scene.tokenVision!==false && (!user.isGM || ctx.gmVisionPreview)
    && scene.flags?.['fvtt-browser-3d']?.surfaceNavigation?.enabled) unavailable();
  // Capture the ray before wildcard image resolution or a camera change.
  if (view.snapshot.routeRevision!=null && revision!==view.snapshot.routeRevision) unavailable();
  const hit=view.teleportPoint(event,ctx,{elevation:frame.baseElevation});
  if (!hit) unavailable();
  const hooks=ctx.Hooks ?? globalThis.Hooks;
  const payload={type:'Actor',uuid:actor.uuid,...hit};
  if (hooks.call('dropCanvasData',canvas,payload,event)===false) return;
  const token=await actor.getTokenDocument({hidden:!!(user.isGM && event.altKey),
    sort:Math.max(canvas.tokens.getMaxSort()+1,0)},{parent:scene});
  const fresh=check();
  const config=fresh.CONFIG ?? globalThis.CONFIG;
  const pos=config.Token.objectClass._getDropActorPosition(token,hit,{snap:false});
  if (token.actorId!==id || !token.canUserModify(user,'create')) unavailable();
  token.updateSource(validateActorLanding(fresh,pos));
  // Other modules may veto a creation. Check the final unsaved document again
  // after async pre-create work, without relaxing any native validation.
  const stamp=globalThis.foundry?.utils?.randomID?.() ?? globalThis.crypto.randomUUID();
  const guard=hooks.on('preCreateToken',(doc,raw,options)=>{
    if (options?.fvtt3dDrop!==stamp) return;
    try {
      const p=doc._source;
      if (doc.parent!==scene || p.actorId!==id || ['x','y','width','height','elevation'].some(k=>p[k]!==pos[k])) return false;
      validateActorLanding(check(),{...pos});
    } catch { return false; }
  });
  try {
    const created=await token.constructor.create(token,{parent:scene,fvtt3dDrop:stamp});
    if (!created) unavailable();
    return created;
  } finally { hooks.off('preCreateToken',guard); }
}
