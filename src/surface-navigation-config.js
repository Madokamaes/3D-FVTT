import { SURFACE_FLAG } from './surface-navigation.js';

// Ordinary fields in native forms. Native submit performs permission checks and
// persistence; rendering never updates a Scene, Token or existing world.
export function renderSurfaceConfig(app, html, game, { scene = false } = {}) {
  const root = html?.querySelector ? html : html?.[0], document = app.document ?? app.token;
  const marker = scene ? 'fvtt3dSurfaceScene' : 'fvtt3dSurfaceToken';
  const selector = scene ? '[data-fvtt3d-surface-scene]' : '[data-fvtt3d-surface-token]';
  if (!root?.querySelector) return false;
  const prior = root.querySelector(selector);
  let allowed = false;
  try { allowed = game?.user?.isGM === true && app.isEditable !== false && document?.canUserModify?.(game.user, 'update') === true; } catch {}
  const navigation = document?.flags?.[SURFACE_FLAG]?.surfaceNavigation;
  if (!allowed || (scene && !navigation)) { prior?.remove(); return false; }
  if (prior) return true;
  const form = root.matches?.('form') ? root : root.querySelector('form');
  const parent = (scene ? root.querySelector('[data-application-part="basics"]') : root.querySelector('[data-application-part="character"]')) ?? form;
  if (!form || !parent || !form.contains(parent)) return false;
  const dom = root.ownerDocument, group = dom.createElement('div'); group.className = 'form-group'; group.dataset[marker] = '';
  const label = dom.createElement('label'), fields = dom.createElement('div'); fields.className = 'form-fields';
  const hint = dom.createElement('p'); hint.className = 'hint';
  if (scene) {
    label.textContent = navigation.version === 2 ? '多楼层地形导航' : '单站立面地形导航';
    const input = dom.createElement('input'); input.type = 'checkbox'; input.name = `flags.${SURFACE_FLAG}.surfaceNavigation.enabled`;
    input.checked = navigation.enabled === true; fields.append(input);
    hint.textContent = '用于已标注站立面与楼梯／梯子数据的方格地图，支持同一 XY 的多楼层。不会自动推断屋顶或移动现有棋子。';
  } else {
    label.textContent = '三维地形高程';
    const select = dom.createElement('select'); select.name = `flags.${SURFACE_FLAG}.surfaceMode`;
    const current = document?.flags?.[SURFACE_FLAG]?.surfaceMode ?? 'auto';
    const choices = [['auto', '跟随已标注站立面'], ['free', '自由高程（飞行／手动高度）']];
    if (!choices.some(([value]) => value === current)) choices.push([current, '保留已有选择']);
    for (const [value, text] of choices) { const option = dom.createElement('option'); option.value = value; option.textContent = text; select.append(option); }
    select.value = current; fields.append(select);
    hint.textContent = '只在已启用地形导航的场景生效。普通移动保持当前楼层，换层经过楼梯／梯子；原生飞行／传送及手动高程保留。';
  }
  group.append(label, fields, hint); parent.append(group); return true;
}

export function installSurfaceConfig({ hooks, getGame }) {
  hooks.on('renderSceneConfig', (app, html) => renderSurfaceConfig(app, html, getGame(), { scene: true }));
  hooks.on('renderTokenConfig', (app, html) => renderSurfaceConfig(app, html, getGame()));
}
