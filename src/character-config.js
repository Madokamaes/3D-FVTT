import { CHARACTER_LIBRARY } from './character-library.js';

const MODULE_ID = 'fvtt-browser-3d';
const FIELD_NAME = `flags.${MODULE_ID}.modelId`;
const MARKER = '[data-fvtt3d-character-choice]';

// Only add a regular field to Foundry's own form. Foundry validates and saves
// it through TokenConfig / PrototypeTokenConfig, including current permission
// checks. No click/change handler calls update, setFlag, Actor or Scene.create.
export function renderCharacterChoice(app, html, game) {
  const root = html?.querySelector ? html : html?.[0];
  if (!root?.querySelector) return false;
  const prior = root.querySelector(MARKER);
  let allowed = false;
  try {
    const document = app.isPrototype === true ? app.actor : app.document;
    allowed = !!game?.user && game.user.can?.('TOKEN_CONFIGURE') === true
      && app.isVisible !== false && app.isEditable !== false
      && document?.canUserModify?.(game.user, 'update') === true;
  } catch { /* Native permission not available: omit the field. */ }
  if (!allowed) { prior?.remove(); return false; }
  if (prior) return true;
  const form = root.matches?.('form') ? root : root.querySelector('form');
  // V13 sets data-application-part on the actual content part. A navigation
  // button also has data-tab=appearance, so never select by that alone.
  const parent = root.querySelector('[data-application-part="appearance"]')
    ?? root.querySelector('.tab[data-tab="appearance"]') ?? form;
  if (!parent || !form || !form.contains(parent)) return false;
  const dom = root.ownerDocument;
  const group = dom.createElement('div'); group.className = 'form-group';
  group.dataset.fvtt3dCharacterChoice = '';
  const label = dom.createElement('label'); label.textContent = '三维人物外观';
  const fields = dom.createElement('div'); fields.className = 'form-fields';
  const select = dom.createElement('select'); select.name = FIELD_NAME;
  select.setAttribute('aria-label', label.textContent);
  const current = app.token?.flags?.[MODULE_ID]?.modelId ?? app.document?.flags?.[MODULE_ID]?.modelId ?? '';
  const choices = [{ id: '', label: '沿用自定义模型或棋子图像' },
    { id: 'none', label: '关闭三维人物模型' }, ...CHARACTER_LIBRARY];
  // Preserve unknown saved values when the user edits an unrelated native field.
  if (typeof current === 'string' && !choices.some(choice => choice.id === current)) {
    choices.push({ id: current, label: '未识别的旧选择（保留）' });
  }
  for (const choice of choices) {
    const option = dom.createElement('option'); option.value = choice.id; option.textContent = choice.label;
    select.append(option);
  }
  select.value = typeof current === 'string' ? current : '';
  fields.append(select);
  const hint = dom.createElement('p'); hint.className = 'hint';
  hint.textContent = '随本窗口原生保存。仅改变外观；原型选择用于以后新放置的棋子。';
  group.append(label, fields, hint); parent.append(group);
  return true;
}

export function installCharacterConfig({ hooks, getGame }) {
  for (const event of ['renderTokenConfig', 'renderPrototypeTokenConfig']) {
    hooks.on(event, (app, html) => renderCharacterChoice(app, html, getGame()));
  }
}
