import { publicSpellVisual } from './combat-events.js';
import { projectSnapshot } from './state.js';

const NS = 'fvtt-browser-3d', PATH = `flags.${NS}.castPhase`;
const authorId = m => typeof m?.author === 'string' ? m.author : m?.author?.id;
const marker = m => m?.flags?.[NS]?.castPhase;
const publicCard = m => m?.visible !== false && m?.isContentVisible === true && m?.blind !== true
  && Array.isArray(m?.whisper) && m.whisper.length === 0;
// getRandomValues remains available on HTTP Foundry origins where randomUUID
// is secure-context-only. This is an ephemeral presentation correlation ID.
function invocationNonce() {
  const crypto = globalThis.crypto;
  if (typeof crypto?.randomUUID === 'function') return crypto.randomUUID();
  if (typeof crypto?.getRandomValues !== 'function') return null;
  return [...crypto.getRandomValues(new Uint8Array(16))].map(byte => byte.toString(16).padStart(2, '0')).join('');
}
const validMarker = p => p && Object.keys(p).length === 5 && typeof p.id === 'string' && p.id.length <= 160
  && typeof p.scene === 'string' && typeof p.token === 'string'
  && ['holding', 'released', 'canceled'].includes(p.phase) && Number.isSafeInteger(p.revision) && p.revision >= 0;

