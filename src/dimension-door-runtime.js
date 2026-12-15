import { supportedMajor } from './runtime-version.js';
import { isDimensionDoor, dimensionDoorUnsupported, createDimensionDoorTicket, validateDimensionDoorDestination, commitDimensionDoor } from './dimension-door.js';
import { localNativeUseEvent } from './native-point-targeting.js';
import { createDimensionDoorNotice, reviewDimensionDoor } from './dimension-door-picker.js';
const ID = 'fvtt-browser-3d', REQUEST = 'dimensionDoorRequest', CLAIM = 'dimensionDoorClaim', CANCEL = 'dimensionDoorCancelled';
const values = x => Array.from(x?.values?.() ?? x ?? []);
const authorId = m => m?.author?.id ?? m?.user?.id ?? m?.user;
const origin = t => Object.fromEntries(['x', 'y', 'elevation', 'width', 'height'].map(k => [k, t[k]]));
const unchanged = (t, p) => t && p && Object.keys(origin(t)).every(k => t[k] === p[k]);
const version = t => t?._stats?.modifiedTime ?? null;
const combat = g => g.combat ? `${g.combat.id}/${g.combat.round}/${g.combat.turn}/${g.combat.started}` : '';
export const electedDimensionDoorGM = game => values(game.users).filter(u => u.active && u.isGM).sort((a,b) => a.id.localeCompare(b.id))[0]?.id;
const fail = s => { throw new Error(s); };

/** Authenticate native documents, never flags claiming that a player is a GM.
 * A chat card cannot cryptographically prove consumption: the GM review always
 * explicitly verifies the linked original usage/consumption before approval. */
export function resolveDimensionDoorRequest(context, requestMessage) {
  const { game, canvas } = context, data = requestMessage?.flags?.[ID]?.[REQUEST];
  if (!game.user?.isGM || electedDimensionDoorGM(game) !== game.user.id) fail('仅当前主 GM 可处理任意门请求。');
  if (requestMessage?.flags?.[ID]?.[CANCEL]) fail('本次任意门请求已取消。');
  if (!data || data.v !== 1 || data.scene !== canvas.scene?.id || data.combat !== combat(game)) fail('任意门请求场景或回合已失效。');
  const sender = game.users?.get?.(authorId(requestMessage));
  const native = game.messages?.get?.(data.message), token = canvas.scene.tokens?.get?.(data.token);
  if (!sender || sender.active !== true || !native || native.isContentVisible !== true || authorId(native) !== sender.id || native.flags?.dnd5e?.messageType !== 'usage') fail('无法核对原生施法消息作者或类型。');
  if (native.flags?.[ID]?.[CANCEL]) fail('本次任意门施法落点已取消。');
  if (native.speaker?.scene !== data.scene || native.speaker?.token !== token?.id || native.speaker?.actor !== token?.actor?.id) fail('原生消息施法者不一致。');
  if (token.actor?.testUserPermission?.(sender, 'OWNER') !== true || token.canUserModify?.(sender, 'update') !== true) fail('请求者没有施法者权限。');
  const activity = token.actor.items?.get?.(data.item)?.system?.activities?.get?.(data.activity);
  if (!activity || native.flags?.dnd5e?.activity?.uuid !== activity.uuid || dimensionDoorUnsupported(activity)) fail('原生任意门活动已改变或未获支持。');
  if (!unchanged(token, data.origin) || version(token) !== data.tokenVersion) fail('施法者在请求后已改变。');
  if ((activity.item.system.source?.rules ?? null) !== data.rulesVersion) fail('原生规则来源在施法后已改变。');
  const companion = data.companion ? canvas.scene.tokens.get(data.companion) : null;
  if (data.companion && (!companion || companion === token || data.willing !== true
    || !unchanged(companion, data.companionOrigin) || version(companion) !== data.companionVersion)) fail('同行者权限、位置或自愿确认已失效。');
  if (native.flags?.[ID]?.[CLAIM]) fail('本次原生施法已被处理或认领，不能再次传送。');
  for (const p of [data.point, ...(companion ? [data.companionPoint] : [])])
    if (!p || ![p.x,p.y,p.elevation].every(Number.isFinite)) fail('落点意向无效。');
  return { data, native, token, companion, activity, sender };
}

