import { createMistyStepNotice } from './misty-step-picker.js';

/** Local presentation only; it never authorizes a move or inspects occupancy. */
export function createDimensionDoorNotice({ document: doc = globalThis.document, getContext, getView,
  token, onPreview, onPick, onCancel = () => {}, onError = () => {}, picker = createMistyStepNotice } = {}) {
  const panel = doc.createElement('section');
  panel.className = 'fvtt3d-dimension-door-options';
  const title = doc.createElement('strong'); title.textContent = '任意门：落点意向（由 GM 最终裁定）'; panel.append(title);
  const field = (label, node) => { const row = doc.createElement('label'); row.append(doc.createTextNode(label), node); panel.append(row); return node; };
  const elevation = field('落点高程（场景单位）：', doc.createElement('input'));
  elevation.type = 'number'; elevation.step = 'any'; elevation.value = String(token.elevation);
  const companion = field('自愿同行者：', doc.createElement('select'));
  const none = doc.createElement('option'); none.value = ''; none.textContent = '无'; companion.append(none);
  const context = getContext();
  const companions = new Map();
  for (const other of context.canvas.scene.tokens.values()) {
    if (other === token || (!context.game.user.isGM && (other.hidden || other.object?.isVisible !== true || other.object?.visible !== true))) continue;
    companions.set(other.id, other); const option = doc.createElement('option'); option.value = other.id;
    option.textContent = other.name ?? other.id; companion.append(option);
  }
  const willing = field('已与同行者确认自愿：', doc.createElement('input')); willing.type = 'checkbox';
  const help = doc.createElement('p'); help.textContent = '最多 500 尺，计入高差；不要求视线。先选择施法者落点，再选择同行者独立落点。仅列出可见棋子；同行者实际自愿、体型与移动权限由 GM 核对。'; panel.append(help);
  doc.body.append(panel);
  let child, disposed = false, casterPoint = null;
  const options = () => ({ companion: companions.get(companion.value) ?? null, willing: willing.checked });
  function dispose() { if (disposed) return; disposed = true; child?.dispose(); panel.remove(); }
  function begin(selectedToken) {
    child = picker({ document: doc, getContext, getView, token: selectedToken,
      elevation: selectedToken.elevation, getElevation: () => Number(elevation.value), autoStart: true,
      planeOnly: true, spellName: '任意门', readyText: '任意门已施放，请选择落点。',
      pickingText: `左键单击地图选择${casterPoint ? '同行者' : '施法者'}落点；右键或 Esc 返回此提示。`,
      hintText: '500 尺内，可指定不可见位置；预览不检查隐藏占用。GM 将核对规则与落点。',
      onError, onCancel: detail => { dispose(); onCancel(detail); },
      onPreview: point => onPreview(casterPoint ?? point, { ...options(), companionPoint: casterPoint ? point : null, selectingCompanion: !!casterPoint }),
      onPick: async point => {
        const selected = options();
        if (selected.companion && !selected.willing) return { ok: false, message: '请先明确确认同行者自愿。' };
        if (selected.companion && !casterPoint) {
          casterPoint = point; companion.disabled = willing.disabled = true;
          help.textContent = '施法者落点已选。现在选择同行者落点（可调整高程）。';
          queueMicrotask(() => { child?.dispose(); if (!disposed) begin(selected.companion); });
          return { ok: true };
        }
        const result = await onPick(casterPoint ?? point, { ...selected, companionPoint: casterPoint ? point : null });
        if (result?.ok) dispose();
        return result;
      }
    });
  }
  begin(token);
  return { dispose, setMessage: value => child?.setMessage(value) };
}

/** GM must explicitly choose the rules and adjudication; no preselected approval. */
export function reviewDimensionDoor({ document: doc = globalThis.document, request, onDecision, onCancel = () => {} }) {
  const panel = doc.createElement('section'); panel.className = 'fvtt3d-dimension-door-review';
  const text = doc.createElement('p');
  text.textContent = `任意门 GM 核对：${request.casterName}。施法者落点 ${request.point.x}, ${request.point.y}, 高程 ${request.point.elevation}。${request.companionPoint ? `同行者 ${request.companionName ?? ""} 落点 ${request.companionPoint.x}, ${request.companionPoint.y}, 高程 ${request.companionPoint.elevation}。` : '无同行者。'} 请核对原生施法消息、消耗、自愿与落点空间；助手未读取隐藏占用。`;
  const link = doc.createElement('button'); link.textContent = `查看原生施法消息 ${request.message ?? ''}`; link.type = 'button'; link.addEventListener('click', () => request.showNative?.());
  const rules = doc.createElement('select');
  for (const [value, label] of [['', '请选择规则版本'], ['2014', '2014'], ['2024', '2024']]) { const o = doc.createElement('option'); o.value = value; o.textContent = label; rules.append(o); }
  if (['2014', '2024'].includes(request.rulesVersion)) rules.value = request.rulesVersion;
  const consent = doc.createElement('input'); consent.type = 'checkbox';
  const consentLabel = doc.createElement('label'); consentLabel.append(consent, doc.createTextNode('我已核对这次原生施法已完成；同行者（若有）明确自愿。'));
  const status = doc.createElement('p');
  panel.append(text, link, rules, consentLabel, status);
  let pending = false;
  const dispose = () => panel.remove();
  for (const [value, label] of [['clear', '落点可用：确认传送'], ['blocked', '空间受阻：标记失败'], ['cancel', '拒绝并结束本次请求']]) {
    const b = doc.createElement('button'); b.type = 'button'; b.textContent = label;
    b.addEventListener('click', async () => {
      if (pending) return;
      if (value === 'cancel') { pending = true; try { await onCancel(); dispose(); } catch(error) { status.textContent = error.message; } finally { pending = false; } return; }
      if (!rules.value || !consent.checked) { status.textContent = '请选规则版本并确认原生施法与自愿。'; return; }
      pending = true;
      try { const result = await onDecision({ rulesVersion: rules.value, willing: true, adjudication: value }); status.textContent = result.message; if (result.terminal) dispose(); }
      catch (error) { status.textContent = error.message; } finally { pending = false; }
    }); panel.append(b);
  }
  doc.body.append(panel); return { dispose };
}
