import {groupSelection} from './group-selection.js';
import { volumeRuntimeSupport, validateVolumeAnchor, volumeCaster } from './template-volume-runtime.js';
import { templateVolumesEnabled } from './template-volume-settings.js';
import { measureRulerSegment } from './movement-budget.js';
import { setDoorHover } from './door-interaction.js';
import { computeHoverRangeHint } from './token-hover.js';
import { installAttackControls } from './basic-attack-ui.js';
import { renderLayout } from './scene.js';
import { dropWorldActor } from './actor-drop.js';
import { dragRouteVisual, previewHeadVisible, normalizePreferences } from './movement-preview.js';
import { drawThreats } from './combat-route-ui.js';

const editable = element => !!element?.closest?.('input, textarea, select, summary, .fvtt3d-input-settings, .fvtt3d-settings-content, .fvtt3d-model-picker, .fvtt3d-tool, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"], [role="menu"]');

/** Install the shared mouse/trackpad interaction layer on ThreeView.
 * Reuse the application Three runtime and native document actions. */
export function installInteractions(view, T) {
  const { createTap, createPlacement } = T;
  const canvas = view.renderer.domElement;
  const doc = view.root.ownerDocument;
  const win = doc.defaultView;
  const removers = [];
  const group=view.groupSelection=groupSelection(view);
  let disposed = false, pointer = null;
  let space = false, alt = false, navigationGesture = false;
  let keyboardPanning = false, keyboardMode = view.keyboardMode ?? 'camera';
  let rulerOrigin = null, hoverTimer = null, hoverAfter = 0, pointerAt = -Infinity;
  const hoverHint = doc.createElement('span');
  hoverHint.className = 'fvtt3d-range-hint';
  view.actionNote.before(hoverHint);
  const attacks = view.attackControls = installAttackControls(view, T.Vector3, queueHover);
  let suppressContextMenu = false, gesture = null, drag = null, templateRefresh = null;
  let pendingPreferences = false, templateContext = null;
  const storageKey = `fvtt3d.interactions.v1.${globalThis.game?.user?.id ?? 'local'}`;
  let preferences;
  try { preferences = JSON.parse(win.localStorage.getItem(storageKey) ?? '{}'); } catch { preferences = {}; }
  preferences = normalizePreferences(preferences, /Mac/i.test(win.navigator.platform));

  function listen(target, event, handler, options) {
    target.addEventListener(event, handler, options);
    removers.push(() => target.removeEventListener(event, handler, options));
  }
  function wrap(name, replacement) {
    const previous = view[name];
    view[name] = replacement(previous.bind(view));
  }
  function element(tag, className, text) {
    const node = doc.createElement(tag);
    node.className = className ?? '';
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function button(text, handler) {
    const node = element('button', '', text);
    node.type = 'button';
    listen(node, 'click', handler);
    return node;
  }
  const summary = element('div', 'fvtt3d-context-bar');
  const viewedText = element('span', 'fvtt3d-viewed-token'), targetsText = element('span'), modeText = element('span');
  summary.append(viewedText, targetsText, modeText);
  const menu = view.root.querySelector('.fvtt3d-settings-content');
  const info = menu.querySelector('.fvtt3d-details');
  (info ?? menu).append(summary);
  const settings = element('details', 'fvtt3d-input-preferences');
  settings.append(element('summary', '', '镜头与移动'));
  const profileLabel = element('label', '', '输入方式');
  const profile = element('select');
  for (const [value, text] of [['mouse', '鼠标：右键地面移动'], ['trackpad', '触控板：使用移动模式']]) {
    const option = element('option', '', text);
    option.value = value;
    profile.append(option);
  }
  profile.value = preferences.profile;
  profileLabel.append(profile);
  function rangeSetting(name, preference, title, min = '.4', max = '2', step = '.1') {
    const label = element('label', '', name);
    const input = element('input'), output = element('output');
    Object.assign(input, { type: 'range', min, max, step, value: String(preferences[preference]), title });
    input.setAttribute('aria-label', name);
    label.append(input, output);
    return { label, input, output };
  }
  const sensitivity = rangeSetting('鼠标镜头灵敏度', 'sensitivity', '中键旋转、右键或 Shift＋中键平移、滚轮缩放');
  const keyboardPan = rangeSetting('键盘平移速度', 'keyboardPan', '调整自由镜头的平移速度');
  const keyboardTurn = rangeSetting('键盘转向速度', 'keyboardTurn', 'Shift＋Q/E 原地向左／右转');
  const threshold = rangeSetting('单击／拖动阈值', 'threshold', '指针偏离按下位置超过此像素数时判为拖动', '3', '16', '1');
  // 触控板仍可使用移动模式，入口随输入设置放在独立镜头区。
  const navigationHint = element('p');
  menu.prepend(view.moveButton);
  settings.append(profileLabel, sensitivity.label, keyboardPan.label, keyboardTurn.label, threshold.label, navigationHint);
  menu.insertBefore(settings, info);

  const rotateLeft = button('', () => rotateTemplate(-1));
  const rotateRight = button('', () => rotateTemplate(1));
  rotateLeft.innerHTML = '<i class="fa-solid fa-rotate-left" aria-hidden="true"></i><span class="fvtt3d-icon-fallback" aria-hidden="true">↶</span> 旋转';
  rotateRight.innerHTML = '旋转 <i class="fa-solid fa-rotate-right" aria-hidden="true"></i><span class="fvtt3d-icon-fallback" aria-hidden="true">↷</span>';
  rotateLeft.setAttribute('aria-label', '逆时针旋转法术范围');
  rotateRight.setAttribute('aria-label', '顺时针旋转法术范围');
  view.templateTools.append(rotateLeft, rotateRight);
  const templateHint = view.templateTools.querySelector('span');
  function updateKeyHints() {
    const player = view.controls?.playerCamera ?? (view.getContext?.()?.game?.user?.isGM === false);
    const keys = keyboardMode === 'camera'
      ? player ? 'WASD 平移 · Q/E 转视角 · G 回中' : 'WASD 平移 · Q/E 转视角 · 空格升高 · X 降低 · G 回中'
      : view.controls?.boardOrbit ? 'WASD 行走 · 按住 Shift 跑步 · Q/E 环绕 · G 回中'
      : 'WASD 移动人物 · Shift＋WASD 平移 · Q/E 转视角 · G 回中 · 空格＋左键平移' + (player ? '' : ' · Shift＋空格升高');
    const movement = preferences.profile === 'trackpad' ? '拖动棋子或先选「移动到…」，再单击地面' : '拖动棋子或右键点地移动';
    navigationHint.textContent = '聚焦棋盘后，' + keys + '。F 起飞、快速降落或取消降落。跟随飞行时空格上升、C 下降。中键拖动旋转，右键拖动或 Shift＋中键平移，滚轮或 ＋／－ 缩放。'
      + movement + '。M 打开或关闭快速旅行。Ctrl 追加路线，Shift 单次超限，Esc 取消拖动。右键棋子打开菜单，Delete 删除单选棋子。按住 R 测距，指向棋子按 T 选目标，Shift＋T 加选。';
    keyboardPan.input.title = player ? '镜头平移速度' : '镜头平移和升降速度';
    keyboardTurn.input.title = 'Q/E 转视角速度';
    view.stage.setAttribute('aria-label', '三维棋盘：' + keys + '。左键选择，右键棋子打开菜单。' + movement + '。');
  }
  updateKeyHints();

  const spatialTools = element('div', 'fvtt3d-spatial-tools');
  const modeLabel = element('label', '', '移动方式');
  const movementMode = element('select');
  movementMode.setAttribute('aria-label', '三维移动方式');
  modeLabel.append(movementMode);
  for(const [value,text] of [['ground','地面'],['fly','飞行'],['levitate','悬浮（垂直）'],['free','自由移动（需权限）']]){
    const option=element('option','',text); option.value=value; movementMode.append(option);
  }
  const movementHeight=element('input'); Object.assign(movementHeight,{type:'number',step:'any',value:'0'});
  movementHeight.setAttribute('aria-label','移动目标高度');
  const movementLabel = element('label', '', '目标高度');
  movementLabel.append(movementHeight);
  const movementHint = element('small', '', '用「移动到…」指定落点，仍需通过原生能力与碰撞检查。');
  spatialTools.append(modeLabel, movementLabel, movementHint);
  view.moveButton.after(spatialTools);
  const castHeight=element('input'); Object.assign(castHeight,{type:'number',step:'any'});
  castHeight.setAttribute('aria-label','法术范围高度');
  const castPitch=element('input'); Object.assign(castPitch,{type:'number',min:'-90',max:'90',step:'5'});
  castPitch.setAttribute('aria-label','法术范围俯仰角');
  const castHeightLabel=element('label','','高度 '),castPitchLabel=element('label','','俯仰° ');
  castHeightLabel.append(castHeight); castPitchLabel.append(castPitch);
  view.templateTools.append(castHeightLabel,castPitchLabel);
  function syncCastAim(){
    const aim=view.templatePlacement?.spatialAim;
    if(view.templatePlacement){
      const hint = '鼠标左键确认法术水平投影位置 · Q/E 转视角' + (aim?.canPitch?' · Shift＋Q/E 调俯仰':'') + ' · 滚轮旋转范围 · Esc 取消';
      if(templateHint.textContent!==hint)templateHint.textContent=hint;
    }
    castHeightLabel.hidden=castPitchLabel.hidden=!aim;
    if(!aim)return;
    castHeight.value=String(aim.elevation); castPitch.value=String(aim.pitch);
    castPitch.disabled=!aim.canPitch; castHeight.disabled=aim.canElevate===false;
    castHeight.title=aim.canElevate===false?'自身范围保持施法者脚底高度，可调整俯仰':'高差计入原生射程，实体遮挡仍生效';
  }
  function changeCastAim(field,input){
    if(input.value.trim()&&Number.isFinite(input.valueAsNumber))view.templatePlacement?.setSpatialAim?.({[field]:input.valueAsNumber});
    syncCastAim(); refreshTemplateAnchor();
  }
  listen(castHeight,'change',()=>changeCastAim('elevation',castHeight));
  listen(castPitch,'change',()=>changeCastAim('pitch',castPitch));
  function changeMovementAim(){
    const token=actor(); if(!token)return;
    const elevation=movementHeight.value.trim()?movementHeight.valueAsNumber:NaN;
    if(!Number.isFinite(elevation))return;
    view.movementAim={tokenKey:token.key,mode:movementMode.value,elevation};
    cancelTaps();  updateSummary();
  }
  listen(movementMode,'change',changeMovementAim); listen(movementHeight,'change',changeMovementAim);

  const actor = () => view.actingToken();
  const movingActor = () => drag ? view.snapshot?.tokens.find(token => token.key === drag.tokenKey) : actor();
  const inactive = () => disposed || view.closed || view.parked || view.failed || view.entryGate || doc.hidden || view.windowControls?.collapsed;
  const mayDrop = () => !inactive() && !view.windowControls?.suspended && !view.busy && !view.templatePlacement
    && !view.snapshot?.targetSelectorActive && !view.targetMode;
  let dropping = false;
  listen(canvas, 'dragover', event => {
    if (!event.dataTransfer?.types?.includes('text/plain')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = mayDrop() && !dropping ? 'copy' : 'none';
  });
  listen(canvas, 'drop', async event => {
    event.preventDefault();
    event.stopPropagation();
    if (!mayDrop() || dropping || event.button > 0) return;
    const data = globalThis.foundry?.applications?.ux?.TextEditor?.implementation?.getDragEventData(event);
    if (data?.type !== 'Actor') return;
    dropping = true;
    cancelTaps();
    try {
      const created = await dropWorldActor(view, event, data, mayDrop);
      if (created && !inactive()) view.actionNote.textContent = '已放置棋子';
    } catch (error) {
      if (!inactive()) view.actionNote.textContent = error.message || '此处无法放置棋子';
    } finally { dropping = false; }
  });
  const navigating = () => space || (view.templatePlacement && alt) || navigationGesture;
  function cancelTaps() { view.tap?.cancel(); view.rightTap?.cancel(); }
  function updateSummary() {
    const current = actor(), selected = view.selectedToken();
    if(current && view.movementAim?.tokenKey!==current.key){
      const frame=view.snapshot?.coordinateFrame;
      view.movementAim={tokenKey:current.key,mode:'ground',elevation:current.elevation??(frame?frame.baseElevation+current.position[1]*frame.distance:0)};
    }
    const allowed=current?.actions?.allowedAerialModes??[];
    for(const option of movementMode.options)option.disabled=option.value!=='ground'&&!allowed.includes(option.value);
    if(view.movementAim?.mode!=='ground'&&!allowed.includes(view.movementAim?.mode)){
      if(view.movementAim)view.movementAim.mode='ground';
    }
    movementMode.value = view.movementAim?.mode ?? 'ground';
    const ground = movementMode.value === 'ground';
    // Switching actors or losing flight permission can hide a still-focused edit.
    if (ground || doc.activeElement !== movementHeight) movementHeight.value = String(view.movementAim?.elevation ?? 0);
    spatialTools.hidden = !current?.actions?.canMove || allowed.length === 0 || !!view.templatePlacement || !!view.snapshot?.targetSelectorActive || view.busy;
    movementHeight.disabled = movementLabel.hidden = movementHint.hidden = ground;
    syncCastAim();
    const otherViewed = !!selected && selected.key !== current?.key;
    viewedText.textContent = otherViewed ? `查看：${selected.name}` : '';
    viewedText.hidden = !otherViewed;
    const names = view.snapshot?.tokens.filter(token => token.actions?.targeted).map(token => token.name) ?? [];
    targetsText.textContent = `目标：${names.length ? names.join('、') : view.snapshot?.targetCount ? '有目标（当前不可见）' : '无'}`;
    targetsText.hidden = !names.length && !view.snapshot?.targetCount;
    targetsText.title = targetsText.textContent;
    const mode = view.busy ? '处理中' : view.templatePlacement ? (navigating() ? '调整施法镜头' : '放置法术范围') :
      view.watchKey ? '跟随队友 · Esc 退出旁观' :
      view.snapshot?.targetSelectorActive ? '确认施法目标' : space || navigationGesture ? '平移镜头' :
      view.targetMode ? '选择攻击目标' : view.moveMode ? '移动：单击落点' : '选择角色';
    modeText.textContent = `模式：${mode}`;
    modeText.hidden = mode === '选择角色';
    view.moveButton.disabled = !!view.watchKey || !current?.actions?.canMove || !view.actions?.move || view.busy ||
      !!view.templatePlacement || !!view.snapshot?.targetSelectorActive;
    view.moveButton.title = current?.actions?.moveReason || (current ? `移动 ${current.name}` : '先指定一位行动者');
    summary.hidden = viewedText.hidden && targetsText.hidden && modeText.hidden;
    view.stage.classList.toggle('fvtt3d-navigating', !!navigating());
  }
  function canMoveHere() {
    if (drag && !validDrag(drag)) return false;
    return !view.watchKey && !inactive() && ['full', 'off', 'masked'].includes(view.snapshot?.vision?.mode)
      && !view.nativeTokenHud?.active && !!movingActor()?.actions?.canMove && !view.busy && !view.templatePlacement &&
      !view.snapshot?.targetSelectorActive && !view.targetMode && !navigating() && !keyboardPanning &&
      (drag?.active || view.moveMode || preferences.profile === 'mouse');
  }
  let surfaceSnapshot, surfaceStamp, surfaceRevision = 0;
  function dragContext(snapshot = view.snapshot, token = movingActor()) {
    if (!snapshot || !token) return null;
    const frame = snapshot.coordinateFrame;
    const publicSurface = snapshot.environment?.geometryAllowed === true && !snapshot.environment.geometryMasked
      && ['full', 'off'].includes(snapshot.vision?.mode) ? snapshot.environment.surfaceNavigation : null;
    if (surfaceSnapshot !== snapshot) {
      const stamp = renderLayout(snapshot.environment) ? publicSurface : JSON.stringify(publicSurface);
      if (surfaceStamp !== stamp) { surfaceStamp = stamp; surfaceRevision++; }
      surfaceSnapshot = snapshot;
    }
    // Only presentation/permission boundaries belong here. Native movement
    // history, speed, effects and terrain are still remeasured on every refresh.
    // Store values, not references: native projections may be updated in place.
    return JSON.stringify([snapshot.key, snapshot.width, snapshot.depth,
      frame?.sceneX, frame?.sceneY, frame?.size, frame?.distance, frame?.baseElevation,
      view.movementAim?.tokenKey,view.movementAim?.mode,view.movementAim?.elevation,
      snapshot.vision?.mode, snapshot.visionPreview, snapshot.environment?.geometryAllowed,
      snapshot.environment?.geometryMasked, surfaceRevision, token.key, token.owner, token.controlled,
      token.actions?.canMove, token.actions?.allowedAerialModes, token.width, token.depth, token.surfaceMovement,
      view.surfaceLevelChoice]);
  }
  function submitMove(event) {
    if (!canMoveHere()) return;
    const token = movingActor(), point = view.movementPoint(event, token);
    if (!point) return;
    const movementMode = view.movementAim?.mode ?? 'ground';
    return view.perform('move', { point, movementMode, forceOverLimit: event?.shiftKey === true, append: event?.ctrlKey === true }, token);
  }
  view.setKeyboardPanning = active => { keyboardPanning = active; };

  function installTaps() {
    view.tap?.dispose(); view.rightTap?.dispose();
    view.tap = createTap(canvas, event => view.handleTap(event), {
      threshold: preferences.threshold, accept: () => !inactive() && !navigating()
    });
    view.rightTap = createTap(canvas, event => view.templatePlacement?.isSpatialCast ? view.templatePlacement.cancel() : view.handleRightTap(event), {
      button: 2, threshold: preferences.threshold,
      accept: () => !inactive() && !navigating() && (!view.templatePlacement || view.templatePlacement.isSpatialCast) && !view.targetMode
        && !view.snapshot?.targetSelectorActive && (!view.busy || view.selectionRunning)
    });
  }
  function applyPreferences() {
    updateKeyHints();
    view.controls.rotateSpeed = preferences.sensitivity * 0.5;
    view.controls.panSpeed = preferences.sensitivity;
    view.controls.zoomSpeed = preferences.sensitivity * 1.15;
    sensitivity.output.textContent = `${preferences.sensitivity.toFixed(1)}×`;
    threshold.output.textContent = `${preferences.threshold} px`;
    installTaps();
  }
  function applyKeyboardSensitivity() {
    view.cameraKeyboard?.setSensitivity(preferences.keyboardPan, preferences.keyboardTurn);
    keyboardPan.output.textContent = `${preferences.keyboardPan.toFixed(1)}×`;
    keyboardTurn.output.textContent = `${preferences.keyboardTurn.toFixed(1)}×`;
  }
  function savePreferences(event) {
    preferences = normalizePreferences({ profile: profile.value, sensitivity: sensitivity.input.value,
      keyboardPan: keyboardPan.input.value, keyboardTurn: keyboardTurn.input.value, threshold: threshold.input.value });
    try { win.localStorage.setItem(storageKey, JSON.stringify(preferences)); } catch { /* Private mode is usable without persistence. */ }
    if (event.target === keyboardPan.input || event.target === keyboardTurn.input) {
      applyKeyboardSensitivity();
      return;
    }
    cancelTaps();
    if (navigationGesture) pendingPreferences = true;
    else applyPreferences();
    updateSummary();
  }
  listen(profile, 'change', savePreferences);
  for (const { input } of [sensitivity, keyboardPan, keyboardTurn, threshold]) listen(input, 'input', savePreferences);

  function updateNavigation() {
    // Right stays a command until the pointer crosses the drag threshold.
    view.controls.mouseButtons.LEFT = space ? 2 : view.templatePlacement && alt ? 0 : null;
    view.controls.mouseButtons.MIDDLE = 0;
    view.controls.mouseButtons.RIGHT = 2;
    view.controls.enabled = !inactive();
    updateSummary();
  }
  function stopTemplateRefresh() {
    if (templateRefresh !== null) win.clearTimeout(templateRefresh);
    templateRefresh = null;
  }
  function refreshTemplateAnchor() {
    stopTemplateRefresh();
    const placement = view.templatePlacement;
    const canTrack = () => !navigating() || gesture?.middle;
    if (!placement || placement.isSpatialCast || !pointer || inactive() || !canTrack()) return;
    placement.move(pointer);
    // Native/Midi throttle at 20ms. Retry the final camera position once after
    // it settles, so releasing a camera input never leaves a stale anchor.
    templateRefresh = win.setTimeout(() => {
      templateRefresh = null;
      if (view.templatePlacement === placement && pointer && !inactive() && canTrack()) placement.move(pointer);
    }, 25);
  }
  function inside(event) {
    const r = canvas.getBoundingClientRect();
    return [event.clientX, event.clientY].every(Number.isFinite) && event.clientX >= r.left
      && event.clientY >= r.top && event.clientX < r.left + r.width && event.clientY < r.top + r.height;
  }
  function validDrag(candidate) {
    const token = view.snapshot?.tokens.find(token => token.key === candidate.tokenKey);
    return !view.watchKey && !inactive() && !view.busy && !view.templatePlacement && !view.targetMode
      && !view.snapshot?.targetSelectorActive && !navigating() && candidate.sceneKey === view.key
      && view.snapshot?.key === view.key && !!token?.actions?.canMove && !!token?.actions?.canControl
      && candidate.context === dragContext(view.snapshot, token);
  }
  function clearRuler() {
    if (!rulerOrigin) return false;
    rulerOrigin = null;
    view.movementHud?.clearRuler();
    return true;
  }
  function groundAt(event) {
    if (!event || !view.setPointerRay(event)) return null;
    const hit = view.raycaster.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0), 0), new T.Vector3());
    return hit && hit.x >= 0 && hit.z >= 0 && hit.x < view.snapshot.width && hit.z < view.snapshot.depth ? hit : null;
  }
  function updateRuler() {
    const end = groundAt(pointer), frame = view.snapshot?.coordinateFrame;
    const context = view.getContext?.();
    if (!rulerOrigin || !end || !frame || !context?.canvas?.scene?.grid ||
      !previewHeadVisible(view.snapshot, [rulerOrigin.x, rulerOrigin.z])) {
      view.movementHud?.clearRuler();
      return;
    }
    const scenePoint = p => ({ x: frame.sceneX + p.x * frame.size, y: frame.sceneY + p.z * frame.size,
      elevation: frame.baseElevation + p.y * frame.distance });
    const measurement = measureRulerSegment(context, null, scenePoint(rulerOrigin), scenePoint(end));
    view.movementHud?.setRuler({ ...measurement, fromWorld: rulerOrigin, toWorld: end,
      elevationDelta: (end.y - rulerOrigin.y) * frame.distance, masked: view.snapshot.vision.mode === 'masked' });
  }
  let previewFrame = null, latestPointer = null, previewTask = null;
  function clearDragPreview() {
    if (previewFrame !== null) win.cancelAnimationFrame(previewFrame);
    previewFrame = latestPointer = null;
    previewTask?.abort();
    previewTask = null;
    view.movementHud?.clearDragPreview();
    view.movementHud?.setThreats?.();
    view.setPreviewMovementCost?.(0);
  }
  function dragPreview(event, refresh = false) {
    if (!refresh && latestPointer && latestPointer.clientX === event.clientX && latestPointer.clientY === event.clientY &&
        latestPointer.shiftKey === event.shiftKey) return;
    latestPointer = {clientX: event.clientX, clientY: event.clientY, shiftKey: event.shiftKey};
    if (refresh && previewTask?.finished) previewTask.key = null;
    if (previewFrame !== null) return;
    previewFrame = win.requestAnimationFrame(() => {
      previewFrame = null;
      if (!drag || !validDrag(drag)) { clearDragPreview(); return; }
      if (!view.movementHud) return;
      const token = movingActor(), event = latestPointer, point = pointer && view.movementPoint(event, token);
      const frame = view.snapshot.coordinateFrame, from = view.meshes.get(token.key)?.group.position;
      if (!point || !from || !frame) { clearDragPreview(); return; }
      // Native documents retain pixels, not whole cells. Coalesce pointer
      // noise without snapping free movement, floor choice or the final click.
      const key = JSON.stringify([token.key, token.position, view.snapshot.routeRevision, event.shiftKey,
        Math.round((point[0] - token.width/2)*frame.size), Math.round((point[1] - token.depth/2)*frame.size),
        point[2], view.movementAim?.mode]);
      if (previewTask?.key === key) return;
      previewTask?.abort();
      const task = previewTask = new AbortController();
      task.key = key;
      const masked = view.snapshot.vision.mode === 'masked';
      const y = Number.isFinite(point[2]) ? (point[2] - frame.baseElevation) / frame.distance : from.y;
      const to = new T.Vector3(point[0], y, point[1]);
      const show = (preview, pending = false) => {
        const route = preview && !masked ? dragRouteVisual(preview, frame, token) : {};
        if (!masked && preview?.routeInfo?.path && view.getContext?.()?.attacks)
          drawThreats(view,token,null,{points:preview.routeInfo.path});
        else view.movementHud.setThreats?.();
        const distance = preview?.measuredDistance ?? preview?.distance ?? from.distanceTo(to) * frame.distance;
        const ownBudget = token.key === view.selectedKey && preview?.blocked !== true;
        // Distance-only adapters still drive the preview arc. An explicit
        // null cost means terrain could not be measured, so leave it neutral.
        const arc = route.cost ?? (preview?.movementCost === undefined ? preview?.measuredDistance : null);
        view.setPreviewMovementCost?.(ownBudget ? arc ?? 0 : 0);
        view.movementHud.setDragPreview({ fromWorld: from, toWorld: to, distance, pending, ...route,
          estimate: !preview || (preview.metric === 'straight' && !route.segments?.length),
          units: frame.units, tier: preview?.tier, valid: preview?.blocked !== true });
      };
      show(null, !masked);
      if (masked) { task.finished = true; return; }
      const current = () => !task.signal.aborted && drag && validDrag(drag) && view.snapshot.vision.mode !== 'masked';
      void (async () => {
        try {
          const preview = await view.actions?.previewMove?.({ sceneKey: view.key, tokenId: token.id, point,
            movementMode: view.movementAim?.mode, forceOverLimit: event.shiftKey === true, signal: task.signal });
          if (current()) show(preview);
        } catch (error) {
          if (current()) show(error?.name === 'AbortError' ? null : { blocked: true });
        } finally { task.finished = true; }
      })();
    });
  }
  function clearHover() {
    win.clearTimeout(hoverTimer);
    hoverTimer = null;
    view.tokenHover?.clear();
    attacks?.clear();
    if (view.doors) setDoorHover(view.doors, null);
    hoverHint.textContent = '';
    canvas.style.removeProperty('cursor');
  }
  function refreshHover() {
    hoverTimer = null;
    // Defer passive raycasts under a stationary pointer during a camera
    // sweep. Explicit pointer movement, targeting and rulers remain live.
    if (hoverAfter > performance.now() && pointer) { queueHover(); return; }
    if (!pointer || inactive() || gesture || navigating() || view.busy || view.templatePlacement || view.moveMode ||
      view.targetMode || view.snapshot?.targetSelectorActive || rulerOrigin || view.nativeTokenHud?.active) { clearHover(); return; }
    const key = view.pickToken(pointer), item = view.meshes.get(key);
    const pos = item?.group.position;
    const visible = pos && previewHeadVisible(view.snapshot, [pos.x, pos.z]);
    const token = visible && view.snapshot.tokens.find(candidate => candidate.key === key);
    view.tokenHover?.setHovered(token?.key, item);
    const door = !token && view.pickDoorAt?.(pointer);
    if (view.doors) setDoorHover(view.doors, door?.wallId);
    hoverHint.textContent = attacks?.hover(token) ? '' : door ? (view.isGM ? '左键开关门 · 右键上锁或解锁' : '左键与门互动') : computeHoverRangeHint({ actorToken: actor(), hoveredToken: token, coordinateFrame: view.snapshot?.coordinateFrame,
      masked: view.snapshot?.vision?.mode === 'masked' }) ?? '';
    canvas.style.cursor = token || door ? 'pointer' : '';
  }
  function queueHover() {
    if (hoverTimer === null && pointer) hoverTimer = win.setTimeout(refreshHover, 45);
  }
  function cancelGesture() {
    group.cancel();
    clearDragPreview();
    const current = gesture;
    gesture = drag = null;
    navigationGesture = false;
    cancelTaps();
    // Let OrbitControls release its document listeners/capture via the public
    // event. Never reset its private state or camera position directly.
    if (current) {
      const event = new win.Event('pointercancel', { bubbles: true });
      Object.assign(event, { pointerId: current.id, pointerType: current.type });
      canvas.dispatchEvent(event);
    }
  }
  function resetNavigation() {
    clearRuler(); clearHover();
    space = alt = false;
    pointer = null;
    stopTemplateRefresh(); cancelGesture();
    updateNavigation();
  }
  function rotateTemplate(direction) {
    if (view.templatePlacement && !view.templatePlacement.isSpatialCast && !view.busy && !navigating()) {
      view.templatePlacement.rotate({ deltaY: direction, shiftKey: false, ctrlKey: false });
      view.stage.focus();
    }
  }
  listen(win, 'keydown', event => {
    if (inactive() || !view.root.contains(doc.activeElement) || editable(event.target)) return;
    if (event.key === 'Shift' && drag?.active && latestPointer) dragPreview({ ...latestPointer, shiftKey: true });
    const plain = !event.ctrlKey && !event.altKey && !event.metaKey && !event.isComposing;
    const placement=view.templatePlacement, aim=placement?.spatialAim;
    if (plain && event.shiftKey && !placement?.isSpatialCast && aim?.canPitch &&
      doc.activeElement===view.stage && (event.code==='KeyQ' || event.code==='KeyE')) {
      event.preventDefault();event.stopImmediatePropagation();
      const pitch=Math.max(-90,Math.min(90,aim.pitch+(event.code==='KeyE'?5:-5)));
      if (placement.setSpatialAim?.({pitch})!==false) {syncCastAim();refreshTemplateAnchor();}
      return;
    }
    if (plain && view.templatePlacement?.isSpatialCast && doc.activeElement===view.stage
      && view.templatePlacement.key(event)) {
      event.preventDefault(); event.stopImmediatePropagation(); return;
    }
    if (event.code==='KeyV' && plain && !event.repeat && !event.shiftKey && !gesture && !navigating()
      && doc.activeElement===view.stage && !rulerOrigin && attacks?.swap()) {
      event.preventDefault(); event.stopImmediatePropagation(); return;
    }
    if (event.code === 'KeyR' && plain && !event.shiftKey && doc.activeElement === view.stage && !view.templatePlacement &&
      !view.busy && !gesture && !view.targetMode && !view.snapshot?.targetSelectorActive && view.snapshot?.key) {
      event.preventDefault(); event.stopImmediatePropagation();
      if (!event.repeat) {
        clearHover();
        rulerOrigin = view.meshes.get(actor()?.key)?.group.position.clone() ?? groundAt(pointer);
        if (rulerOrigin) updateRuler();
      }
      return;
    }
    if (keyboardMode === 'token' && event.code === 'Space' && plain && !event.shiftKey && !event.target?.closest?.('button, [role="button"]')
      && !view.keyboardMovementContext?.()?.flightControls) {
      event.preventDefault(); event.stopImmediatePropagation();
      if (drag || group.active) cancelGesture();
      space = true;
      cancelTaps();  updateNavigation();
    } else if (event.key === 'Alt' && view.templatePlacement) {
      event.preventDefault(); event.stopImmediatePropagation();
      alt = true; cancelTaps();  updateNavigation();
    }
  }, true);
  listen(win, 'keyup', event => {
    if (event.key === 'Shift' && drag?.active && latestPointer) dragPreview({ ...latestPointer, shiftKey: false });
    if (event.code === 'KeyR' && clearRuler()) { event.preventDefault(); return; }
    if (event.code === 'Space' && space) {
      event.preventDefault(); space = false; cancelTaps(); updateNavigation();
    } else if (event.key === 'Alt' && alt) {
      event.preventDefault(); alt = false; cancelTaps(); updateNavigation();
    }
  }, true);
  listen(view.stage, 'focusout', () => { clearRuler(); });
  listen(canvas, 'pointerdown', event => {
    attacks?.press();
    clearHover();
    // Preserve OrbitControls' existing one-/two-finger camera navigation.
    // Touch never becomes a Token drag or an implicit spell confirmation.
    if (event.pointerType === 'touch') {
      cancelTaps();  pointer = null;
      if (gesture) cancelGesture();
      if (inactive() || view.templatePlacement) event.stopImmediatePropagation();
      return;
    }
    if (gesture?.released || gesture?.id===event.pointerId) cancelGesture();
    if (gesture || inactive() || event.isPrimary === false
      || ![1, 2, 4].includes(event.buttons)) {
      cancelGesture(); event.stopImmediatePropagation(); return;
    }
    suppressContextMenu = false;
    pointer = inside(event) ? { clientX: event.clientX, clientY: event.clientY } : null;
    gesture = { id: event.pointerId, type: event.pointerType, buttons: event.buttons, middle: event.button === 1, x:event.clientX, y:event.clientY };
    view.stage.focus();
    if (event.button === 1 || space || (view.templatePlacement && (alt || event.altKey))) {
      event.preventDefault();
      if (view.templatePlacement && event.altKey) alt = true;
      navigationGesture = true;
      suppressContextMenu = event.button === 2;
      cancelTaps(); stopTemplateRefresh(); updateNavigation();
    } else if (event.button === 0 && event.buttons === 1 && !view.moveMode) {
      const key = view.pickToken(event), token = view.snapshot?.tokens.find(token => token.key === key);
      if(!key && !rulerOrigin && !navigating())group.begin(event);
      const candidate = token && { tokenKey: key, sceneKey: view.key, context: dragContext(view.snapshot, token),
        x: event.clientX, y: event.clientY, active: false };
      if (candidate && validDrag(candidate)) drag = candidate;
    }
  }, true);
  listen(doc, 'pointermove', event => {
    if (!gesture || gesture.released || gesture.id !== event.pointerId) return;
    if (event.buttons !== gesture.buttons || inactive() || (drag && !validDrag(drag))) {
      if (event.buttons & 2) suppressContextMenu = true;
      cancelGesture(); updateNavigation(); return;
    }
    pointer = inside(event) ? { clientX: event.clientX, clientY: event.clientY } : null;
    if (gesture.buttons===2 && !navigationGesture) {
      if (Math.hypot(event.clientX-gesture.x,event.clientY-gesture.y)<=preferences.threshold) {
        event.stopImmediatePropagation(); return;
      }
      navigationGesture = suppressContextMenu = true;
      cancelTaps(); stopTemplateRefresh(); updateSummary();
    }
    if(group.move(event,preferences.threshold))cancelTaps();
    if (drag) {
      drag.active ||= Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > preferences.threshold;
      if (drag.active) {
        cancelTaps();
        void view.nativeTokenHud?.close();
        dragPreview(event);
      }
    }
  }, true);
  listen(doc, 'pointerup', event => {
    if (!gesture || gesture.released || gesture.id !== event.pointerId) return;
    const current = gesture, releasedDrag = drag;
    current.released = true;
    clearDragPreview();
    pointer = inside(event) ? { clientX: event.clientX, clientY: event.clientY } : null;
    if (releasedDrag) releasedDrag.active ||= Math.hypot(event.clientX - releasedDrag.x, event.clientY - releasedDrag.y) > preferences.threshold;
    const shouldMove = releasedDrag?.active && event.button === 0 && event.buttons === 0
      && inside(event) && validDrag(releasedDrag);
    if (group.end(event,preferences.threshold) || releasedDrag?.active || navigationGesture) cancelTaps();
    if (navigationGesture && view.templatePlacement?.isSpatialCast) view.templatePlacement.lock(pointer);
    if (current.buttons===2 && view.templatePlacement && !view.templatePlacement.isSpatialCast) {
      suppressContextMenu=true;
      if (!navigationGesture && inside(event) && !event.buttons &&
          Math.hypot(event.clientX-current.x,event.clientY-current.y)<=preferences.threshold) {
        const placement=view.templatePlacement;
        queueMicrotask(()=>{if (view.templatePlacement===placement) placement.cancel();});
      }
    }
    // Keep the latch through tap and OrbitControls handlers on this release.
    queueMicrotask(() => {
      if (disposed || gesture !== current) return;
      if (shouldMove && drag === releasedDrag && validDrag(releasedDrag)) {
        void submitMove(event);
      }
      if (gesture !== current) return;
      gesture = drag = null;
      navigationGesture = false;
      if (pendingPreferences) { pendingPreferences = false; applyPreferences(); }
      updateNavigation(); refreshTemplateAnchor();
    });
  }, true);
  listen(canvas, 'pointercancel', resetNavigation);
  listen(canvas, 'lostpointercapture', () => { if (gesture && !gesture.released) resetNavigation(); });
  listen(win, 'blur', resetNavigation);
  listen(doc, 'visibilitychange', () => { if (doc.hidden) { view.actions?.cancelTravel?.(); resetNavigation(); } else updateNavigation(); });
  listen(canvas, 'pointermove', event => {
    if (event.pointerType === 'touch') { pointer = null;  return; }
    if (gesture) return;
    hoverAfter = 0;
    pointerAt = performance.now();
    pointer = { clientX: event.clientX, clientY: event.clientY };
    if (view.templatePlacement?.isSpatialCast && !event.buttons && !navigating()) {
      view.templatePlacement.move(pointer); return;
    }
    if (rulerOrigin) updateRuler(); else queueHover();
  });
  listen(canvas, 'pointerleave', () => { pointer = null; clearHover(); view.movementHud?.clearRuler(); });
  listen(view.controls, 'change', () => {
    if (view.templatePlacement) refreshTemplateAnchor();
    else if (drag?.active && latestPointer && !gesture?.released) dragPreview(latestPointer, true);
    else if (rulerOrigin) updateRuler();
    else if (pointer && !gesture && performance.now() - pointerAt > 90
      && (view.followedItem || view.cameraKeyboard?.turning || view.controls.state === 0)) {
      if (view.tokenHover?.tokenKey || hoverHint.textContent || canvas.style.cursor) clearHover();
      hoverAfter = performance.now() + 70;
      queueHover();
    }
    else queueHover();
  });
  // Suppress browser autoscroll and middle-click navigation without consuming
  // the matching pointerup needed by OrbitControls.
  listen(canvas, 'auxclick', event => { if (event.button === 1) { event.preventDefault(); event.stopImmediatePropagation(); } }, true);
  listen(canvas, 'wheel', event => {
    if (view.templatePlacement?.isSpatialCast && event.shiftKey && view.templatePlacement.rotate?.(event)) {
      event.preventDefault(); event.stopImmediatePropagation(); return;
    }
    if (view.templatePlacement && !view.templatePlacement.isSpatialCast && !alt && !event.altKey && !navigationGesture) {
      event.preventDefault(); event.stopImmediatePropagation();
      view.templatePlacement.rotate(event);
      return;
    }
    if (!inactive() && gesture?.middle && !gesture.released && view.controls.zoomDuringOrbit?.(event)) {
      event.stopImmediatePropagation();
      return;
    }
    if (!inactive()) view.cameraKeyboard?.adjustWheelHeight?.(event);
  }, { capture: true, passive: false });

  view.moveButton.onclick = () => {
    if (view.watchKey || !actor()?.actions?.canMove || view.busy || view.templatePlacement || view.snapshot?.targetSelectorActive) return;
    view.closeFloatingSettings?.();
    if (view.inputSettings) view.inputSettings.open = false;
    view.moveMode = !view.moveMode;
    view.targetMode = false;
    cancelTaps();
    view.actionNote.textContent = view.moveMode ? `移动 ${actor().name}：单击要前往的位置；Esc 取消。` : '已取消移动';
    view.refreshSelection();
    view.stage.focus();
  };

  wrap('refreshSelection', original => (...args) => { original(...args); updateSummary();group.sync(); });
  wrap('animate', original => (...args) => {
    if (inactive() && (gesture || pointer || rulerOrigin)) resetNavigation();
    else if (!inactive() && !view.controls.enabled) updateNavigation();
    original(...args);
  });
  wrap('moveToPointer', () => event => (view.moveMode || preferences.profile === 'mouse') && submitMove(event));
  wrap('handleRightTap', original => event => {
    if (inactive() || navigating() || view.templatePlacement || view.targetMode || view.snapshot?.targetSelectorActive) return;
    return original(event);
  });
  wrap('handleTap', original => event => {
    if (navigating()) return;
    return original(event);
  });
  wrap('update', original => snapshot => {
    surfaceSnapshot = undefined;
    const sceneChanged = snapshot.key !== view.key || snapshot.width !== view.snapshot?.width || snapshot.depth !== view.snapshot?.depth;
    const nextActor = snapshot.tokens.find(token => token.key === movingActor()?.key);
    if (sceneChanged || (drag && (drag.context !== dragContext(snapshot, nextActor) || !nextActor?.actions?.canControl))) cancelGesture();
    if (sceneChanged) { pointer = null; view.movementAim=null; stopTemplateRefresh();  }
    const refreshAttack = !sceneChanged && attacks?.previewing && view.tokenHover?.tokenKey && pointer;
    if (!refreshAttack && (sceneChanged || view.tokenHover?.tokenKey || hoverHint.textContent || canvas.style.cursor)) clearHover();
    if (rulerOrigin && (sceneChanged || !['masked','off','full'].includes(snapshot.vision?.mode) ||
      actor()?.key !== snapshot.tokens.find(t => t.controlled && t.owner)?.key)) clearRuler();
    original(snapshot);
    attacks?.sync();
    if (drag?.active && latestPointer && !gesture?.released) dragPreview(latestPointer, true);
    if (rulerOrigin) updateRuler(); else if (refreshAttack) refreshHover(); else queueHover();
  });
  wrap('runTemplatePreview', () => async (template, startNative, context) => {
    if (view.templatePlacement) throw new Error('已有范围模板正在放置，请先确认或取消');
    const scene = context.canvas.scene, controlsEnabled = view.controls.enabled;
    let placement, nativeResult;
    resetNavigation();
    view.cameraKeyboard?.clear();
    space = alt = navigationGesture = false;
    templateContext = context;
    const move = event => { if (!navigating() && !event.buttons) placement?.move(event); };
    const contextMenu = event => {
      event.preventDefault(); event.stopImmediatePropagation();
      // Some platforms deliver contextmenu after pointerup and modifier key-up.
      // Do not turn the end of a camera pan into a template cancellation.
      if (suppressContextMenu || gesture?.buttons===2) return;
      if (!alt && !navigationGesture && !event.altKey) placement?.cancel();
    };
    try {
      view.controls.enabled = true;
      view.moveMode = view.targetMode = false;
      view.templateTools.hidden = false;
      view.stage.classList.add('placing-template');
      view.actionNote.textContent = '单击放置范围；按住滚轮拖动或 Shift＋WASD 调整镜头；滚轮旋转范围，Alt＋滚轮缩放；目标与掷骰由 FVTT 处理。';
      placement = createPlacement({ template, validateSpatialAim: ({elevation}) => validateVolumeAnchor(template,template.activity,volumeCaster(template.activity,context),context,{elevation,force:true}), canAdjustSpatialAim: () => templateVolumesEnabled(context.game) && volumeRuntimeSupport(context).supported && (typeof template.document?.author==='string'?template.document.author:template.document?.author?.id??template.document?.user?.id??template.document?.user)===context.game.user.id && !inactive() && !view.busy && context.game.socket?.connected === true && context.canvas.ready && context.canvas.scene === scene && context.game.user.can('TEMPLATE_CREATE') && (context.game.user.isGM || template.activity?.actor?.testUserPermission?.(context.game.user, 'OWNER') === true), onSpatialAimChange: syncCastAim, toPoint: event => view.templatePoint(event, context, template),
        isCurrent: () => !inactive() && context.game.socket?.connected === true && context.canvas.ready &&
          context.canvas.scene === scene && context.game.user.can('TEMPLATE_CREATE') &&
          (context.game.user.isGM || template.activity?.actor?.testUserPermission?.(context.game.user, 'OWNER') === true),
        onError: error => { if (!view.closed) view.actionNote.textContent = error?.message ?? '范围放置未完成'; }
      });
      view.templatePlacement = placement;
      view.previewTemplate = template;
      updateNavigation();
      nativeResult = startNative();
      view.refreshSelection();
      canvas.addEventListener('pointermove', move);
      canvas.addEventListener('contextmenu', contextMenu, true);
      view.stage.focus();
      return await nativeResult;
    } finally {
      stopTemplateRefresh(); cancelGesture();
      placement?.dispose();
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('contextmenu', contextMenu, true);
      view.templatePlacement = view.previewTemplate = null;
      templateContext = null;
      view.drawTemplatePreview(null);
      space = alt = navigationGesture = false;
      cancelTaps();
      if (!view.closed) {
        updateNavigation();
        view.controls.enabled = controlsEnabled;
        view.templateTools.hidden = true;
        view.stage.classList.remove('placing-template');
        view.refreshSelection();
      }
    }
  });
  wrap('dispose', original => (...args) => {
    if (disposed) return;
    resetNavigation();
    disposed = true;
    group.dispose();view.groupSelection=null;
    attacks?.dispose();
    view.actions?.cancelTravel?.();
    for (const remove of removers) remove();
    original(...args);
  });
  applyPreferences();
  applyKeyboardSensitivity();
  updateNavigation();
  view.pauseInteractions = () => {  attacks?.pausePilot?.(); resetNavigation(); };
  // Read-only diagnostics for local integration tests and field support.
  view.interactionState = () => ({ preferences: { ...preferences }, previewVisible: false,
    preview: null, navigating: !!navigating(), templateActive: !!templateContext });
  return { clearRuler, gestureActive: () => !!(gesture || navigating() || rulerOrigin || dropping), cancelNavigation() {
    if (!space && !alt && !navigationGesture && !drag && !group.active) return false;
    resetNavigation();
    return true;
  }, setKeyboardMode(mode) {
    if (keyboardMode === mode) return updateKeyHints();
    keyboardMode = mode;
    resetNavigation();
    updateKeyHints();
  } };
}
