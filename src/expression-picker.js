import { sceneKey } from './actions.js';
import { MODULE_ID } from './scene.js';
import { EXPRESSIONS, expressionId } from './expression-presets.js';
import { STAFF } from './alice-motion.js';

export function canOpenExpressionPicker(context) {
  try {
    const {game,canvas}=context ?? {};
    const user=game?.user;
    if (!user || game.socket?.connected === false || canvas?.ready === false) return false;
    return user.isGM === true ? user.can?.('TOKEN_CONFIGURE') === true : !!user.id;
  } catch { return false; }
}

function target(ctx,selection) {
  const scene=sceneKey(ctx);
  if (!scene || !canOpenExpressionPicker(ctx) || !selection?.face || !selection.key?.startsWith(scene+'/')) return null;
  const token=ctx.canvas.scene.tokens.get(selection.key.slice(scene.length+1));
  const flags=token?.flags?.[MODULE_ID];
  if (flags?.modelId ? flags.modelId !== 'alice' : flags?.model?.sha256?.toLowerCase?.() !== STAFF) return null;
  try {
    const user=ctx.game.user;
    if (!user.isGM) {
      const controlled=ctx.canvas.tokens?.controlled;
      if (token.hidden || token.isSecret || token.actor?.testUserPermission?.(user,'OWNER') !== true
        || controlled?.length !== 1 || controlled[0].document !== token || controlled[0].isPreview
        || controlled[0].visible !== true || controlled[0].isVisible !== true) return null;
    }
    return token.canUserModify(user,'update')===true ? token : null;
  }
  catch { return null; }
}

// Reuse the panel and card styling. Only the selected Token's expression flag
// can be written here. Previewing is entirely local to its cloned skeleton.
export function createExpressionPicker(stage,{getContext,getSelection,onApplied,onClose}) {
  const doc=stage.ownerDocument;
  const el=(tag,part,text='')=>{
    const node=doc.createElement(tag);
    if (part) node.className='fvtt3d-model-'+part;
    if (tag==='button') node.type='button';
    node.textContent=text;
    return node;
  };
  const panel=el('section','picker'), head=el('div','picker-head'), closeButton=el('button','picker-close','×');
  panel.hidden=true;
  panel.setAttribute('aria-label','切换表情');
  closeButton.setAttribute('aria-label','关闭表情选择器');
  head.append(el('h3','','切换表情'),closeButton);
  const grid=el('div','picker-grid'), status=el('div','picker-foot');
  status.setAttribute('role','status');
  panel.append(head,grid,status);
  stage.append(panel);
  let disposed=false, busy=false, scene=null, preview=null, shown=null, opener=null;
  const cards=new Map();
  function clearPreview() {
    if (preview) preview.preview=null;
    preview=null;
  }
  function close() {
    if (panel.hidden) return false;
    clearPreview();
    panel.hidden=true;
    shown=null;
    scene=null;
    if (panel.contains(doc.activeElement)) (opener?.isConnected?opener:stage).focus();
    opener=null;
    onClose?.();
    return true;
  }
  function refresh() {
    if (disposed || panel.hidden) return;
    const ctx=getContext();
    if (!canOpenExpressionPicker(ctx) || !scene || sceneKey(ctx)!==scene) {close();return;}
    const selection=getSelection();
    shown=target(ctx,selection);
    if (!shown || preview!==selection.face) clearPreview();
    const preset=expressionId(shown?.flags?.[MODULE_ID]?.expression);
    grid.hidden=!shown;
    grid.style.display=shown?'':'none';
    for (const [id,card] of cards) {
      card.disabled=busy || !shown;
      card.classList.toggle('selected',id===preset);
      card.setAttribute('aria-pressed',String(id===preset));
    }
    const text=!selection?'请先选中一枚棋子。':selection.loading?'正在加载模型…'
      :!selection.face?'此模型暂不支持切换表情。':!shown?'无法修改这枚棋子。':busy?'正在保存…'
      :'悬停预览，点击保存。施法期间自动使用认真表情。';
    if (status.textContent!==text) status.textContent=text;
  }
  async function choose(id) {
    if (disposed || busy || panel.hidden || !shown || !Object.hasOwn(EXPRESSIONS,id)) return;
    const ctx=getContext(), token=target(ctx,getSelection());
    if (!token || token!==shown || sceneKey(ctx)!==scene) {refresh();return;}
    const initialScene=scene;
    busy=true;
    clearPreview();
    refresh();
    try {
      const current=token.flags[MODULE_ID].expression;
      if (id==='neutral') {
        if (current!=null) await token.unsetFlag(MODULE_ID,'expression');
      } else if (current!==id) await token.setFlag(MODULE_ID,'expression',id);
      if (!disposed && sceneKey(getContext())===initialScene) onApplied?.('表情已设为「'+EXPRESSIONS[id][0]+'」');
    } catch {
      if (!disposed && sceneKey(getContext())===initialScene) onApplied?.('表情保存失败，请检查棋子权限和连接。');
    } finally { busy=false;refresh(); }
  }
  for (const [id,[label,icon]] of Object.entries(EXPRESSIONS)) {
    const card=el('button','card'), badge=el('span','card-badge'), glyph=el('i');
    card.dataset.expression=id;
    glyph.className='fa-solid fa-'+icon;
    badge.setAttribute('aria-hidden','true');
    badge.append(glyph);
    card.append(badge,el('span','card-title',label));
    card.addEventListener('pointerenter',()=>{
      if (disposed || busy || panel.hidden || !shown) return;
      const selection=getSelection(), ctx=getContext();
      if (target(ctx,selection)!==shown || sceneKey(ctx)!==scene) {refresh();return;}
      clearPreview();
      preview=selection.face;
      preview.preview=id;
    });
    card.addEventListener('pointerleave',clearPreview);
    card.onclick=()=>choose(id);
    cards.set(id,card);
    grid.append(card);
  }
  closeButton.onclick=close;
  panel.onkeydown=event=>{if (event.key==='Enter' || event.key===' ') event.stopPropagation();};
  function open() {
    if (disposed) return false;
    const ctx=getContext();
    if (!canOpenExpressionPicker(ctx) || !sceneKey(ctx)) {close();return false;}
    if (!panel.hidden) return true;
    opener=doc.activeElement;
    scene=sceneKey(ctx);
    panel.hidden=false;
    refresh();
    closeButton.focus();
    return !panel.hidden;
  }
  return {open,close,refresh,toggle:()=>panel.hidden?open():(close(),false),
    get isOpen(){return !panel.hidden;},
    dispose(){disposed=true;close();panel.remove();}
  };
}
