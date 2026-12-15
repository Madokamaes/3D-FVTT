import { localImageUrl } from './scene.js';

const MAX_BUFFS = 24, MAX_SCAN = 128;
const label = value => typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 100) : '';
const entries = value => value && typeof value[Symbol.iterator] === 'function' ? value : [];
const documentValue = entry => Array.isArray(entry) ? entry[1] : entry;

export function permittedHp(token) {
  const hp = token?.hp;
  // The party projection owns permission decisions. Null means no number OR
  // bar; never derive HP from statuses, defeated flags or combat documents.
  if (!hp || ![hp.value, hp.max, hp.temp].every(Number.isFinite)) return null;
  return { text: `${hp.value}/${hp.max}${hp.temp > 0 ? ` +${hp.temp}` : ''}`,
    fraction: hp.max > 0 ? Math.min(1, Math.max(0, hp.value / hp.max)) : 0 };
}

/** Membership is separate from GM control permission: being GM must not turn
 * every NPC into a party member. Only inspect users' assigned Actor identity. */
export function assignedPlayerActors(game) {
  const ids = new Set();
  if (game?.user?.isGM !== true) return ids;
  try {
    for (const entry of entries(game.users)) {
      const user = documentValue(entry);
      if (!user || user.isGM !== false) continue;
      const character = user.character;
      const id = typeof character === 'string' ? character : character?.id;
      if (typeof id === 'string' && id) ids.add(id);
    }
  } catch { /* Incomplete user data cannot grant additional membership. */ }
  return ids;
}

export function isPartyToken(actor, token, { gm = false, assigned = new Set(), disposition } = {}) {
  // Foundry TOKEN_DISPOSITIONS: FRIENDLY=1, NEUTRAL=0, HOSTILE=-1, SECRET=-2.
  // Ownership/assignment cannot make hostile, secret or unknown Tokens party
  // members. Check before party identity, HP or current effects are inspected.
  if (disposition !== 1 && disposition !== 0) return false;
  if (!actor || token?.owner !== true) return false;
  if (!gm) return token.actions?.canControl === true;
  try { return actor.hasPlayerOwner === true || assigned.has(actor.id); }
  catch { return false; }
}

/** Minimal current-effect projection. Permission is checked before accessing
 * the Actor; no source UUIDs, flags, descriptions, changes or Item data leave. */
export function projectPartyBuffs(actor, { allowed = false, baseURL = globalThis.location?.href,
  statusEffects = globalThis.CONFIG?.statusEffects, localize = key => globalThis.game?.i18n?.localize?.(key) ?? key } = {}) {
  if (!allowed || !actor) return [];
  const result = [], seen = new Set(), represented = new Set();
  const append = (name, img) => {
    name = label(name);
    if (!name || result.length >= MAX_BUFFS) return false;
    const image = localImageUrl(img, baseURL ?? 'https://fvtt.invalid/') ? img : null;
    const key = `${name}\n${image ?? ''}`;
    if (!seen.has(key)) { seen.add(key); result.push({ name, img: image }); }
    return true;
  };
  try {
    const effects = actor.appliedEffects ?? (typeof actor.allApplicableEffects === 'function'
      ? actor.allApplicableEffects() : actor.effects);
    let count = 0;
    for (const entry of entries(effects)) {
      if (++count > MAX_SCAN || result.length >= MAX_BUFFS) break;
      const effect = documentValue(entry);
      if (!effect || effect.disabled === true || effect.isSuppressed === true || effect.active === false) continue;
      if (!append(effect.name ?? effect.label, effect.img ?? effect.icon)) continue;
      let statuses = 0;
      for (const status of entries(effect.statuses)) {
        if (++statuses > MAX_SCAN) break;
        if (typeof status === 'string') represented.add(status);
      }
    }
  } catch { /* A not-yet-prepared effect is omitted until the next snapshot. */ }
  try {
    let count = 0;
    for (const status of entries(actor.statuses)) {
      if (++count > MAX_SCAN || result.length >= MAX_BUFFS) break;
      if (typeof status !== 'string' || represented.has(status)) continue;
      const definition = Array.isArray(statusEffects) ? statusEffects.find(effect => effect?.id === status) : null;
      const name = label(definition?.name ?? definition?.label) || status;
      append(localize(name), definition?.img ?? definition?.icon);
    }
  } catch { /* Do not guess unavailable conditions. */ }
  return result;
}

/** Permanent, token-keyed party portraits. Actions are delegated to the
 * existing native permission checks; this component never controls a Token. */
