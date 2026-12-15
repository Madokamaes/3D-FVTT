import { updateTool } from "./board-tool.js";

// 只临时调整原生 HUD 的呈现，不搬动节点、不复制按钮，也不写入其持久设置。
export function bindHudDock(root, header, options = {}) {
  const { body = root.ownerDocument.body, toggle, dock = root.querySelector('.fvtt3d-dock'),
    win = body.ownerDocument.defaultView, Observer = win.MutationObserver, Resize = win.ResizeObserver,
    onVisibleChange } = options;
  const storageKey = options.storageKey ?? `fvtt3d.lowerHudVisible.v1.${options.userId ?? globalThis.game?.user?.id ?? 'local'}`;
  let visible = true, disposed = false, bg3 = null, tah = null, characterName = null, portraits = null;
  let sidebar = null, sidebarContent = null, partyRail = null, leftTools = null;
  try { visible = win.localStorage.getItem(storageKey) !== 'false'; } catch { /* Storage can be unavailable. */ }
  const stage = root.querySelector('.fvtt3d-stage');
  const savedVariables = new Map(), marked = new Map();
  const classNames = ['fvtt3d-hud-docked', 'fvtt3d-lower-hud-hidden', 'fvtt3d-lower-hud-visible'];
  const savedClasses = classNames.map(name => [name, body.classList.contains(name)]);
  const lowerWasHidden = root.classList.contains('fvtt3d-lower-hidden');
  const setClass = (node, name, value) => {
    if (node.classList.contains(name) !== value) node.classList.toggle(name, value);
  };
  const variable = (name, value) => {
    if (!savedVariables.has(name)) savedVariables.set(name, [body.style.getPropertyValue(name), body.style.getPropertyPriority(name)]);
    if (body.style.getPropertyValue(name) !== value) body.style.setProperty(name, value);
  };
  const unmark = node => {
    if (node && marked.has(node)) {
      if (!marked.get(node)) node.classList.remove('fvtt3d-native-bg3');
      marked.delete(node);
    }
  };
  const nativeVisible = node => {
    for (let current = node; current && current !== body; current = current.parentElement) {
      const style = win.getComputedStyle(current);
      if (current.hidden || style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
    }
    return true;
  };
  const observeHud = (old, next) => {
    if (old === next) return next;
    if (old) resize?.unobserve(old);
    if (next) resize?.observe(next);
    return next;
  };
  const measure = (node, active, project) => {
    try {
      if (active && node && nativeVisible(node)) {
        const rect = node.getBoundingClientRect();
        const value = rect.width > 0 ? project(rect) : 0;
        if (Number.isFinite(value)) return value;
      }
    } catch { /* A native region may be unavailable during layout. */ }
    return 0;
  };
  const listenSidebar = (node, method) => {
    for (const event of ['transitionend', 'transitioncancel']) node?.[method](event, schedule);
  };
  const update = () => {
    if (disposed) return;
    const active = root.isConnected && !root.classList.contains('fvtt3d-collapsed');
    setClass(body, 'fvtt3d-hud-docked', active);
    setClass(body, 'fvtt3d-lower-hud-hidden', active && !visible);
    setClass(body, 'fvtt3d-lower-hud-visible', active && visible);
    setClass(root, 'fvtt3d-lower-hidden', !visible);
    if (toggle) {
      const label = visible ? '隐藏动作栏' : '显示动作栏';
      updateTool(toggle, label);
      toggle.setAttribute('aria-expanded', String(visible));
      toggle.setAttribute('aria-pressed', String(visible));
    }
    const next = body.querySelector('#bg3-hotbar-container') ?? body.querySelector('#bg3-hotbar');
    if (next !== bg3) {
      unmark(bg3);
      bg3 = observeHud(bg3, next);
      if (bg3) {
        marked.set(bg3, bg3.classList.contains('fvtt3d-native-bg3'));
        bg3.classList.add('fvtt3d-native-bg3');
      }
    }
    if (toggle) {
      if (bg3?.id) toggle.setAttribute('aria-controls', bg3.id);
      else toggle.removeAttribute('aria-controls');
    }
    tah = observeHud(tah, body.querySelector('#token-action-hud-app'));
    characterName = observeHud(characterName, tah?.querySelector('#tah-character-name') ?? null);
    portraits = observeHud(portraits, root.querySelector('.fvtt3d-combat-portraits'));
    const rightUI = body.querySelector('#ui-right');
    leftTools = observeHud(leftTools, body.querySelector('#scene-controls'));
    const nextSidebar = body.querySelector('#sidebar');
    if (sidebar !== nextSidebar) {
      listenSidebar(sidebar, 'removeEventListener');
      sidebar = observeHud(sidebar, nextSidebar);
      listenSidebar(sidebar, 'addEventListener');
    }
    sidebarContent = observeHud(sidebarContent, body.querySelector('#sidebar-content'));
    partyRail = observeHud(partyRail, root.querySelector('.fvtt3d-party-rail'));
    observer.disconnect();
    observer.observe(body, { childList: true });
    // Foundry mounts persistent HUDs below #interface and floating apps on
    // body. Observe child replacement only in those active branches.
    for (const node of [root, body.querySelector('#interface'), rightUI, bg3?.closest('#bg3-hotbar'), tah]) {
      if (node && node !== body) observer.observe(node, { childList: true, subtree: true });
    }
    attributes.disconnect();
    for (const node of [root, header, bg3, bg3?.closest("#bg3-hotbar"), tah, characterName, portraits, rightUI, sidebar, sidebarContent, partyRail, leftTools]) {
      if (node) attributes.observe(node, { attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
    }
    const box = root.getBoundingClientRect(), head = header.getBoundingClientRect();
    // 两侧给窗口缩放手柄留出空间，避免原生 HUD 按钮盖住它。
    const boxRight = box.right ?? box.left + box.width;
    // The collapsed header remains interactive after HUDs are undocked.
    const safeRight = measure(sidebar, root.isConnected, ({ left }) => left < boxRight
      ? Math.max(0, Math.min(Math.max(0, box.width - 240), Math.round(boxRight - left))) : 0);
    const safeLeft = measure(partyRail, active, rect => Math.max(0, Math.min(180, Math.round(rect.right - box.left))));
    const toolInset = measure(leftTools, root.isConnected, r => r.bottom <= box.top || r.top >= box.top + box.height
      ? 0 : Math.max(0, Math.min(120, Math.round(r.right - box.left))));
    variable('--fvtt3d-left-tools', `${toolInset}px`);
    variable('--fvtt3d-safe-right', `${safeRight}px`);
    variable('--fvtt3d-safe-left', `${safeLeft}px`);
    const width = Math.max(1, box.width - safeRight - 72), bottom = box.bottom ?? box.top + box.height;
    const stageBox = stage?.getBoundingClientRect();
    const stageTop = stageBox?.height > 0 ? stageBox.top : box.top + head.height;
    if (Number.isFinite(bottom-stageTop)) variable('--fvtt3d-settings-room', Math.max(96, Math.floor(bottom-stageTop-14)) + 'px');
    const tahBox = active && tah && nativeVisible(tah) ? tah.getBoundingClientRect() : null;
    const nameBox = tahBox && characterName && nativeVisible(characterName) ? characterName.getBoundingClientRect() : null;
    const portraitBox = active && portraits && nativeVisible(portraits) ? portraits.getBoundingClientRect() : null;
    // Native themes position the character name above the application's box.
    // Reserve its measured overhang, including native UI scaling: when the
    // maximized header disappears, docking the buttons at 8px clips the name.
    const nameVisible = nameBox?.width > 0 && nameBox.height > 0;
    const nameAbove = nameVisible && Number.isFinite(tahBox.top) && Number.isFinite(nameBox.top)
      ? Math.max(0, tahBox.top - nameBox.top) : 0;
    const hudWidth = Math.max(tahBox?.width ?? 0,
      nameVisible && Number.isFinite(nameBox.right) && Number.isFinite(tahBox.left) ? nameBox.right - tahBox.left : 0);
    let hudTop = stageTop + 8 + nameAbove;
    // Keep the combat strip at the top. If its centered row and the native
    // left-aligned action menu cannot fit side by side, move the action menu
    // below that row instead. Do not resize, clip or rebuild native buttons.
    if (hudWidth > 0 && portraitBox?.width > 0 && portraitBox.height > 0
      && box.left + 12 + hudWidth + 8 > portraitBox.left) {
      hudTop = Math.max(hudTop, portraitBox.top + portraitBox.height + 8 + nameAbove);
    }
    variable('--fvtt3d-hud-left', `${box.left + 12}px`);
    variable('--fvtt3d-hud-top', `${hudTop}px`);
    variable('--fvtt3d-bg3-center', `${box.left + (box.width - safeRight) / 2}px`);
    variable('--fvtt3d-bg3-bottom', `${Math.max(0, win.innerHeight - bottom + 12)}px`);
    const tahHeight = tahBox?.height ?? 0;
    variable('--fvtt3d-tah-clearance', `${tahHeight > 0 ? hudTop - stageTop + tahHeight + 8 : 8}px`);
    const utilityHeight = active && visible && dock ? dock.getBoundingClientRect().height : 0;
    variable('--fvtt3d-utility-clearance', `${utilityHeight > 0 ? utilityHeight + 8 : 0}px`);
    let clearance = 0;
    if (active && visible && bg3 && nativeVisible(bg3)) {
      // offset 尺寸不含 CSS 缩放，以原生尺寸为上限。
      const naturalWidth = bg3.offsetWidth || bg3.scrollWidth;
      const naturalHeight = bg3.offsetHeight || bg3.scrollHeight;
      const availableHeight = Math.max(1, box.height - head.height - utilityHeight - 96);
      const scale = naturalWidth > 0 && naturalHeight > 0
        ? Math.min(1, width / naturalWidth, availableHeight / naturalHeight) : 1;
      variable('--fvtt3d-bg3-scale', String(scale));
      clearance = naturalHeight > 0 ? Math.ceil(naturalHeight * scale) + 12 : 0;
    } else variable('--fvtt3d-bg3-scale', '1');
    variable('--fvtt3d-bg3-clearance', `${clearance}px`);
  };
  let frame = null;
  const schedule = () => {
    if (disposed || frame !== null) return;
    if (!win.requestAnimationFrame) { update(); return; }
    frame = win.requestAnimationFrame(() => { frame = null; update(); });
  };
  const resize = Resize ? new Resize(schedule) : null;
  resize?.observe(root); resize?.observe(header);
  if (stage) resize?.observe(stage);
  if (dock) resize?.observe(dock);
  const attributes = new Observer(schedule);
  const observer = new Observer(records => {
    if (!root.isConnected) { release(); return; }
    // 忽略帧率文字和无关窗口更新，避免观察整个页面造成每帧重新测量。
    const selector = '#bg3-hotbar, #bg3-hotbar-container, #token-action-hud-app, #sidebar, #sidebar-content, #scene-controls, .fvtt3d-combat-portraits, .fvtt3d-party-rail';
    if (records.some(record => record.target === root || record.target === header ||
      record.target.closest?.(selector) || (record.type === 'childList' &&
        [...record.addedNodes, ...record.removedNodes].some(node => node.matches?.(selector) || node.querySelector?.(selector))))) schedule();
  });
  const setVisible = (value, { persist = true } = {}) => {
    if (disposed) return;
    visible = Boolean(value);
    if (persist === true) {
      try { win.localStorage.setItem(storageKey, String(visible)); } catch { /* Storage can be unavailable. */ }
    }
    update();
    onVisibleChange?.(visible);
  };
  const onToggle = () => setVisible(!visible);
  toggle?.addEventListener('click', onToggle);
  win.addEventListener('resize', schedule);
  const release = () => {
    if (disposed) return;
    disposed = true;
    if (frame !== null) win.cancelAnimationFrame(frame);
    attributes.disconnect(); observer.disconnect(); resize?.disconnect();
    toggle?.removeEventListener('click', onToggle);
    win.removeEventListener('resize', schedule);
    listenSidebar(sidebar, 'removeEventListener');
    unmark(bg3);
    for (const [name, original] of savedClasses) setClass(body, name, original);
    setClass(root, 'fvtt3d-lower-hidden', lowerWasHidden);
    for (const [name, [value, priority]] of savedVariables) {
      if (value) body.style.setProperty(name, value, priority);
      else body.style.removeProperty(name);
    }
  };
  release.setVisible = setVisible;
  Object.defineProperty(release, 'visible', { get: () => visible });
  setVisible(visible, { persist: false });
  return release;
}
