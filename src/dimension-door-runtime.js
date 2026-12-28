import { supportedMajor } from './runtime-version.js';
import { checkTeleportSlot, nativeTeleportPaid } from './misty-step.js';
import { isDimensionDoor, dimensionDoorUnsupported, createDimensionDoorTicket, validateDimensionDoorDestination, companionLanding, commitDimensionDoor } from './dimension-door.js';
import { landingPosition, samePosition, landingTurn, landingView, localLandingView } from './native-point-targeting.js';
import { createDimensionDoorNotice, reviewDimensionDoor } from './dimension-door-picker.js';
const ID = 'fvtt-browser-3d', REQUEST = 'dimensionDoorRequest', CLAIM = 'dimensionDoorClaim', CANCEL = 'dimensionDoorCancelled';
const values = x => Array.from(x?.values?.() ?? x ?? []);
const authorId = m => m?.author?.id ?? m?.user?.id ?? m?.user;
const version = t => t?._stats?.modifiedTime ?? null;
export const electedDimensionDoorGM = game => values(game.users).filter(u => u.active && u.isGM).sort((a,b) => a.id.localeCompare(b.id))[0]?.id;
const fail = s => { throw new Error(s); };

/** Authenticate native documents, never flags claiming that a player is a GM.
 * A chat card cannot cryptographically prove consumption: the GM review always
 * explicitly verifies the linked original usage/consumption before approval. */
export function resolveDimensionDoorRequest(context, requestMessage) {
  const { game, canvas } = context, data = requestMessage?.flags?.[ID]?.[REQUEST];
  if (!game.user?.isGM || electedDimensionDoorGM(game) !== game.user.id) fail('仅当前主 GM 可处理任意门请求。');
  if (requestMessage?.flags?.[ID]?.[CANCEL]) fail('本次任意门请求已取消。');
  if (!data || data.v !== 1 || data.scene !== canvas.scene?.id || data.combat !== landingTurn(game)) fail('任意门请求场景或回合已失效。');
  const sender = game.users?.get?.(authorId(requestMessage));
  const native = game.messages?.get?.(data.message), token = canvas.scene.tokens?.get?.(data.token);
  if (!sender || sender.active !== true || !native || native.isContentVisible !== true || authorId(native) !== sender.id || native.flags?.dnd5e?.messageType !== 'usage') fail('无法核对原生施法消息作者或类型。');
  if (native.flags?.[ID]?.[CANCEL]) fail('本次任意门施法落点已取消。');
  if (native.speaker?.scene !== data.scene || native.speaker?.token !== token?.id || native.speaker?.actor !== token?.actor?.id) fail('原生消息施法者不一致。');
  if (token.actor?.testUserPermission?.(sender, 'OWNER') !== true || token.canUserModify?.(sender, 'update') !== true) fail('请求者没有施法者权限。');
  const activity = token.actor.items?.get?.(data.item)?.system?.activities?.get?.(data.activity);
  if (!activity || native.flags?.dnd5e?.activity?.uuid !== activity.uuid || dimensionDoorUnsupported(activity)) fail('原生任意门活动已改变或未获支持。');
  if (!nativeTeleportPaid(activity,native)) fail('本次任意门消耗已撤销或未确认，请由 GM 核对。');
  if (!samePosition(token, data.origin) || version(token) !== data.tokenVersion) fail('施法者在请求后已改变。');
  if ((activity.item.system.source?.rules ?? null) !== data.rulesVersion) fail('原生规则来源在施法后已改变。');
  const companion = data.companion ? canvas.scene.tokens.get(data.companion) : null;
  if (data.companion && (!companion || companion === token || data.willing !== true
    || !samePosition(companion, data.companionOrigin) || version(companion) !== data.companionVersion)) fail('同行者权限、位置或自愿确认已失效。');
  if (native.flags?.[ID]?.[CLAIM]) fail('本次原生施法已被处理或认领，不能再次传送。');
  for (const p of [data.point, ...(companion ? [data.companionPoint] : [])])
    if (!p || ![p.x,p.y,p.elevation].every(Number.isFinite)) fail('落点意向无效。');
  return { data, native, token, companion, activity, sender };
}