export function createPartyRail(stage, { onSelect, onFocusDouble, onOpenSheet, onClearTargets } = {}) {
  const doc = stage.ownerDocument, members = new Map();
  const rail = doc.createElement('aside'); rail.className = 'fvtt3d-party-rail';
  rail.setAttribute('aria-label', '当前场景队伍'); rail.hidden = true;
  const list = doc.createElement('div'); list.className = 'fvtt3d-party-list';
  const clear = doc.createElement('button'); clear.type = 'button';
  clear.className = 'fvtt3d-party-clear ui-control icon fa-solid fa-ban';
  clear.dataset.tooltip = '清空目标';
  clear.hidden = clear.disabled = true;
  rail.append(list, clear); stage.append(rail);
  let disposed = false, sceneKey = null, latest = null, busy = false, actionBusy = false;
  const stopKeys = event => { if (event.key === 'Enter' || event.key === ' ') event.stopPropagation(); };
  const canClear = () => !disposed && !actionBusy && !!sceneKey && latest?.key === sceneKey &&
    latest.targetCount > 0 && !latest.targetSelectorActive && !latest.targetCleanupBusy;
  clear.onkeydown = stopKeys;
  clear.onclick = event => {
    event.stopPropagation();
    if (!clear.disabled && canClear()) onClearTargets?.();
  };
  const clearImage = holder => {
    if (!holder.image) return;
    holder.image.onerror = null; holder.image.removeAttribute('src'); holder.image.remove(); holder.image = null;
  };
  const setImage = (holder, source, parent) => {
    const url = localImageUrl(source, doc.baseURI);
    if (holder.url === url) return;
    clearImage(holder); holder.url = url;
    if (!url) return;
    const image = doc.createElement('img'); image.alt = ''; image.draggable = false;
    image.decoding = 'async'; image.referrerPolicy = 'no-referrer';
    image.onerror = () => { if (holder.image === image) clearImage(holder); };
    holder.image = image; image.src = url; parent.append(image);
  };
  const clearBuffs = member => {
    for (const buff of member.badges) {
      clearImage(buff); buff.element.removeAttribute('title'); buff.element.removeAttribute('aria-label'); buff.element.textContent = '';
    }
    member.badges = []; member.buffs.replaceChildren();
  };
  const remove = (key, member) => {
    member.select.onclick = member.select.ondblclick = member.select.onkeydown = member.sheet.onclick = member.sheet.onkeydown = null;
    clearImage(member); clearBuffs(member);
    member.select.removeAttribute('title'); member.select.removeAttribute('aria-label');
    member.sheet.removeAttribute('title'); member.sheet.removeAttribute('aria-label');
    member.name.textContent = member.health.textContent = ''; member.health.style.removeProperty('--fvtt3d-hp-fill');
    member.root.remove(); members.delete(key);
  };
  const eligible = key => {
    const token = latest?.tokens?.find(token => token.key === key);
    return latest?.key === sceneKey && latest?.party?.tokenKeys?.includes(key) && token?.owner === true ? token : null;
  };
  function update(snapshot, options = {}) {
    if (disposed) return;
    latest = snapshot; busy = options.busy === true; actionBusy = busy || options.actionBusy === true;
    rail.classList.toggle('compact', stage.clientWidth > 0 && stage.clientWidth <= 720);
    if (sceneKey !== snapshot?.key) {
      for (const [key, member] of members) remove(key, member);
      sceneKey = snapshot?.key;
    }
    const tokens = new Map((snapshot?.tokens ?? []).map(token => [token.key, token]));
    const keys = snapshot?.key && Array.isArray(snapshot?.party?.tokenKeys)
      ? [...new Set(snapshot.party.tokenKeys)].filter(key => tokens.get(key)?.owner === true) : [];
    const live = new Set(keys);
    for (const [key, member] of members) if (!live.has(key)) remove(key, member);
    list.hidden = !keys.length;
    clear.hidden = !snapshot?.key || !snapshot.targetCount;
    rail.hidden = list.hidden && clear.hidden;
    clear.disabled = !canClear();
    clear.title = snapshot?.targetCount ? `清空当前 ${snapshot.targetCount} 个目标` : '当前没有目标';
    clear.setAttribute('aria-label', clear.title);
    for (const [index, key] of keys.entries()) {
      const token = tokens.get(key), hp = permittedHp(token);
      let member = members.get(key);
      if (!member) {
        const root = doc.createElement('article'); root.className = 'fvtt3d-party-member'; root.dataset.key = key;
        const select = doc.createElement('button'); select.type = 'button'; select.className = 'fvtt3d-party-select'; select.dataset.key = key;
        const frame = doc.createElement('span'); frame.className = 'fvtt3d-party-frame';
        const fallback = doc.createElement('i'); fallback.className = 'fvtt3d-party-fallback fa-solid fa-user'; fallback.setAttribute('aria-hidden', 'true');
        const health = doc.createElement('span'); health.className = 'fvtt3d-party-hp'; health.setAttribute('aria-hidden', 'true');
        const name = doc.createElement('span'); name.className = 'fvtt3d-party-name';
        const buffs = doc.createElement('div'); buffs.className = 'fvtt3d-party-buffs'; buffs.setAttribute('aria-label', '当前效果与状态');
        const sheet = doc.createElement('button'); sheet.type = 'button';
        sheet.className = 'fvtt3d-party-sheet ui-control icon fa-solid fa-address-card';
        // Foundry may interpret tooltip text as markup. Names stay in plain text attributes.
        sheet.dataset.tooltip = '打开角色卡';
        frame.append(fallback); select.append(frame, health, name); root.append(select, buffs, sheet);
        member = { root, select, frame, health, name, buffs, sheet, image: null, url: null, signature: null, buffSignature: null, badges: [] };
        members.set(key, member);
        select.onkeydown = sheet.onkeydown = stopKeys;
        select.onclick = event => {
          event.stopPropagation();
          if (onFocusDouble && event.detail > 1) return;
          if (!disposed && members.get(key) === member && !busy && !select.disabled && eligible(key)?.actions?.canControl === true) onSelect?.(key);
        };
        select.ondblclick = event => {
          event.stopPropagation();
          if (!disposed && members.get(key) === member && !busy && eligible(key)?.actions?.canControl) onFocusDouble?.(key);
        };
        sheet.onclick = event => {
          event.stopPropagation();
          if (!disposed && members.get(key) === member && !actionBusy && !sheet.disabled && eligible(key)?.actions?.canOpenSheet === true) onOpenSheet?.(key);
        };
      }
      const acting = options.actingKey !== undefined ? options.actingKey === key : token.controlled === true;
      const signature = JSON.stringify([token.name, token.hidden, acting, hp]);
      if (signature !== member.signature) {
        member.signature = signature;
        const text = `${label(token.name) || '角色'}${token.hidden ? '（隐藏）' : ''}${acting ? ' · 当前行动者' : ''}${hp ? ` · HP ${hp.text}` : ''}`;
        member.select.title = onFocusDouble ? `${text} · 单击选择，双击聚焦` : `${text} · 单击选择`;
        member.select.setAttribute('aria-label', member.select.title);
        member.select.setAttribute('aria-pressed', String(acting));
        member.root.classList.toggle('acting', acting); member.root.classList.toggle('hidden-token', token.hidden === true);
        member.name.textContent = label(token.name) || '角色';
        member.health.hidden = !hp; member.health.textContent = hp?.text ?? '';
        if (hp) member.health.style.setProperty('--fvtt3d-hp-fill', `${hp.fraction * 100}%`);
        else member.health.style.removeProperty('--fvtt3d-hp-fill');
        member.sheet.title = `打开 ${label(token.name) || '角色'} 的角色卡`; member.sheet.setAttribute('aria-label', member.sheet.title);
      }
      member.select.disabled = busy || token.actions?.canControl !== true;
      member.sheet.disabled = actionBusy || token.actions?.canOpenSheet !== true;
      setImage(member, token.portrait, member.frame);
      const buffs = (Array.isArray(token.buffs) ? token.buffs : []).slice(0, MAX_BUFFS)
        .map(buff => ({ name: label(buff?.name), img: localImageUrl(buff?.img, doc.baseURI) })).filter(buff => buff.name);
      const buffSignature = JSON.stringify(buffs);
      if (member.buffSignature !== buffSignature) {
        member.buffSignature = buffSignature; clearBuffs(member);
        for (const buff of buffs.slice(0, 6)) {
          const badge = doc.createElement('span'); badge.className = 'fvtt3d-party-buff';
          badge.title = buff.name; badge.setAttribute('aria-label', buff.name); badge.setAttribute('role', 'img');
          const fallback = doc.createElement('span'); fallback.textContent = '✦'; fallback.setAttribute('aria-hidden', 'true'); badge.append(fallback);
          const holder = { image: null, url: null, element: badge }; setImage(holder, buff.img, badge); member.badges.push(holder); member.buffs.append(badge);
        }
        if (buffs.length > 6) {
          const more = doc.createElement('span'); more.className = 'fvtt3d-party-buff-more'; more.textContent = `+${buffs.length - 6}`;
          more.title = buffs.slice(6).map(buff => buff.name).join('、'); more.setAttribute('aria-label', more.title); member.badges.push({ element: more }); member.buffs.append(more);
        }
        member.buffs.hidden = !buffs.length;
      }
      if (list.children[index] !== member.root) list.insertBefore(member.root, list.children[index] ?? null);
    }
  }
  function dispose() {
    if (disposed) return;
    disposed = true; latest = null;
    clear.onclick = clear.onkeydown = null;
    clear.removeAttribute('title'); clear.removeAttribute('aria-label');
    for (const [key, member] of members) remove(key, member);
    rail.remove();
  }
  return { element: rail, update, dispose };
}
