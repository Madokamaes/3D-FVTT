import { localImageUrl } from './scene.js';

const documentId = value => typeof value === 'string' && value.length ? value
  : value && typeof value.id === 'string' && value.id.length ? value.id : null;

// The caller supplies game.combat: Foundry v13's currently viewed encounter.
// A null scene is a legitimate global encounter, not a missing encounter. Never
// search other combats or infer the chosen encounter from a matching Token ID.
export function combatAppliesToScene(combat, sceneId) {
  if (!combat || typeof sceneId !== 'string' || !sceneId) return false;
  const linkedScene = combat.scene;
  return linkedScene === null || documentId(linkedScene) === sceneId;
}

export function combatantTokenIdInScene(combatant, { sceneId, gm = false } = {}) {
  if (!combatant || (!gm && combatant.hidden === true)) return null;
  try {
    const tokenId = combatant.tokenId;
    if (typeof tokenId !== 'string' || !tokenId) return null;
    const declaredScene = combatant.sceneId;
    // sceneId is an ID in v13. Accept a resolved Scene too, but do not fall
    // back from a contradictory/invalid scene reference to a coincident ID.
    if (declaredScene != null) return documentId(declaredScene) === sceneId ? tokenId : null;
    // Some document adapters only expose the resolved TokenDocument. Its
    // parent establishes scene identity; a token ID alone never does.
    const token = combatant.token;
    return token?.id === tokenId && documentId(token.parent) === sceneId ? tokenId : null;
  } catch {
    // An unresolved identity must not hide the entire scene or expose a
    // different scene's Token. No private combatant fields are consulted.
    return null;
  }
}

// Only cross-reference already permitted Token projections. Combatant names,
// images, initiatives and hidden entries must never become a second data path.
export function projectCombatOrder(combat, tokens, { sceneId, gm = false } = {}) {
  if (!combatAppliesToScene(combat, sceneId)) return null;
  const visible = new Map(tokens.map(token => [token.id, token.key]));
  const seen = new Set(), tokenKeys = [];
  // Combat.turns is the native, already-sorted Combatant[] (not the unordered
  // combatants collection). It exists before the first round starts too.
  for (const combatant of Array.isArray(combat.turns) ? combat.turns : []) {
    const tokenId = combatantTokenIdInScene(combatant, { sceneId, gm });
    const key = tokenId && visible.get(tokenId);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    tokenKeys.push(key);
  }
  return { tokenKeys };
}

/** Keyed portraits retain focus across snapshot updates. Camera and turn
 * actions are delegated to the caller. */
