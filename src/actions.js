import { findNearestReachablePoint } from './path-smoothing.js';
import { usesTurnMovement, readTokenMovementBudget, evaluatePathBudget } from './movement-budget.js';
import { TRAVEL_SPEED, STAIR_SPEED, FLIGHT_SPEED } from "./board-scale.js";
import { createContinuousMover, flatRoute } from './continuous-movement.js';
import { aerialMovementModes, aerialMoveDestination, authorizeAerialSubmission, validateNativeFlight } from './aerial-navigation-runtime.js';
import { flightMode, preferredFlight, flightTogglePoint, stridePoint, flightFloor } from './flight-control.js';
import { previewNativeMove, runPreviewSearch } from "./movement-preview.js";
import { surfaceMoveDestination, surfaceStandingCheck, usesSurfaceMovement } from "./surface-navigation-runtime.js";
import {readSurfaceNavigation,nativeSurfacePosition,surfaceLevelStep} from './surface-navigation.js';

// All operations resolve fresh documents at the instant of the user's action.
// Never use projected snapshots as permission proof or directly edit _source.
export const sceneKey = ({ game, canvas }) => canvas?.scene
  ? `${game?.world?.id ?? "world"}/${canvas.scene.id}` : null;
const localLevelStep = Symbol('local level step');
const permitted = fn => { try { return fn() === true; } catch { return false; } };

export function tokenCapabilities({ game, canvas, allowMovement = false }, doc, listModes = true) {
  const object = canvas?.tokens?.get?.(doc?.id);
  const ready = game?.ready === true && game.socket?.connected === true && canvas?.ready === true && Boolean(game.user);
  const visible = ready && Boolean(doc) && (game.user.isGM === true ||
    (!doc.hidden && doc.isSecret !== true && object?.isVisible === true && object.visible === true));
  const owner = visible && (game.user.isGM === true || permitted(() => doc.actor.testUserPermission(game.user, "OWNER")));
  let moveReason = "";
  if (!visible) moveReason = "棋子暂不可见或连接未就绪";
  else if (!owner || !permitted(() => doc.canUserModify(game.user, "update"))) moveReason = "你没有移动这枚棋子的权限";
  else if (!allowMovement) moveReason = "GM 尚未在模组设置中开启三维移动";
  else if (game.paused && !game.user.isGM) moveReason = "游戏已暂停，暂不能移动";
  else if (![0, 1].includes(canvas.scene.grid?.type)) moveReason = "当前版本支持方格和无网格地图的三维移动";
  else if (![canvas.scene.grid.size,canvas.scene.grid.distance].every(n=>Number.isFinite(n) && n>0)) moveReason = "当前场景格距或距离比例无效";
  else if (doc.rendered !== true || !object || object.isPreview || typeof doc.move !== "function") moveReason = "原二维棋盘尚未准备好，请等待场景加载";
  return {
    canControl: owner && doc.rendered === true && Boolean(object) && !object.isPreview && typeof object.control === "function",
    canMove: !moveReason, moveReason,
    allowedAerialModes: listModes && !moveReason ? aerialMovementModes({game,canvas},doc) : [],
    canUseActivities: owner && game.system?.id === "dnd5e" && (!game.paused || game.user.isGM === true),
    canOpenSheet: visible && Boolean(doc.actor) && (game.user.isGM === true || permitted(() => doc.actor.testUserPermission(game.user, "LIMITED"))),
    canTarget: visible && Boolean(object) && !object.isPreview && typeof object.setTarget === "function",
    targeted: visible && object?.isTargeted === true
  };
}

