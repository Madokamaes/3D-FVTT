import { gameRules } from '../combat-rulings.js';
// A fixed zone can expire on damage dealt or on attempts, including
// successful saves. Always derive the cap from the GM's paid slot.
export function zoneBudget(profile,level) {
  if (profile.prism) return {prism:true,title:'虹光法墙',exemptions:true,limit:1};
  const rule=profile.construct;
  if (!rule) return;
  const limit=rule.limit+(rule.perLevel??0)*(level-profile.card.level);
  if (!Number.isSafeInteger(limit) || limit<rule.limit) throw Error('无法核对固定区域的施法等级');
  return {...rule,limit};
}

export async function chooseExemptions(ctx,rule,source) {
  const candidates=ctx.canvas.tokens.placeables.filter(t=>!t.isPreview && t.document.parent===ctx.canvas.scene &&
    t.document.actor && !t.document.actor.statuses?.has('dead'));
  if (source && gameRules(ctx)) {
    const side=source.document.disposition;
    return candidates.filter(t=>t===source || [1,-1].includes(side) && t.document.disposition===side &&
      !t.document.hidden && !t.document.isSecret).map(t=>t.id);
  }
  const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const form=candidates.map((t,i)=>'<label><input type="checkbox" name="avoid" value="'+i+'"> '+
    escape(t.document.name)+' · '+escape(t.id)+'</label><br>').join('');
  const selected=await globalThis.foundry?.applications?.api?.DialogV2?.prompt?.({
    window:{title:rule.title+(rule.prism?' · 受保护者':' · '+rule.limit+' 发')},rejectClose:false,
    content:(rule.prism?'<p>请按施法者指定勾选不受影响者。施法者自身自动免疫。</p>':
      '<p>请确认地面落点并勾选豁免警戒的生物。未选中的施法者和同伴也会触发。</p>')+form,
    ok:{label:'按名单布设',callback:(_,button)=>Array.from(button.form.querySelectorAll('input[name=avoid]:checked'),
      input=>candidates[Number(input.value)])}
  });
  if (!Array.isArray(selected) || selected.some(t=>!candidates.includes(t) || ctx.canvas.tokens.get(t.id)!==t))
    throw Error('未确认警戒名单，未消耗动作与环位');
  return selected.map(t=>t.id);
}

export function zoneCost(rule,rows) {
  return rule.perAttempt ? rows.length : rows.reduce((n,r)=>n+(r.amount??0),0);
}