export function installDimensionDoor({ hooks, getContext, getView, document = globalThis.document,
  notice = createDimensionDoorNotice, review = reviewDimensionDoor, createMessage = data => globalThis.ChatMessage.create(data),
  onLandingPending = () => null, onNotice = () => {}, onError = () => {}, config = globalThis.CONFIG } = {}) {
  const registrations = [], explicit = new Map(), prepared = new WeakMap(), bound = new WeakSet(), waiting = new Map(), seen = new Set(), reviews = new Map(), liveRequests = new Map();
  let active = null, disposed = false, generation = 0, pendingActor = null, pendingUsage = null, queue = Promise.resolve();
  const listen = (name, callback) => registrations.push([name, hooks.on(name, (...args) => { try { return callback(...args); } catch (e) { onError(e); } })]);
  function cancelEntry(entry) {
    if(!entry || entry.cancelled || entry.committing) return;
    const request=entry.request && getContext().game.messages?.get?.(entry.request);
    if(request?.flags?.[ID]?.dimensionDoorResult) return;
    entry.cancelled=true;
    const user=getContext().game.user?.id, marker={user,reason:'invalidated'};
    // Persist cancellation on the original author-owned usage as well as the
    // request. This also covers cancellation while request creation is awaiting.
    for(const message of [entry.message,request]) if(message && authorId(message)===user && typeof message.setFlag==='function')
      Promise.resolve(message.setFlag(ID,CANCEL,marker)).catch(error=>{onError(error);onNotice('任意门取消标记未确认，请通知 GM 不要处理旧请求。');});
    entry.finish?.(false);entry.finish=null;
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
    if (!supported(activity)) return;
    if (!explicit.delete(activity.uuid) && !localNativeUseEvent({ root: { ownerDocument: document } }, usage.event)) return;
    clear(); generation++;
    const c = getContext(), actor = activity.actor ?? activity.item.actor;
    pendingActor=actor?.uuid;pendingUsage=usage;
    const origins = new Map(values(c.canvas.scene.tokens).filter(t => t.actor?.uuid === actor?.uuid).map(t => [t.id, { token: t, origin: origin(t), version: version(t) }]));
    const companionOrigins = new Map(values(c.canvas.scene.tokens).filter(t => c.game.user.isGM || (t.hidden !== true && t.object?.isVisible === true && t.object?.visible === true)).map(t => [t.id,{ origin:origin(t), version:version(t) }]));
    prepared.set(usage, { origins, companionOrigins, scene: c.canvas.scene, user: c.game.user.id, combat: combat(c.game), generation });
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
    if (c.canvas.scene !== start.scene || c.game.user.id !== start.user || combat(c.game) !== start.combat) return;
    const t = start.origins.get(m.speaker?.token);
    if (!t || m.speaker.scene !== start.scene.id || m.speaker.actor !== t.token.actor.id || !unchanged(t.token,t.origin)) return;
    // postUse receives an ephemeral prepared item clone. Always use live owned
    // activity for ticket validation, while verifying the native card UUID.
    const live = t.token.actor.items?.get?.(activity.item.id)?.system?.activities?.get?.(activity.id);
    if (!supported(live) || m.flags?.dnd5e?.activity?.uuid !== live.uuid || m.flags?.dnd5e?.messageType !== 'usage') { onNotice('任意门已施放，但无法核对原生施法消息；请由 GM 处理，不要重复施法。'); return; }
    const entry = { ...t, activity: live, message: m, start, finish: onLandingPending(live, usage, m), workflow: usage.workflow };
    if (usage.workflow) { bound.add(usage.workflow); waiting.set(usage.workflow, entry); }
    else show(entry);
  }
  function show(entry) {
    if (disposed || entry.start.generation !== generation) { entry.finish?.(false); return; }
    if (!unchanged(entry.token,entry.origin)) { entry.finish?.(false); onNotice('施法期间棋子位置已改变，请由 GM 核对。'); return; }
    // Synthetic Actor consumption may update Token._stats without moving it.
    // Bind the document version only after native use/Midi cleanup completes.
    entry.version = version(entry.token);
    clear(); active = entry;
    const ticket = options => {
      if (!unchanged(entry.token,entry.origin) || version(entry.token) !== entry.version) fail('施法后棋子已改变。');
      if (options.companion) { const initial = entry.start.companionOrigins.get(options.companion.id);
        if (!initial || !unchanged(options.companion,initial.origin) || version(options.companion) !== initial.version) fail('同行者在施法后已改变；请由 GM 核对。'); }
      return createDimensionDoorTicket(getContext(), entry.activity, { token: entry.token, ...(getContext().game.user.isGM ? options : {}) });
    };
    try {
      entry.presentation = notice({ document, getContext, getView, token: entry.token, onError,
        onCancel: () => { if (active === entry) clear(); },
        onPreview: (point, options) => {
          try {
            // First point is a range-only preview; companion constraints are
            // checked once its independent destination has been chosen.
            const opts = !getContext().game.user.isGM || (options.companion && !options.companionPoint) ? {} : options;
            const result = validateDimensionDoorDestination(getContext(), ticket(opts), point, opts, config);
            if (options.selectingCompanion && options.companionPoint) { const p=options.companionPoint, size=getContext().canvas.scene.grid.size;
              return {ok:true,destination:{x:p.x-options.companion.width*size/2,y:p.y-options.companion.height*size/2,elevation:p.elevation},message:'同行者落点意向；距离、体型与空间由 GM 核对。'}; }
            return { ok: true, destination: result.destination, message: '范围有效；落点空间与规则仍需 GM 裁定。' };
          } catch(e) { return { ok:false, message:e.message }; }
        },
        onPick: async (point, options) => {
          if (active !== entry) return { ok:false, message:'本次施法已失效。' };
          if(entry.submitted) return {ok:false,message:'本次请求已提交或结果未确认，请由 GM 核对；不会重复发送。'};
          try {
            const c = getContext(), t = ticket(options);
            validateDimensionDoorDestination(c,t,point,c.game.user.isGM ? options : {},config);
            const gm = electedDimensionDoorGM(c.game); if (!gm) fail('没有在线 GM；请保留本次施法，等待 GM 上线再提交。');
            const data = { v:1, message:entry.message.id, scene:c.canvas.scene.id, combat:entry.start.combat, token:entry.token.id,
              item:entry.activity.item.id, activity:entry.activity.id, origin:entry.origin, tokenVersion:entry.version,
              point:{...point,elevation:point.elevation ?? entry.token.elevation}, companion:options.companion?.id ?? null,
              companionOrigin:options.companion ? origin(options.companion) : null, companionVersion:version(options.companion),
              companionPoint:options.companionPoint, willing:options.willing === true, rulesVersion:t.rulesVersion };
            entry.submitted = true;
            const request = await createMessage({ user:c.game.user.id, speaker:entry.message.speaker, whisper:[gm],
              content:'任意门落点待 GM 核对。原生施法已完成；请勿重复施法。', flags:{[ID]:{[REQUEST]:data}} });
            if (!request?.id) fail('GM 请求未确认创建；请由 GM 核对聊天记录，勿重复提交。');
            entry.request = request.id; entry.presentation?.dispose();
            if(entry.cancelled || active!==entry) { await request.setFlag(ID,CANCEL,{user:c.game.user.id,reason:'invalidated'});return {ok:true}; }
            onNotice('任意门意向已发送给 GM；等待核对落点与规则，不需要再次施法。');
            receive(request); return {ok:true};
          } catch(e) { return {ok:false,message:e.message}; }
        }
      });
    } catch(e) { clear(); onNotice(e.message); }
  }
  function receive(message) {
    if(message.flags?.[ID]?.[REQUEST]) { liveRequests.set(message.id,message); if(liveRequests.size>256)liveRequests.delete(liveRequests.keys().next().value); }
    if (disposed || reviews.size >= 256 || reviews.has(message.id) || !message.flags?.[ID]?.[REQUEST] || message.flags?.[ID]?.dimensionDoorResult) return;
    let resolved; try { resolved = resolveDimensionDoorRequest(getContext(),message); } catch { return; }
    const {data,token,activity} = resolved;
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
            || c.game.messages.get(fresh.native.id)?.flags?.[ID]?.[CANCEL] || c.game.messages.get(message.id)?.flags?.[ID]?.[CANCEL]) fail('GM 认领未确认；不会移动或自动重试。');
          if (active?.request === message.id) active.committing = true;
          let result;
          try { result = await commitDimensionDoor(c,t,data.point,{...decision,companionPoint:data.companionPoint,getContext,doorNonce:claim.nonce},config); }
          catch(error) { result={ok:false,uncertain:true,message:`${error.message} 本次认领已结束，请由 GM 核对；不会自动重试。`}; }
          await message.setFlag(ID,'dimensionDoorResult',{ gm:c.game.user.id, ok:result.ok, message:result.message });
          onNotice(result.message); reviews.delete(message.id);
          if (active?.request === message.id) { active.finish?.(result.ok); active.finish=null; clear(); }
          return {...result,terminal:true};
        }); queue = work.catch(() => {}); return work;
      }
    }); reviews.set(message.id,presentation);
  }
  listen('dnd5e.preUseActivity',capture); listen('dnd5e.postUseActivity',offer);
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
    if(message.flags?.[ID]?.[CANCEL]) { reviews.get(message.id)?.dispose();reviews.delete(message.id);liveRequests.delete(message.id);
      for(const [id,request]of liveRequests)if(request.flags?.[ID]?.[REQUEST]?.message===message.id){reviews.get(id)?.dispose();reviews.delete(id);liveRequests.delete(id);}
    }
    if(active?.request===message.id && result && c.game.users?.get?.(userId)?.isGM && result.gm===userId) {
      active.finish?.(result.ok===true); active.finish=null; clear(); onNotice(result.message);
    }
  });
  const invalidate = () => { generation++; clear(); for(const e of waiting.values())cancelEntry(e); waiting.clear(); liveRequests.clear(); for(const r of reviews.values())r.dispose(); reviews.clear(); };
  for(const name of ['canvasTearDown','deleteCombat','pauseGame'])listen(name,invalidate);
  listen('updateCombat',invalidate);
  listen('updateToken',token=>{ for(const [w,e]of waiting)if(e.token===token && !unchanged(token,e.origin)){cancelEntry(e);waiting.delete(w);} if(active?.token===token && !active.committing && !getContext().game.messages?.get?.(active.message.id)?.flags?.[ID]?.[CLAIM] && (!unchanged(token,active.origin)||version(token)!==active.version))clear(); });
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
    beginExplicit(activity){if(!supported(activity))return;const grant={};explicit.set(activity.uuid,grant);return()=>{if(explicit.get(activity.uuid)===grant)explicit.delete(activity.uuid);};},
    dispose(){disposed=true;invalidate();explicit.clear();for(const [name,id]of registrations)hooks.off(name,id);socket?.off?.('disconnect',invalidate);}
  };
}