export function moveDestination(context, doc, point, options = {}) {
  const { canvas } = context;
  const aerial = ['fly','levitate','free'].includes(options.movementMode);
  if(options.movementMode !== undefined && options.movementMode !== 'ground' && !aerial) throw new Error('三维移动模式无效');
  const surfaceTarget = Array.isArray(point) && point.length === 3;
  const full = canvas.scene.tokenVision === false || (context.game.user.isGM && !context.gmVisionPreview);
  if (surfaceTarget && !aerial && !full && !options[localLevelStep]) throw new Error('当前视野仅允许使用脚下的上下楼连接');
  const layered = surfaceTarget && !aerial ? canvas.scene?.flags?.['fvtt-browser-3d']?.surfaceNavigation : null;
  if (!Array.isArray(point) || ![2,3].includes(point.length) || !point.every(Number.isFinite)
    || (surfaceTarget && !aerial && (layered?.version !== 2 || layered.enabled !== true))) throw new Error("落点坐标或楼层高程无效");
  const { sceneX, sceneY, sceneWidth, sceneHeight } = canvas.dimensions ?? {};
  const size = canvas.scene.grid?.size;
  if (![sceneX, sceneY, sceneWidth, sceneHeight, size, doc.width, doc.height, doc.elevation].every(Number.isFinite)
    || size <= 0 || sceneWidth <= 0 || sceneHeight <= 0 || doc.width <= 0 || doc.height <= 0) throw new Error("场景坐标或棋子尺寸尚未就绪");
  const maskedPreview = options.preview && canvas.scene.tokenVision !== false
    && !(context.game.user.isGM === true && !context.gmVisionPreview);
  const elevation = surfaceTarget ? point[2] : options.origin?.elevation
    ?? (maskedPreview ? doc.elevation : doc._source?.elevation ?? doc.elevation);
  const candidate = { x: sceneX + (point[0] - doc.width / 2) * size,
    y: sceneY + (point[1] - doc.height / 2) * size, elevation };
  // Foundry rounds movement waypoints to pixels. A grid round trip such as
  // 411 -> 511.00000000000006 must not look like a native wall stop.
  if (options.keyboard && (!surfaceTarget || aerial)) {
    candidate.x = Math.round(candidate.x);
    candidate.y = Math.round(candidate.y);
  }
  const inside = p => Number.isFinite(p.x) && Number.isFinite(p.y)
    && p.x >= sceneX && p.y >= sceneY
    && p.x + doc.width * size <= sceneX + sceneWidth && p.y + doc.height * size <= sceneY + sceneHeight;
  const fits = p => inside(p) && inside({x:Math.round(p.x),y:Math.round(p.y)});
  let landing = candidate;
  if (!fits(candidate)) {
    const excess = Math.max(sceneX-candidate.x,sceneY-candidate.y,
      candidate.x+doc.width*size-sceneX-sceneWidth,candidate.y+doc.height*size-sceneY-sceneHeight);
    if (!full || aerial || surfaceTarget || excess > 2) throw new Error("落点超出地图边界，请让棋子完整落在地图内");
    landing = findNearestReachablePoint(options.origin ?? doc._source ?? doc,candidate,fits);
    if (!landing) throw new Error("棋子当前位置超出地图边界");
  }
  const routeDestination = aerial ? aerialMoveDestination : surfaceMoveDestination;
  return routeDestination(context, doc, { x:landing.x,y:landing.y, ...(landing !== candidate ? {truncated:true} : {}), elevation, snapped: false, explicit: true, checkpoint: true,
    ...(surfaceTarget ? {surfaceTarget:true} : {}) }, options);
}