export function createCombatPortraits(stage, { onFocus, onFocusDouble } = {}) {
  const doc = stage.ownerDocument, entries = new Map();
  const win = doc.defaultView;
  const strip = doc.createElement('nav');
  strip.className = 'fvtt3d-combat-portraits';
  strip.setAttribute('aria-label', '战斗先攻顺序；点击头像仅定位镜头');
  strip.hidden = true;
  stage.append(strip);
  const keepButtonKeys = event => {
    if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
  };
  let disposed = false, sceneKey = null, activeKey = null;
  const reveal = button => {
    const left = button.offsetLeft, right = left + button.offsetWidth;
    if (left < strip.scrollLeft) strip.scrollLeft = Math.max(0, left - 4);
    else if (right > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = right - strip.clientWidth + 4;
  };
  const scroll = event => {
    if (disposed || event.ctrlKey || event.metaKey || strip.scrollWidth <= strip.clientWidth) return;
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (!Number.isFinite(delta) || !delta) return;
    event.preventDefault(); event.stopPropagation();
    strip.scrollLeft += delta * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? strip.clientWidth : 1);
  };
  strip.addEventListener('wheel', scroll, { passive: false });
  const clearImage = entry => {
    if (!entry.image) return;
    entry.image.onerror = null;
    entry.image.removeAttribute('src');
    entry.image.remove();
    entry.image = null;
  };
  const remove = (key, entry) => {
    win.clearTimeout(entry.clickTimer);
    entry.button.onclick = entry.button.ondblclick = entry.button.onkeydown = entry.button.onfocus = null;
    entry.button.removeAttribute('title');
    entry.button.removeAttribute('aria-label');
    entry.vital.hidden = true;
    entry.vital.textContent = '';
    delete entry.vital.dataset.state;
    clearImage(entry);
    entry.button.remove();
    entries.delete(key);
  };
  function update(snapshot) {
    if (disposed) return;
    if (sceneKey !== snapshot?.key) {
      for (const [key, entry] of entries) remove(key, entry);
      sceneKey = snapshot?.key;
      activeKey = null;
    }
    const tokens = new Map((snapshot?.tokens ?? []).map(token => [token.key, token]));
    const keys = snapshot?.key && snapshot.combat?.tokenKeys
      ? [...new Set(snapshot.combat.tokenKeys)].filter(key => tokens.has(key)) : [];
    const live = new Set(keys);
    for (const [key, entry] of entries) if (!live.has(key)) remove(key, entry);
    const visible = keys.length > 0;
    strip.hidden = !visible;
    stage.classList.toggle('fvtt3d-in-combat', visible);
    for (const [index, key] of keys.entries()) {
      const token = tokens.get(key);
      let entry = entries.get(key);
      if (!entry) {
        const button = doc.createElement('button');
        button.type = 'button'; button.className = 'fvtt3d-combat-portrait'; button.dataset.key = key;
        const frame = doc.createElement('span'); frame.className = 'fvtt3d-portrait-frame';
        const fallback = doc.createElement('span'); fallback.className = 'fvtt3d-portrait-fallback';
        fallback.textContent = '♟'; fallback.setAttribute('aria-hidden', 'true');
        const turn = doc.createElement('span'); turn.className = 'fvtt3d-portrait-turn'; turn.textContent = '当前';
        turn.setAttribute('aria-hidden', 'true');
        const vital = doc.createElement('span'); vital.className = 'fvtt3d-portrait-vital';
        vital.setAttribute('aria-hidden', 'true');
        frame.append(fallback, turn, vital); button.append(frame);
        entry = { button, frame, turn, vital, image: null, url: null, signature: null };
        entries.set(key, entry);
        button.onclick = event => {
          event.stopPropagation();
          if (disposed || entries.get(key) !== entry) return;
          if (onFocusDouble && event.detail > 0) {
            win.clearTimeout(entry.clickTimer);
            if (event.detail === 1 && onFocus) entry.clickTimer = win.setTimeout(() => onFocus(key), 280);
          } else onFocus?.(key);
        };
        button.ondblclick = event => {
          event.stopPropagation();
          win.clearTimeout(entry.clickTimer);
          if (!disposed && entries.get(key) === entry) onFocusDouble?.(key);
        };
        // Enter belongs to this button, not the panel's native spell-target
        // confirmation shortcut. Keep the button's built-in activation intact.
        button.onkeydown = keepButtonKeys;
        button.onfocus = () => { if (!disposed && entries.get(key) === entry) reveal(button); };
      }
      const url = localImageUrl(token.portrait, doc.baseURI);
      const vital = token.owner && token.vital;
      const signature = JSON.stringify([token.name, token.active, token.owner, token.hidden, url, vital]);
      if (signature !== entry.signature) {
        entry.signature = signature;
        entry.vital.hidden = !vital;
        entry.vital.textContent = vital?.label ?? '';
        entry.vital.dataset.state = vital?.key ?? '';
        const label = [token.name+(token.hidden?'（隐藏）':''),token.active && '当前回合',
          vital?.detail ?? vital?.label,'点击定位镜头'].filter(Boolean).join(' · ');
        entry.button.title = label;
        entry.button.setAttribute('aria-label', label);
        entry.button.classList.toggle('active', token.active === true);
        entry.button.classList.toggle('owned', token.owner === true);
        entry.button.classList.toggle('hidden-token', token.hidden === true);
        if (token.active) entry.button.setAttribute('aria-current', 'step');
        else entry.button.removeAttribute('aria-current');
        entry.turn.hidden = token.active !== true;
        if (entry.url !== url) {
          clearImage(entry);
          entry.url = url;
          if (url) {
            const image = doc.createElement('img'); image.alt = ''; image.draggable = false;
            image.decoding = 'async'; image.referrerPolicy = 'no-referrer';
            image.onerror = () => { if (entry.image === image) clearImage(entry); };
            entry.image = image; image.src = url;
            entry.frame.insertBefore(image, entry.turn);
          }
        }
      }
      // Do not detach/reinsert unchanged nodes on every refreshToken frame.
      if (strip.children[index] !== entry.button) strip.insertBefore(entry.button, strip.children[index] ?? null);
    }
    const current = keys.find(key => tokens.get(key).active === true) ?? null;
    if (current !== activeKey && current && !strip.contains(doc.activeElement)) reveal(entries.get(current).button);
    activeKey = current;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    strip.removeEventListener('wheel', scroll);
    for (const [key, entry] of entries) remove(key, entry);
    stage.classList.remove('fvtt3d-in-combat');
    strip.remove();
  }
  return { element: strip, update, dispose };
}