// Native public usage cards are the transport. Nothing is replayed from history,
// no sockets or extra messages are created, and phase writes contain no rules data.
// Two-minute lease tolerates ordinary background-tab timer throttling. Expiry
// only cancels presentation; it never completes or aborts the native cast.
export function installCastPhaseSync({ hooks, getContext, getView, onTransition = () => {}, onError = () => {},
  snapshot = projectSnapshot, now = () => Date.now(), setIntervalFn = setInterval, clearIntervalFn = clearInterval,
  heartbeatMs = 10000, leaseMs = 120000, maxRecords = 128 } = {}) {
  const observed = new Map(), local = new Map(), pending = new Map(), registrations = [];
  let disposed = false, timer = null;
  function reconcileTimer() {
    const needed = [...observed.values()].some(r => !r.dead && r.phase === 'holding')
      || [...local.values()].some(l => l.message && l.phase === 'holding' && !observed.get(l.message.id)?.dead);
    if (needed && timer === null) {
      timer = setIntervalFn(() => safe(sync), Math.min(heartbeatMs, 1000));
      timer?.unref?.();
    } else if (!needed && timer !== null) { clearIntervalFn(timer); timer = null; }
  }
  const safe = fn => { try { return fn(); } catch (e) { try { onError(e); } catch {} } };
  const listen = (name, fn) => registrations.push([name, hooks.on(name, (...args) => { safe(() => fn(...args)); })]);
  function authority(message, p, readSnapshot = snapshot) {
    try {
    const ctx = getContext(), view = getView(), author = ctx.game?.users?.get?.(authorId(message));
    if (!view || view.closed || view.failed || view.windowControls?.collapsed || !ctx.canvas?.ready || message?.flags?.dnd5e?.messageType !== 'usage' || !publicCard(message) || !validMarker(p) || !author || author.active === false
      || p.scene !== ctx.canvas.scene?.id || message.speaker?.scene !== p.scene || message.speaker?.token !== p.token) return null;
    const projected = readSnapshot(ctx);
    if (!projected.tokens?.some(t => t.id === p.token)) return null;
    const token = ctx.canvas.scene.tokens?.get?.(p.token);
    if (!token?.actor || !(author.isGM === true || token.actor.testUserPermission?.(author, 'OWNER') === true)) return null;
    return { sceneKey: projected.key, sourceKey: `${projected.key}/${p.token}`, token };
    } catch { return null; }
  }
  function transition(r, phase) {
    r.phase = phase;
    if (!r.local) safe(() => getView()?.[phase === 'holding' ? 'beginCasting' : phase === 'released' ? 'finishCasting' : 'cancelCasting']?.(r));
    safe(() => onTransition({ id: r.id, phase, messageIds: [r.message.id] }));
  }
  function cancel(r) { if (r.phase !== 'canceled') transition(r, 'canceled'); r.dead = true; reconcileTimer(); }
  function receiveCreate(message, options, userId) {
    if (disposed || observed.has(message?.id) || !Number.isFinite(message?.timestamp)
      || Math.abs(now() - message.timestamp) > 30000) return;
    const p = marker(message);
    if (userId !== authorId(message) || !validMarker(p) || p.phase !== 'holding' || p.revision !== 0
      || message.flags?.dnd5e?.originatingMessage || [...observed.values()].some(r => r.id === p.id)) return;
    if (observed.size >= maxRecords) { const old = [...observed].find(([, r]) => r.phase !== 'holding'); if (old) observed.delete(old[0]); else return; }
    const source = authority(message, p); if (!source) return;
    // Never let a second live card take over an existing body's held pose.
    for (const old of observed.values()) if (!old.dead && old.phase === 'holding' && old.sourceKey === source.sourceKey) cancel(old);
    const own = [...local.values()].find(x => x.id === p.id);
    const r = { ...source, id: p.id, author: userId, scene: p.scene, tokenId: p.token, message,
      phase: 'holding', revision: 0, seen: now(), local: Boolean(own), dead: false };
    observed.set(message.id, r); transition(r, 'holding'); reconcileTimer();
    if (own) { bind(own.record, message); if (own.phase !== 'holding') { transition(r, own.phase); if (own.phase === 'canceled') r.dead = true; } }
  }
  function receiveUpdate(message, changes, options, userId) {
    const r = observed.get(message?.id); if (!r || r.dead) return;
    const p = marker(message);
    if (!authority(message, p) || authorId(message) !== r.author || p?.id !== r.id || p.scene !== r.scene || p.token !== r.tokenId) { cancel(r); return; }
    // Ignore unrelated/foreign writes: reading the persisted marker is not proof
    // that its author renewed it on this update.
    if (userId !== r.author || !(Object.hasOwn(changes ?? {}, PATH) || changes?.flags?.[NS]?.castPhase)) return;
    if (p.revision <= r.revision) return;
    if (r.phase !== 'holding' && !(r.phase === 'released' && p.phase === 'canceled')) return;
    r.revision = p.revision; r.seen = now(); r.message = message;
    if (p.phase !== r.phase) transition(r, p.phase);
    if (p.phase === 'canceled') r.dead = true;
    reconcileTimer();
  }
  function enqueue(l, phase) {
    if (!l.message || disposed) return;
    const revision = ++l.revision; l.queued = (l.queued ?? 0) + 1;
    l.queue = (l.queue ?? Promise.resolve()).then(async () => {
      if (disposed || local.get(l.record) !== l || (phase === 'holding' && l.phase !== 'holding') || authorId(l.message) !== getContext().game?.user?.id || !publicCard(l.message)) return;
      const payload = { id: l.id, scene: l.scene, token: l.token, phase, revision };
      if (!authority(l.message, payload)) return;
      await l.message.update({ [PATH]: payload });
    }).catch(e => safe(() => onError(e))).finally(() => { l.queued--; });
  }
  function start(record) {
    if (disposed) return;
    if (local.size >= maxRecords) { const old = [...local].find(([, r]) => r.phase !== 'holding'); if (old) { pending.delete(old[1].nonce); local.delete(old[0]); } else return; }
    const nonce = invocationNonce(); if (!nonce) return;
    const l = { record, id: record.id = `cast:${nonce}`, nonce, scene: record.token.parent.id, token: record.token.id,
      phase: 'holding', revision: 0, lastWrite: now() };
    local.set(record, l); pending.set(nonce, l);
  }
  function prepareMessage(record, messageConfig) {
    const l = local.get(record); if (!l || !messageConfig || typeof messageConfig !== 'object') return;
    messageConfig.data ??= {}; messageConfig.data.flags ??= {}; messageConfig.data.flags[NS] ??= {};
    messageConfig.data.flags[NS].castInvocation = l.nonce;
  }
  function bind(record, message) {
    const l = local.get(record), p = marker(message);
    if (!l || l.message || !validMarker(p) || p.id !== l.id || authorId(message) !== getContext().game?.user?.id) return;
    l.message = message; pending.delete(l.nonce);
    if (l.phase !== 'holding') enqueue(l, l.phase);
    reconcileTimer();
  }
  function end(record) {
    const l = local.get(record); if (!l) return;
    l.phase = record.phase === 'released' ? 'released' : 'canceled';
    const r = l.message && observed.get(l.message.id);
    if (r && r.local && !r.dead && r.phase !== l.phase) { transition(r, l.phase); if (l.phase === 'canceled') r.dead = true; }
    enqueue(l, l.phase); reconcileTimer();
  }
  listen('preCreateChatMessage', (message, data, options, userId) => {
    const nonce = message?.flags?.[NS]?.castInvocation ?? data?.flags?.[NS]?.castInvocation;
    if (!nonce) return;
    // Delete the ephemeral invocation marker even when roll mode is private.
    message.updateSource({ [`flags.${NS}.-=castInvocation`]: null });
    const l = pending.get(nonce);
    if (!l || l.message || l.stamped || l.phase === 'canceled' || userId !== getContext().game?.user?.id || authorId(message) !== userId
      || getContext().canvas?.scene?.tokens?.get?.(l.token) !== l.record.token
      || message.speaker?.scene !== l.scene || message.speaker?.token !== l.token
      || (l.record.activityUuid && message.flags?.dnd5e?.activity?.uuid !== l.record.activityUuid)) return;
    l.stamped = true; pending.delete(nonce);
    if (message.blind === true || !Array.isArray(message.whisper) || message.whisper.length) return;
    const p = { id: l.id, scene: l.scene, token: l.token, phase: 'holding', revision: 0 };
    message.updateSource({ [PATH]: p });
    const a=l.record.activity;
    if (a && !l.record.token.hidden && !l.record.token.isSecret && a.uuid===l.record.activityUuid) {
      const visual=publicSpellVisual(a.item,a);
      if (visual) message.updateSource({[`flags.${NS}.spellVisual`]:visual});
    }
  });
  function sync() {
    if (disposed) return;
    // All cards in one synchronous hook see the same native visibility.
    // Never project the whole board once per spell on every refreshToken.
    let projection;
    const read = ctx => projection ??= snapshot(ctx);
    for (const r of observed.values()) if (!r.dead && (!authority(r.message, marker(r.message), read)
      || (r.phase === 'holding' && now() - r.seen > leaseMs))) cancel(r);
    for (const l of local.values()) if (l.phase === 'holding' && l.message && !l.queued && !observed.get(l.message.id)?.dead && now() - l.lastWrite >= heartbeatMs) {
      l.lastWrite = now(); enqueue(l, 'holding');
    }
    reconcileTimer();
  }
  function reset() { for (const r of observed.values()) cancel(r); pending.clear(); local.clear(); reconcileTimer(); }
  for (const name of ['updateActor', 'deleteActor', 'updateToken', 'deleteToken', 'updateUser', 'userConnected', 'refreshToken', 'pauseGame']) listen(name, sync);
  for (const name of ['canvasTearDown', 'canvasReady']) listen(name, reset);
  listen('deleteChatMessage', message => { const r = observed.get(message.id); if (r) cancel(r); });
  const root = message => observed.get(message?.flags?.dnd5e?.originatingMessage ?? message?.id);
  return {
    publisher: { start, prepareMessage, bind, end }, receiveCreate, receiveUpdate, sync, reset,
    shouldDeferCombatMessage(message) { const r = root(message); return Boolean(r && r.phase !== 'released'); },
    decorateCombatEvent(event, message) { const r = root(message); return r && r.sourceKey === event.sourceKey && r.sceneKey === event.sceneKey ? { ...event, castingId: r.id, motion: null } : event; },
    dispose() { reset(); disposed = true; for (const [name, id] of registrations) hooks.off(name, id); observed.clear(); }
  };
}