export function createActions({ getContext, externalClock = false, beforeUseActivity = () => {}, runUseActivity = (activity, doc, ...args) => activity.use(...args) }) {
  const pending = new Set();
  const resolve = (request, listModes = !request.display) => {
    const context = getContext();
    if (!request || request.sceneKey !== sceneKey(context)) throw new Error("场景已经切换，请重新选择棋子");
    const doc = context.canvas?.scene?.tokens?.get?.(request.tokenId);
    if (!doc) throw new Error("这枚棋子已不在当前场景");
    return { context, doc, caps: tokenCapabilities(context, doc, listModes) };
  };
  const requireSingleControl=(context,doc)=>{
    const controlled=context.canvas.tokens.controlled;
    if(!Array.isArray(controlled)||controlled.length!==1||controlled[0]!==context.canvas.tokens.get(doc.id))
      throw new Error('请先指定一位原生行动人物，再使用 WASD 或上下楼移动');
  };
  const requireActingMover=(context,doc,request,settling=false)=>{
    requireSingleControl(context,doc);
    if(!settling && (context.targetSelector?.isActive||context.targetPolicy?.busy
      ||pending.has(`activity/${doc.actor?.uuid??doc.actor?.id??`${request.sceneKey}/${doc.id}`}`)))
      throw new Error('请先完成目标选择或动作结算；Shift＋WASD 仍可调整镜头');
  };
  let sequence=0;
  async function submit(context,doc,destination,request) {
    let releaseAerial;
    // Only positions and requested native actions cross the document boundary.
    // Preview terrain/cost must never become an explicit cost override.
    const waypoint = p => ({x:Math.round(p.x),y:Math.round(p.y),elevation:p.elevation,
      ...(p.action ? {action:p.action} : {}),snapped:false,explicit:true,checkpoint:p.checkpoint !== false});
    const flying = destination.aerialRoute || destination.nativeFlight;
    if (flying) destination = {...destination,...waypoint(destination),surfacePath:destination.surfacePath.map(waypoint)};
    if (request.keyboard) requireActingMover(context,doc,request,request.settling);
    if (destination.aerialRoute) {
      let origin = doc._source ?? doc;
      // Reuse only an index maintained by live native hooks. Collision, actor
      // capabilities and tile bounds are still checked on each actual edge.
      const current = context.geometryCache?.stamp ? context : { ...context, geometryCache: { scene: context.canvas.scene } };
      for (const end of destination.surfacePath) {
        const checked = aerialMoveDestination(current,doc,end,{movementMode:request.movementMode,origin,direct:true});
        const last = checked.surfacePath.at(-1);
        if (checked.surfacePath.length !== 1 || !last || ['x','y','elevation'].some(k=>Math.abs(last[k]-end[k])>1e-6))
          throw new Error('飞行通路已变化，请重新选取落点');
        origin = end;
      }
    }
    const hooks=context.Hooks ?? globalThis.Hooks;
    if (destination.nativeFlight && (!hooks?.on || !hooks.off)) throw Error('无法验证原生飞行，请等待场景就绪');
    const serial=++sequence;
    const {x,y,elevation,width,height,shape}=doc._source ?? doc;
    // In fog, terrain may only become known to the native movement operation.
    // Use its already-constrained points at the cancellable hook; never query a
    // Region or a wall to discover what lies beyond the player's vision.
    const privateClamp = context.canvas.scene.tokenVision !== false && !(context.game.user.isGM && !context.gmVisionPreview)
      && usesTurnMovement(context,doc) && context.combatMovementLimit !== 'warn' && request.forceOverLimit !== true;
    let receipt, guard, movementId, clipped;
    const clearReceipt = () => { if (receipt != null) hooks?.off?.('moveToken',receipt); receipt = null; };
    function cleanup() {
      clearReceipt();
      if (guard != null) hooks?.off?.("preMoveToken",guard);
      guard = null;
      releaseAerial?.();
      releaseAerial = null;
    }
    if (request.recordedByFoundry && hooks?.on) {
      receipt = hooks.on('moveToken',(moving,movement,operation,user)=>{
        if (moving !== doc || operation?.fvtt3dStep !== serial || user?.id !== context.game.user.id
          || !movementId || movement.id !== movementId) return;
        request.recordedByFoundry();
        cleanup();
      });
    }
    guard=(request.display || request.signal || privateClamp || destination.nativeFlight) ? hooks?.on('preMoveToken',(moving,movement,operation)=>{
      if (moving!==doc || operation?.fvtt3dStep!==serial) return;
      try {
        const fresh=resolve(request), origin=movement.origin;
        if (request.signal?.aborted || !fresh.caps.canMove || fresh.doc!==doc || (request.display && !request.display.active())
          || !origin || origin.x!==x || origin.y!==y || origin.elevation!==elevation
          || origin.width!==width || origin.height!==height || origin.shape!==shape) return false;
        movementId = movement.id;
        if (request.keyboard) requireActingMover(fresh.context,doc,request,request.settling);
        if (destination.nativeFlight && !validateNativeFlight(fresh.context,doc,origin,movement,request.movementMode)) return false;
        if (privateClamp && movement.passed?.waypoints?.length) {
          const route = evaluatePathBudget(fresh.context,doc,origin,movement.passed.waypoints,{
            movementMode:request.movementMode,limitMode:fresh.context.combatMovementLimit,recorded:true
          });
          if (route?.clamped) {
            clipped = route.path.map((p,i)=>i===route.path.length-1 ? {...p,...route.nativeEnd} : p);
            return false;
          }
        }
      } catch { return false; }
    }) : null;
    try {
      if (destination.aerialRoute) releaseAerial = authorizeAerialSubmission(context,doc,destination,()=>{
        const fresh=resolve(request); return !request.signal?.aborted && fresh.doc===doc && fresh.caps.canMove;
      });
      const animation = {movementSpeed:flying ? FLIGHT_SPEED : destination.stairRoute ? STAIR_SPEED : TRAVEL_SPEED};
      if (flying) {
        // A presentation hint for other clients, never an authority for a move.
        try { animation.fvtt3dAirborne = destination.elevation > flightFloor(context,doc,destination)+1e-6; }
        catch { animation.fvtt3dAirborne = true; }
      }
      const moved = await doc.move(destination.surfacePath?.map(waypoint) ?? waypoint(destination), {method:'api',autoRotate:false,showRuler:false,
        ...(request.signal || request.display || privateClamp || destination.nativeFlight ? {fvtt3dStep:serial} : {}),
        ...(request.display ? {fvtt3dContinuous:true,animation:{...animation,fvtt3dContinuous:true}}
          : request.signal || flying ? {animation} : {}),
        ...releaseAerial?.options, constrainOptions:{ignoreWalls:false,ignoreCost:false},
        ...(destination.action && !flying ? {fvtt3dSurface:true} : {})});
      if (moved || !clipped) return moved;
      const current = doc._source ?? doc, fresh = resolve(request);
      if (request.signal?.aborted || !fresh.caps.canMove || fresh.doc !== doc
        || current.x !== x || current.y !== y || current.elevation !== elevation
        || current.width !== width || current.height !== height || current.shape !== shape) return false;
      request.onBudgetStop?.();
      if (!clipped.length || request.budgetRetry) return true;
      // The first operation was vetoed locally before persistence. Submit its
      // affordable prefix once, with fresh ownership, origin and native guards.
      cleanup();
      const prefix = clipped.map((p,i)=>({...waypoint(p),checkpoint:i===clipped.length-1}));
      return submit(fresh.context,doc,{...destination,...prefix.at(-1),surfacePath:prefix},{...request,budgetRetry:true});
    } finally { cleanup(); }
  }
  const travel = createContinuousMover({externalClock,submit,
    resolve(request) {
      const live = resolve(request);
      if (request.keyboard) requireSingleControl(live.context, live.doc);
      return live;
    },
    destinationFor:(context,doc,point,options,request)=>moveDestination(context,doc,point,{...options,keyboard:request.keyboard,stairHeading:request.stairHeading,[localLevelStep]:request[localLevelStep]})});
  const actions = {
    tick: travel.tick,
    hasActiveTrips: travel.hasActiveTrips,
    stopMovement: travel.stop,
    isMoving: travel.isMoving,
    movementBudget(request) {
      const {context,doc,caps} = resolve(request);
      if (!usesTurnMovement(context,doc) || (!caps.canControl && !caps.canMove && !caps.canOpenSheet)) return null;
      return readTokenMovementBudget(context,doc,{movementMode:request.movementMode,action:request.action,pendingCost:travel.pendingCost(doc)});
    },
    movementDiagnostics: travel.diagnostics,
    usesTravelDisplay: travel.usesDisplay,
    settleMovement: doc => travel.settle(doc),
    cancelTravel: () => travel.cancelAll(),
    deleteToken(request) {
      const { context, doc, caps } = resolve(request, false);
      const layer = context.canvas.tokens, token = layer.get(doc.id);
      if (!caps.canControl || !token.controlled || token.document !== doc || layer.active !== true
        || layer.controlled?.length !== 1 || layer.controlled[0] !== token
        || context.targetSelector?.isActive || context.targetPolicy?.busy || travel.isMoving(doc))
        throw new Error("请在移动或操作结束后，单选要删除的棋子");
      if (doc.locked || !permitted(() => doc.canUserModify(context.game.user, "delete")))
        throw new Error("棋子已锁定或你没有删除权限");
      // Use only the Token layer. Core handles pause, drag, combat confirmation
      // and the embedded document transaction. The return value means handled.
      if (!layer._onDeleteKey?.(request.event)) throw new Error("FVTT 未处理删除操作");
      return { ok: true, message: "" };
    },
    async selectToken(request) {
      const { context, doc, caps } = resolve(request);
      if (!caps.canControl) throw new Error("无法控制此棋子：请检查所有权、可见性与原棋盘状态");
      if (context.targetSelector?.isActive) throw new Error("请先完成或取消施法目标选择，再切换行动者");
      const layer = context.canvas.tokens;
      // Let the native Token emit controlToken; never fabricate a hook or set
      // controlled state directly. The existing HUDs subscribe to this event.
      if (layer.active === false) layer.activate();
      const token = layer.get(doc.id);
      const alreadySelected = token?.controlled && layer.controlled?.length === 1 && layer.controlled[0] === token;
      if (!alreadySelected && token.control({ releaseOthers: true }) !== true) throw new Error("FVTT 未允许控制此棋子");
      return { ok: true, message: `已选中 ${doc.name ?? "角色"}；请使用原有动作菜单或打开角色卡` };
    },
    async releaseToken(request) {
      const { context, doc, caps } = resolve(request);
      const token = context.canvas.tokens.get(doc.id);
      if (!caps.canControl || typeof token?.release !== "function") throw new Error("当前无法取消控制此棋子");
      if (context.targetSelector?.isActive) throw new Error("请先完成或取消施法目标选择");
      if (token.controlled && token.release() !== true) throw new Error("FVTT 未允许取消控制此棋子");
      return { ok: true };
    },
    previewMove(request) {
      const { context, doc, caps } = resolve(request, false);
      if (!caps.canMove) throw new Error(caps.moveReason);
      request.signal?.throwIfAborted();
      const publicRoute = ctx => ctx.canvas.scene.tokenVision === false || (ctx.game.user.isGM && !ctx.gmVisionPreview);
      const routeRevision = context.geometryCache?.routeRevision;
      const origin = () => {
        const current = doc._source ?? doc;
        return { x: current.x, y: current.y, elevation: current.elevation ?? doc.elevation,
          width: doc.width, height: doc.height, shape: doc.shape };
      };
      const start = publicRoute(context) ? origin() : null;
      const sameOrigin = (a,b) => Object.keys(a).every(k => a[k] === b[k]);
      const action = doc.movementAction ?? 'walk';
      const check = () => {
        request.signal.throwIfAborted();
        const fresh = resolve(request, false);
        if (fresh.doc !== doc || !fresh.caps.canMove || !publicRoute(fresh.context)
          || fresh.context.geometryCache?.routeRevision !== routeRevision || context.geometryCache?.invalid
          || (doc.movementAction ?? 'walk') !== action || !sameOrigin(start, origin()))
          throw new DOMException('移动预览已过期', 'AbortError');
      };
      const runSearch = request.signal && publicRoute(context)
        ? iterator => runPreviewSearch(iterator, { signal: request.signal, check }) : undefined;
      const destination = moveDestination(context, doc, request.point, { preview: true, movementMode: request.movementMode, runSearch });
      const measure = (ctx, end) => previewNativeMove(ctx, doc, request.point, () => end, {
        movementMode: request.movementMode, forceOverLimit: request.forceOverLimit,
        canStand: end.surfacePath && !end.aerialRoute ? surfaceStandingCheck(ctx,doc) : null,
        pendingCost: publicRoute(ctx) ? travel.pendingCost(doc) : 0
      });
      if (destination?.then) return destination.then(end => { check(); return measure(getContext(), end); });
      if (runSearch && !destination.surfacePath && ['walk','crawl','climb'].includes(action)
        && typeof context.canvas.tokens.get(doc.id)?.checkCollision === 'function') {
        return flatRoute(context, doc, start, destination, runSearch, true).then(points => {
          check();
          const last = points.at(-1);
          if (!last) return { ...measure(getContext(), destination), blocked: true };
          return measure(getContext(), { ...destination, ...last, surfacePath: points, surfaceWallsChecked: true,
            truncated: destination.truncated || Math.abs(last.x - destination.x) > 1e-6 || Math.abs(last.y - destination.y) > 1e-6 });
        });
      }
      return measure(context, destination);
    },
    async move(request) {
      const { context, doc, caps } = resolve(request);
      if (!caps.canMove) throw new Error(caps.moveReason);
      if (request.keyboard === true) {
        requireActingMover(context,doc,request);
      }
      const key = `${request.sceneKey}/${doc.id}`;
      if (pending.has(key)) throw new Error("这枚棋子的上一次移动仍在处理中");
      if (typeof request.display?.show === 'function') return travel.move(request);
      pending.add(key);
      try {
        await travel.settle(doc);
        const fresh = resolve(request);
        if (fresh.doc !== doc || !fresh.caps.canMove) throw new Error('当前不能移动此棋子');
        let destination = moveDestination(fresh.context, doc, request.point, {keyboard:request.keyboard,movementMode:request.movementMode,[localLevelStep]:request[localLevelStep]});
        const source = {x:doc._source?.x ?? doc.x,y:doc._source?.y ?? doc.y,elevation:doc._source?.elevation ?? doc.elevation};
        const budget = evaluatePathBudget(fresh.context,doc,source,destination.surfacePath ?? [destination],{
          movementMode:request.movementMode,limitMode:fresh.context.combatMovementLimit,forceOverLimit:request.forceOverLimit,
          canStand:destination.surfacePath && !destination.aerialRoute && !destination.nativeFlight ? surfaceStandingCheck(fresh.context,doc) : null
        });
        if (request.display?.route) {
          request.display.route(budget);
          const live = resolve(request);
          if (live.doc !== doc || !live.caps.canMove) throw new Error('当前不能移动此棋子');
        }
        if (budget?.clamped) {
          if (!budget.path.length) return {ok:true,stopped:true,message:budget.warning,routeInfo:budget};
          const last = {...budget.path.at(-1),...budget.nativeEnd};
          destination = {...destination,...last,...(destination.surfacePath ? {surfacePath:[...budget.path.slice(0,-1),last]} : {})};
        }
        let nativeWarning;
        const moved = await submit(fresh.context,doc,destination,{...request,display:undefined,onBudgetStop:()=>{nativeWarning='已按本回合剩余移动力截停';}});
        return {ok:moved===true,message:moved?(nativeWarning || budget?.warning || (destination.truncated ? '通路受阻，已停在最近合法落点' : 'FVTT 已处理移动')):'FVTT 未允许此次移动',...(budget ? {routeInfo:budget} : {})};
      } finally { pending.delete(key); }
    },
    async stepMove(request) {
      const { context, doc, caps } = resolve(request);
      if (!caps.canMove) throw new Error(caps.moveReason);
      const direction = request.direction;
      if (!Array.isArray(direction) || (direction.length !== 2 && !(direction.length===3 && flightMode(request.movementMode)))
        || !direction.every(value => Number.isInteger(value) && Math.abs(value) <= 1)
        || direction.every(value => value === 0)) throw new Error("键盘移动方向无效");
      const source = request.display?.current?.() ?? doc._source ?? doc, { sceneX, sceneY } = context.canvas.dimensions ?? {};
      const size = context.canvas.scene.grid?.size;
      if (![source.x, source.y, sceneX, sceneY, size].every(Number.isFinite) || size <= 0)
        throw new Error("棋子或场景位置尚未就绪");
      const point = stridePoint(context,doc,source,direction);
      return actions.move({...request,point,keyboard:true});
    },
    async toggleFlight(request) {
      const {context,doc,caps}=resolve(request,true);
      if(!caps.canMove)throw Error(caps.moveReason);
      requireActingMover(context,doc,request);
      const mode = preferredFlight(caps.allowedAerialModes);
      if (!mode) throw Error('人物当前没有飞行速度，请先在角色卡上确认飞行能力或生效的飞行术');
      if (request.movementMode && request.movementMode!==mode) throw Error('飞行能力已变化，请重新确认起降');
      const source = doc._source ?? doc;
      const point = flightTogglePoint(context,doc,source,request.landing===true);
      return actions.move({...request,point,keyboard:true,movementMode:mode});
    },
    async changeLevel(request) {
      const {context,doc,caps}=resolve(request);
      if(!caps.canMove)throw new Error(caps.moveReason);
      requireActingMover(context,doc,request);
      const nav=readSurfaceNavigation(context.canvas.scene,context.canvas.dimensions,context.geometryCache);
      if(nav?.version!==2||!usesSurfaceMovement(doc,nav))throw new Error('上下楼需要站在已标注表面上；自由高程保持原生操作');
      const source=doc._source??doc;
      const point=surfaceLevelStep(nav,nativeSurfacePosition(nav,{...source,width:doc.width,height:doc.height}),request.direction,
        {action:doc.movementAction??'walk'});
      return actions.move({sceneKey:request.sceneKey,tokenId:request.tokenId,keyboard:true,display:request.display,forceOverLimit:request.forceOverLimit,[localLevelStep]:true,
        point:[point.x+doc.width/2,point.y+doc.height/2,point.elevation]});
    },
    async openSheet(request) {
      const { doc, caps } = resolve(request);
      if (!caps.canOpenSheet) throw new Error("你没有查看这枚棋子角色卡的权限");
      if (typeof doc.actor?.sheet?.render !== "function") throw new Error("角色卡暂不可用");
      await doc.actor.sheet.render(true);
      return { ok: true, message: "已打开 FVTT 原角色卡；攻击与施法继续使用角色卡中的操作" };
    },
    async toggleTarget(request) {
      const { context, doc, caps } = resolve(request);
      if (!caps.canTarget) throw new Error("这枚棋子暂不能设为目标");
      if (request.keyboard && doc.isSecret) throw new Error("此棋子不允许使用目标快捷键");
      if(context.targetSelector?.isActive){
        const object=context.canvas.tokens.get(doc.id),selector=context.targetSelector;
        const validation=selector.validateTarget(object);
        if(!validation.valid)throw new Error(validation.reason??"BG3 不允许选取此目标");
        selector.toggleTarget(object);
        return {ok:true,message:"BG3 已处理目标选择；选好后确认施法目标"};
      }
      context.canvas.tokens.get(doc.id).setTarget(!caps.targeted, { releaseOthers: request.releaseOthers === true });
      return { ok: true, message: caps.targeted ? "已取消该目标" : request.releaseOthers ? "已设为 FVTT 目标" : "已设为 FVTT 目标，保留其他已选目标" };
    },
    async clearTargets(request) {
      const context=getContext();
      if(request.sceneKey!==sceneKey(context)||!context.game.socket?.connected||!context.canvas.ready)throw new Error("场景或连接已变化");
      if(context.targetSelector?.isActive || context.targetPolicy?.busy)throw new Error("当前施法仍在处理，请先完成或取消施法后再清空目标");
      for(const token of [...(context.game.user.targets??[])])token.setTarget(false,{user:context.game.user,releaseOthers:false});
      return {ok:true,message:"已清空当前用户的目标标记，已结算的伤害和聊天卡不变"};
    },
    async finishTargetSelection(request){
      const context=getContext();
      if(request.sceneKey!==sceneKey(context)||!context.game.socket?.connected||!context.canvas.ready)throw new Error("场景或连接已变化");
      const selector=context.targetSelector;
      if(!selector?.isActive)return {ok:true,message:"目标选择已结束"};
      if(request.cancel)selector.cancel();else selector.confirmSelection();
      return {ok:!selector.isActive,message:selector.isActive?"目标数量尚未满足此法术的要求":"已交回原有施法流程"};
    },
    async useActivity(request) {
      const { context, doc, caps } = resolve(request);
      if (!caps.canUseActivities) throw new Error("无法使用动作：请检查角色所有权、连接、暂停状态及规则系统");
      // Resolve through this Token's Actor, including synthetic Actors. Never
      // substitute a world Actor, a name lookup or an arbitrary supplied UUID.
      const item = doc.actor.items?.get?.(request.itemId);
      const activity = item?.system?.activities?.get?.(request.activityId);
      if (!activity || activity.canUse !== true || activity.visible === false || item.isOwner === false || typeof activity.use !== "function")
        throw new Error("此动作已移除或当前不可用，请重新选择");
      const object = context.canvas.tokens.get(doc.id);
      if (typeof object?.control !== "function") throw new Error("原棋盘尚未准备好，暂不能指定行动角色");
      const key = `activity/${doc.actor.uuid ?? doc.actor.id ?? `${request.sceneKey}/${doc.id}`}`;
      if (pending.has(key)) throw new Error("该角色的上一次动作仍在处理中");
      pending.add(key);
      let releaseUse;
      try {
        await travel.settle(doc);
        const fresh = resolve(request);
        if (fresh.doc !== doc || !fresh.caps.canUseActivities || doc.actor?.items?.get?.(request.itemId)?.system?.activities?.get?.(request.activityId) !== activity
          || activity.canUse !== true || activity.visible === false || item.isOwner === false)
          throw new Error('移动确认后角色或动作状态已改变，请重新选择');
        // Explicit action selects the native source Token. Target selection is
        // independent and remains in game.user.targets, just like the sheet.
        if (object.control({ releaseOthers: true }) === false) throw new Error("FVTT 未允许控制此棋子");
        releaseUse = beforeUseActivity(activity);
        const result = await runUseActivity(activity, doc, {}, {}, { data: { speaker: {
          scene: context.canvas.scene.id, actor: doc.actor.id, token: doc.id, alias: doc.name
        } } });
        return { ok: Boolean(result), message: result
          ? "已交给 FVTT 处理，请继续原生掷骰窗口或聊天卡中的操作"
          : "动作已取消或被 FVTT 阻止，未在三维视图中额外结算" };
      } finally { try { if (typeof releaseUse === "function") releaseUse(); } finally { pending.delete(key); } }
    }
  };
  return actions;
}