export function installDimensionDoor({ hooks, getContext, getView, document = globalThis.document,
  notice = createDimensionDoorNotice, review = reviewDimensionDoor, createMessage = data => globalThis.ChatMessage.create(data),
  onLandingPending = () => null, onNotice = () => {}, onError = () => {}, config = globalThis.CONFIG } = {}) {
  const registrations = [], prepared = new WeakMap(), bound = new WeakSet(), waiting = new Map(), seen = new Set(), reviews = new Map(), liveRequests = new Map();
  let active = null, disposed = false, generation = 0, pendingActor = null, pendingUsage = null, queue = Promise.resolve();
  let lastTurn = landingTurn(getContext().game);
  const listen = (name, callback) => registrations.push([name, hooks.on(name, (...args) => { try { return callback(...args); } catch (e) { onError(e); } })]);
  function cancelEntry(entry) {
    if(!entry || entry.cancelled) return;
    entry.finish?.(false);entry.finish=null;
    if(entry.committing)return;
    const request=entry.request && getContext().game.messages?.get?.(entry.request);
    if(request?.flags?.[ID]?.dimensionDoorResult) return;
    entry.cancelled=true;
    const user=getContext().game.user?.id, marker={user,reason:'invalidated'};
    // Persist cancellation on the original author-owned usage as well as the
    // request. This also covers cancellation while request creation is awaiting.
    for(const message of [entry.message,request]) if(message && authorId(message)===user && typeof message.setFlag==='function')
      Promise.resolve(message.setFlag(ID,CANCEL,marker)).catch(error=>{onError(error);onNotice('任意门取消标记未确认，请通知 GM 不要处理旧请求。');});
  }
  const clear = () => { const old=active;active=null;old?.presentation?.dispose();cancelEntry(old); }; 
  const supported = activity => {
    const c = getContext(); return isDimensionDoor(activity) && !dimensionDoorUnsupported(activity)
      && supportedMajor(c.game.system?.version, 5) && (!c.game.modules?.get?.('midi-qol')?.active || supportedMajor(c.game.modules.get('midi-qol').version, 13));
  };
  function capture(activity, usage) {
    if (disposed || !usage || prepared.has(usage)) return;
    const actorUuid=(activity?.actor ?? activity?.item?.actor)?.uuid;
    if(actorUuid && pendingActor===actorUuid && pendingUsage!==usage){generation++;pendingActor=null;pendingUsage=null;}
    // Any subsequent native activity by this caster revokes the older grant,
    // even if the new activity is not a teleport or its use later cancels.
    if(actorUuid && active?.token.actor?.uuid===actorUuid)clear();
    for(const [workflow,entry]of waiting)if(actorUuid && entry.token.actor?.uuid===actorUuid){cancelEntry(entry);waiting.delete(workflow);}
    if (!isDimensionDoor(activity)) return;
    const view = localLandingView(getView, usage);
    if (!view || !supported(activity)) return;
    clear(); generation++;
    const c = getContext(), actor = activity.actor ?? activity.item.actor;
    const source = usage.workflow?.token?.document;
    if ((source && (source.parent !== c.canvas.scene || source.actor !== actor))
      || (usage.workflow?.activity?.uuid && usage.workflow.activity.uuid !== activity.uuid)) return;
    lastTurn = landingTurn(c.game);
    pendingActor=actor?.uuid;pendingUsage=usage;
    const origins = new Map(values(c.canvas.scene.tokens).filter(t => t.actor?.uuid === actor?.uuid).map(t => [t.id, { token: t, origin: landingPosition(t), version: version(t) }]));
    const companionOrigins = new Map(values(c.canvas.scene.tokens).filter(t => c.game.user.isGM || (t.hidden !== true && t.isSecret !== true && t.object?.isVisible === true && t.object?.visible === true)).map(t => [t.id,{ origin:landingPosition(t), version:version(t) }]));
    prepared.set(usage, { view, origins, companionOrigins, scene: c.canvas.scene, user: c.game.user.id, combat: lastTurn, generation });
    // D&D5e usage gate audited on 5.2.5: native consumption and usage card still run;
    // the damage activity's subsequent failure-damage action does not.
    usage.subsequentActions = false;
    if (usage.workflow) bound.add(usage.workflow);
  }
  function offer(activity, usage, results) {
    const start = prepared.get(usage); prepared.delete(usage);
    if(pendingUsage===usage){pendingActor=null;pendingUsage=null;}
    const c = getContext(), m = results?.message;
    if (!start || disposed || start.generation !== generation || !m || seen.has(m.id) || authorId(m) !== c.game.user.id) return;
    seen.add(m.id); if(seen.size>256)seen.delete(seen.values().next().value);
    if (c.canvas.scene !== start.scene || c.game.user.id !== start.user || landingTurn(c.game) !== start.combat) return;
    const t = start.origins.get(m.speaker?.token);
    if (!t || (usage.workflow?.token?.document && usage.workflow.token.document !== t.token)
      || m.speaker.scene !== start.scene.id || m.speaker.actor !== t.token.actor.id || !samePosition(t.token,t.origin)) return;
    // postUse receives an ephemeral prepared item clone. Always use live owned
    // activity for ticket validation, while verifying the native card UUID.
    const live = t.token.actor.items?.get?.(activity.item.id)?.system?.activities?.get?.(activity.id);
    if (!supported(live) || m.flags?.dnd5e?.activity?.uuid !== live.uuid || m.flags?.dnd5e?.messageType !== 'usage') { onNotice('任意门已施放，但无法核对原生施法消息；请由 GM 处理，不要重复施法。'); return; }
    if(!nativeTeleportPaid(activity,m,usage,results)) {
      onLandingPending(live,usage,m)?.(false);
      onNotice('未能核对本次任意门的原生消耗。请 GM 核对原生记录，勿重复施法。');return;
    }
    const entry = { ...t, activity: live, message: m, start, finish: onLandingPending(live, usage, m), workflow: usage.workflow };
    if (usage.workflow) { bound.add(usage.workflow); waiting.set(usage.workflow, entry); }
    else show(entry);
  }
  function show(entry) {
    if (disposed || entry.start.generation !== generation || entry.start.view !== landingView(getView())) { entry.finish?.(false); return; }
    if (!samePosition(entry.token,entry.origin)) { entry.finish?.(false); onNotice('施法期间棋子位置已改变，请由 GM 核对。'); return; }
    // Synthetic Actor consumption may update Token._stats without moving it.
    // Bind the document version only after native use/Midi cleanup completes.
    entry.version = version(entry.token);
    clear(); active = entry;
    const ticket = options => {
      const game=getContext().game;
      if(game.messages.get(entry.message.id)!==entry.message || !nativeTeleportPaid(entry.activity,entry.message))
        fail('本次任意门施法记录已撤回或消耗未确认。');
      if (!samePosition(entry.token,entry.origin) || version(entry.token) !== entry.version) fail('施法后棋子已改变。');
      if (options.companion) {
        const other=options.companion, c=getContext();
        if (c.canvas.scene.tokens.get(other.id)!==other || (!c.game.user.isGM &&
          (other.hidden || other.isSecret || !other.object?.isVisible || !other.object.visible))) fail('同行者已不可见或已离场。');
        const initial = entry.start.companionOrigins.get(options.companion.id);
        if (!initial || !samePosition(options.companion,initial.origin) || version(options.companion) !== initial.version) fail('同行者在施法后已改变；请由 GM 核对。'); }
      return createDimensionDoorTicket(getContext(), entry.activity, { token: entry.token, ...(getContext().game.user.isGM ? options : {}) });
    };
    const inspect = (point, options) => {
      const c = getContext(), t = ticket(options);
      const result = validateDimensionDoorDestination(c, t, point, c.game.user.isGM ? options : {}, config);
      if (!c.game.user.isGM && options.companion) {
        result.companionDestination = companionLanding(c, entry.token, result.destination, options.companion, options.companionPoint, t.rulesVersion);
      }
      return result;
    };
    try {
      entry.presentation = notice({ document, getContext, getView, token: entry.token, onError,
        onCancel: () => { if (active === entry) clear(); },
        onPreview: (point, options) => {
          try {
            const result = inspect(point, options.companionPoint ? options : {});
            if (result.companionDestination) return { ok:true, destination:result.companionDestination,
              message:'同行者落点相邻，单击提交给 GM 核对。' };
            return { ok: true, destination: result.destination, message: '范围有效；落点空间与规则仍需 GM 裁定。' };
          } catch(e) { return { ok:false, message:e.message }; }
        },
        onPick: async (point, options) => {
          if (active !== entry || entry.start.view !== landingView(getView())) return { ok:false, message:'本次施法已失效。' };
          if(entry.submitted) return {ok:false,message:'本次请求已提交或结果未确认，请由 GM 核对；不会重复发送。'};
          try {
            const c = getContext(), {rulesVersion} = inspect(point, options);
            const gm = electedDimensionDoorGM(c.game); if (!gm) fail('没有在线 GM；请保留本次施法，等待 GM 上线再提交。');
            const data = { v:1, message:entry.message.id, scene:c.canvas.scene.id, combat:entry.start.combat, token:entry.token.id,
              item:entry.activity.item.id, activity:entry.activity.id, origin:entry.origin, tokenVersion:entry.version,
              point:{...point,elevation:point.elevation ?? entry.token.elevation}, companion:options.companion?.id ?? null,
              companionOrigin:options.companion ? landingPosition(options.companion) : null, companionVersion:version(options.companion),
              companionPoint:options.companionPoint, willing:options.willing === true, rulesVersion };
            entry.submitted = true;
            const request = await createMessage({ user:c.game.user.id, speaker:entry.message.speaker, whisper:[gm],
              content:'任意门落点待 GM 核对。原生施法已完成；请勿重复施法。', flags:{[ID]:{[REQUEST]:data}} });
            if (!request?.id) fail('GM 请求未确认创建；请由 GM 核对聊天记录，勿重复提交。');
            entry.request = request.id; entry.presentation?.dispose();
            if(entry.cancelled || active!==entry) { await request.setFlag(ID,CANCEL,{user:c.game.user.id,reason:'invalidated'});return {ok:true}; }
            onNotice('任意门意向已发送给 GM；等待核对落点与规则，不需要再次施法。');
            receive(request); return {ok:true};
          } catch(e) {
            if (!entry.submitted) return {ok:false,message:e.message};
            if (active===entry) clear();
            onNotice('任意门意向回执未确认，请 GM 核对聊天记录，勿重复提交或施法。');
            return {ok:true,message:'本次落点提交已结束。'};
          }
        }
      });
    } catch(e) { clear(); onNotice(e.message); }
  }
  function receive(message) {
    if(message.flags?.[ID]?.[REQUEST]) { liveRequests.set(message.id,message); if(liveRequests.size>256)liveRequests.delete(liveRequests.keys().next().value); }
    if (disposed || reviews.size >= 256 || reviews.has(message.id) || !message.flags?.[ID]?.[REQUEST] || message.flags?.[ID]?.dimensionDoorResult) return;
    let resolved; try { resolved = resolveDimensionDoorRequest(getContext(),message); } catch { return; }
    const {data,token} = resolved;
    lastTurn = data.combat;
    const presentation = review({ document, request:{ ...data, casterName:token.name ?? token.id, companionName:resolved.companion?.name ?? '',
      showNative:() => { const element=Array.from(document.querySelectorAll('[data-message-id]')).find(e => e.dataset.messageId === data.message); element?.scrollIntoView?.({block:'center'}); } }, onCancel: async () => {
      const c=getContext(), fresh=resolveDimensionDoorRequest(c,c.game.messages.get(message.id));
      await fresh.native.setFlag(ID,CLAIM,{request:message.id,gm:c.game.user.id,status:'rejected'});
      await message.setFlag(ID,'dimensionDoorResult',{gm:c.game.user.id,ok:false,message:'GM 已拒绝并结束本次任意门落点请求；不会退还资源或再次施法。'});
      reviews.delete(message.id);
      if(active?.request===message.id)clear();
    },
      onDecision: decision => {
        const work = queue.then(async () => {
          const c = getContext(), fresh = resolveDimensionDoorRequest(c, c.game.messages.get(message.id));
          const t = createDimensionDoorTicket(c,fresh.activity,{ token:fresh.token, companion:fresh.companion, willing:decision.willing, rulesVersion:decision.rulesVersion });
          validateDimensionDoorDestination(c,t,data.point,{...decision,companionPoint:data.companionPoint},config);
          const claim = { request:message.id, gm:c.game.user.id, nonce:globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`, status:'claimed' };
          // Only the elected active GM writes. A durable one-use cast claim is
          // written BEFORE motion and never cleared on error. Foundry offers no
          // CAS here: same-account duplicate GM browser sessions are unsupported.
          await fresh.native.setFlag(ID,CLAIM,claim);
          if (disposed || electedDimensionDoorGM(c.game) !== c.game.user.id
            || c.game.messages.get(fresh.native.id)?.flags?.[ID]?.[CLAIM]?.nonce !== claim.nonce
            || c.game.messages.get(fresh.native.id)!==fresh.native || c.game.messages.get(message.id)!==message
            || !nativeTeleportPaid(fresh.activity,fresh.native)
            || fresh.native.flags?.[ID]?.[CANCEL] || message.flags?.[ID]?.[CANCEL]) fail('GM 认领未确认；不会移动或自动重试。');
          if (active?.request === message.id) active.committing = true;
          let result;
          try { result = await commitDimensionDoor(c,t,data.point,{...decision,companionPoint:data.companionPoint,getContext,doorNonce:claim.nonce},config); }
          catch(error) { result={ok:false,uncertain:true,message:`${error.message} 本次认领已结束，请由 GM 核对；不会自动重试。`}; }
          try { await message.setFlag(ID,'dimensionDoorResult',{ gm:c.game.user.id, ok:result.ok, message:result.message }); }
          catch(error) {
            onError(error);
            result={ok:false,uncertain:true,message:'任意门已认领，移动结果未能写回。请 GM 核对实际落点，勿重复执行。'};
          }
          onNotice(result.message); reviews.delete(message.id);
          if (active?.request === message.id) { active.finish?.(result.ok); active.finish=null; clear(); }
          return {...result,terminal:true};
        }); queue = work.catch(() => {}); return work;
      }
    }); reviews.set(message.id,presentation);
  }
  listen('dnd5e.preUseActivity',capture); listen('dnd5e.postUseActivity',offer);
  listen('dnd5e.preActivityConsumption',(activity,usage)=>{
    if (disposed || prepared.get(usage)?.generation!==generation || pendingUsage!==usage || !isDimensionDoor(activity)
      || pendingActor!==(activity.actor??activity.item.actor)?.uuid) return;
    if (checkTeleportSlot(activity,usage,onNotice)===false) {
      prepared.delete(usage); pendingActor=pendingUsage=null;
      return false;
    }
  });
  // Installed Midi 13.0.51 state-hook veto routes to RollFinished, then Cleanup;
  // unlike autoRollDamage='none', this also guards average-damage/roll-toggle.
  listen('midi-qol.preWaitForDamageRoll', workflow => { if (bound.has(workflow)) {
      // A new workflow-local Set never mutates game.user.targets or an alias.
      // RollFinished must not expire unrelated selected actors' 1Reaction.
      workflow.targets = new Set(); return false;
    } });
  listen('midi-qol.postCleanup', workflow => { const e=waiting.get(workflow); waiting.delete(workflow); if(e) { if(workflow.aborted !== true && workflow.itemUseComplete === true) show(e); else e.finish?.(false); } });
  listen('midi-qol.preAbort', workflow => { waiting.get(workflow)?.finish?.(false); waiting.delete(workflow); if(active?.workflow===workflow)clear(); });
  listen('createChatMessage',receive);
  listen('updateChatMessage',(message, changes, options, userId) => {
    const c=getContext(), result=message.flags?.[ID]?.dimensionDoorResult;
    if(active?.message===message && !active.committing && !nativeTeleportPaid(active.activity,message))clear();
    for(const [w,e]of waiting)if(e.message===message && !nativeTeleportPaid(e.activity,message)){cancelEntry(e);waiting.delete(w);}
    if(message.flags?.[ID]?.[CANCEL]) { reviews.get(message.id)?.dispose();reviews.delete(message.id);liveRequests.delete(message.id);
      for(const [id,request]of liveRequests)if(request.flags?.[ID]?.[REQUEST]?.message===message.id){reviews.get(id)?.dispose();reviews.delete(id);liveRequests.delete(id);}
    }
    if(active?.request===message.id && result && c.game.users?.get?.(userId)?.isGM && result.gm===userId) {
      active.finish?.(result.ok===true); active.finish=null; clear(); onNotice(result.message);
    }
  });
  const invalidate = () => { generation++; pendingActor = pendingUsage = null; clear(); for(const e of waiting.values())cancelEntry(e); waiting.clear(); liveRequests.clear(); for(const r of reviews.values())r.dispose(); reviews.clear(); };
  for (const name of ['canvasTearDown','pauseGame']) listen(name,invalidate);
  for (const name of ['createCombat','updateCombat','deleteCombat']) listen(name, () => {
    const turn = landingTurn(getContext().game);
    if (turn !== lastTurn) { lastTurn = turn; invalidate(); }
  });
  listen('updateToken',token=>{ for(const [w,e]of waiting)if(e.token===token && !samePosition(token,e.origin)){cancelEntry(e);waiting.delete(w);} if(active?.token===token && !active.committing && !getContext().game.messages?.get?.(active.message.id)?.flags?.[ID]?.[CLAIM] && (!samePosition(token,active.origin)||version(token)!==active.version))clear(); });
  listen('deleteToken',token=>{if(active?.token===token)clear();for(const [w,e] of waiting)if(e.token===token){cancelEntry(e);waiting.delete(w);}});
  const actorChanged = actor => {
    const valid = e => e.token.actor===actor && e.token.actor.testUserPermission?.(getContext().game.user,'OWNER')===true && e.token.canUserModify?.(getContext().game.user,'update')===true && supported(e.token.actor.items?.get?.(e.activity.item.id)?.system?.activities?.get?.(e.activity.id));
    if(active?.token.actor===actor && !valid(active))clear();
    for(const [w,e]of waiting)if(e.token.actor===actor && !valid(e)){cancelEntry(e);waiting.delete(w);}
  };
  listen('updateActor',actorChanged);listen('updateItem',item=>actorChanged(item.actor??item.parent));listen('deleteItem',item=>actorChanged(item.actor??item.parent));
  listen('deleteActor',actor=>{if(active?.token.actor===actor)clear();for(const [w,e]of waiting)if(e.token.actor===actor){cancelEntry(e);waiting.delete(w);}});
  listen('deleteChatMessage',message=>{ if(active && (active.request===message.id || active.message.id===message.id))clear();reviews.get(message.id)?.dispose();reviews.delete(message.id);liveRequests.delete(message.id); });
  listen('updateUser',()=>{ if(active)actorChanged(active.token.actor); for(const r of reviews.values())r.dispose();reviews.clear(); for(const m of liveRequests.values())receive(m); });
  const socket=getContext().game?.socket;socket?.on?.('disconnect',invalidate);
  // Do not resurrect historical chat requests after reload. Only live native
  // createChatMessage events in this runtime are candidates for review.
  return { get active(){return !!active;}, handles:supported,
    reset() {
      // A submitted request belongs to GM review, even if the player closes 3D.
      generation++; pendingActor = pendingUsage = null;
      if (!active?.submitted) clear();
      for (const entry of waiting.values()) cancelEntry(entry);
      waiting.clear();
    },
    dispose(){disposed=true;invalidate();for(const [name,id]of registrations)hooks.off(name,id);socket?.off?.('disconnect',invalidate);}
  };
}
