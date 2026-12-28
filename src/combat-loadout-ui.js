import { applyLoadout, groups, loadoutChange, loadoutStamp, readLoadout } from './combat-loadout.js';

const dialogs = () => globalThis.foundry.applications.api.DialogV2;
const groupName = {melee:'近战',ranged:'远程'};
const hands = ['main','off'];
const handName = {main:'主手',off:'副手'};
const checked = b => b ? ' checked' : '';
const stale = () => { throw Error('人物、装备或回合已变化，请重新打开武器组'); };

export async function editLoadout(actor, active, inCombat) {
  const { list, data } = readLoadout(actor,{edit:true});
  const read = form => Object.fromEntries([['active',form.elements.active.value],
    ...groups.map(g => [g,Object.fromEntries(hands.map(h => [h,form.elements[g+h].value]))])]);
  return dialogs().prompt({
    window:{title:'准备武器组'}, position:{width:510}, rejectClose:false,
    content:`<div class="fvtt3d-gear-editor">
      <p>选中要手持的一组。另一组放在背包里，可在自己回合切换。</p>
      ${groups.map(g => `<fieldset><legend><label><input type="radio" name="active" value="${g}"${checked(g===active)}>${groupName[g]}</label></legend>
        ${hands.map(h=>`<label>${handName[h]}<select name="${g+h}"></select></label>`).join('')}</fieldset>`).join('')}
      <p data-note></p><small>两用武器可选择单双手。双持仍需满足轻型或专长要求。特殊能力保留角色卡入口。</small>
    </div>`,
    render:(_,dialog) => {
      const el = dialog.element.querySelector('.fvtt3d-gear-editor'), form = el.closest('form');
      for (const g of groups) for (const h of hands) {
        const select = form.elements[g+h];
        const add = (value,label) => {
          const option = el.ownerDocument.createElement('option');
          option.value=value; option.textContent=label; select.append(option);
        };
        add('','空手');
        for (const w of list) {
          if (!w.natural && (w.shield ? h==='off' : w.group===g && !(h==='off' && w.two)))
            add(w.key,w.label);
        }
        select.value=data[g][h];
      }
      function refresh() {
        for (const g of groups) {
          const main=list.find(w=>w.key===form.elements[g+'main'].value);
          const off=form.elements[g+'off'];
          off.disabled=!!main?.two;
          for (const option of off.options) {
            const other=list.find(w=>w.key===option.value);
            option.disabled=!!other && (other.item===main?.item || !main && !other.shield);
          }
          if (off.disabled || off.selectedOptions[0]?.disabled) off.value='';
        }
        const next = loadoutChange(actor,read(form)), labels=[];
        if (next.removed.length) labels.push('收起 ' + next.removed.map(i=>i.name).join('、'));
        const shieldAC = next.off?.shield && next.off.item.system.armor?.value;
        if (shieldAC > 0) labels.push('盾牌基础 AC +' + shieldAC + '，总 AC 以角色卡为准');
        if (next.cost) labels.push(inCombat ? '每次穿脱盾牌消耗一个动作' : '盾牌 AC 随原生装备更新');
        el.querySelector('[data-note]').textContent=labels.join(' · ') || '保存后只装备选中的一组';
      }
      el.onchange=refresh;
      refresh();
    },
    ok:{label:'保存并装备',callback:(_,button)=>read(button.form)}
  });
}

export async function equipGroup(state, group, current, edit = false) {
  const { ctx, actor, turn } = state, before = loadoutStamp(actor);
  const loadout = readLoadout(actor), inCombat=!!turn;
  const data = edit || !loadout.data[group].main && !loadout.data[group].off
    ? await editLoadout(actor,group,inCombat) : { ...loadout.data, active:group };
  if (!data) return;
  const check = () => {
    const live = current();
    if (live?.actor !== actor || live.key !== state.key || live.turn?.stamp !== turn?.stamp
      || live.turn?.previous?.id !== turn?.previous?.id || live.ctx.game.paused
      || !live.ctx.game.socket.connected || !live.ctx.game.user.isGM && !actor.testUserPermission(live.ctx.game.user,'OWNER')) stale();
  };
  check();
  if (before !== loadoutStamp(actor)) stale();
  const next = loadoutChange(actor,data);
  if (inCombat && next.cost && (turn.action || next.cost>1))
    throw Error(next.cost>1 ? '换盾需要先卸下原来的盾，再用另一个动作穿戴新盾' : '穿脱盾牌需要一个尚未使用的动作');
  if (next.cost || loadout.conflict && next.removed.length && !edit) {
    const ok=await dialogs().confirm({window:{title:'确认变更装备'},
      content:'<p>将更新角色卡的实际装备，盾牌 AC 和装备效果会随之变化。</p>'
        + (inCombat && next.cost ? '<p>这次穿脱盾牌会消耗本回合的动作。</p>' : ''),
      yes:{label:'确认装备'},no:{label:'取消'}});
    if (!ok) return;
  }
  check();
  if (before !== loadoutStamp(actor)) stale();
  if (turn) return ctx.attacks.submit({ kind:'gear',turn:turn.stamp,previous:turn.previous?.id ?? '',
    before,data,confirmShield:next.cost===1 });
  await applyLoadout(actor,next,check);
  return '已保存武器组';
}

export async function correctResources(turn, attacks) {
  const values = await dialogs().prompt({
    window: { title: 'GM 校正战斗资源' },
    content: `<div class="fvtt3d-gear-editor"><p>请先核对聊天、生命、法术位和效果。保存将解除待核对状态，不会重掷或改动角色卡。</p>
      <label>每个攻击动作可攻击 <input name="limit" type="number" min="1" max="20" value="${turn.limit}"></label>
      <label>本回合已用 <input name="used" type="number" min="0" max="20" value="${turn.used}"></label>
      <label><input type="checkbox" name="action"${checked(turn.action && turn.action!=='attack')}>已使用其他动作</label>
      <label><input type="checkbox" name="bonus"${checked(turn.bonus)}>已用附赠动作</label>
      <label><input type="checkbox" name="slot"${checked(!!turn.record?.slotTurn)}>本回合已消耗法术位施法</label>
      <label><input type="checkbox" name="leveled"${checked(turn.record?.leveled)}>本回合已用动作施放有环法术或用反应施法</label>
      <label><input type="checkbox" name="bonusSpell"${checked(turn.record?.bonusSpell)}>附赠动作施法</label>
      <label><input type="checkbox" name="reacted"${checked(turn.reacted)}>已用反应</label>
      <label><input type="checkbox" name="stopped"${checked(turn.record?.stopped)}>本回合不可继续移动</label></div>`,
    ok: { label: '保存校正', callback: (_,button) => {
      const f=button.form.elements;
      return [f.limit.valueAsNumber,f.used.valueAsNumber,{action:f.action.checked,bonus:f.bonus.checked,
        slot:f.slot.checked,leveled:f.leveled.checked,bonusSpell:f.bonusSpell.checked,
        reacted:f.reacted.checked,stopped:f.stopped.checked}];
    } }, rejectClose: false
  });
  if (values) await attacks.correct(turn,...values);
}

// The two rows of the strip share a single native state. Buttons are stable
// DOM nodes, so frequent Token refreshes don't reset focus or open menus.
export function gearButtons(node, onGroup) {
  const slots = node('div','fvtt3d-gear-slots'), buttons=[];
  for (const g of groups) {
    const group=node('div','fvtt3d-gear-group');
    group.dataset.group=g;
    group.append(node('b','',groupName[g]));
    for (const h of hands) {
      const button=node('button','fvtt3d-hand'), icon=node('img',''), label=node('span','');
      icon.alt=''; button.type='button';
      button.append(icon,label);
      button.onclick=()=>onGroup(g,h);
      buttons.push({button,icon,label,g,h});
      group.append(button);
    }
    slots.append(group);
  }
  return { slots, update(loadout,selected,locked) {
    for (const {button,icon,label,g,h} of buttons) {
      const pair=loadout.slots[g], w=pair[h], shared=h==='off' && pair.main?.two;
      const title=shared?'双手占用':w?.item.name ?? '空';
      const active=g===loadout.data.active && !loadout.conflict;
      const armed=active && w && (w.key===selected || w.key+'/offhand'===selected);
      const image=w?.item.img;
      if (image && image!==icon.getAttribute('src')) icon.src=image;
      if (!image) icon.removeAttribute('src');
      icon.hidden=!image;
      label.textContent=shared?'双手':w?.shield?'盾':handName[h];
      button.disabled=locked || !!shared;
      button.parentElement.dataset.active=String(active);
      button.setAttribute('aria-pressed',String(!!armed));
      button.title=groupName[g]+' · '+handName[h]+' · '+title+(active && armed?' · 再点改为仅选择':'');
      button.setAttribute('aria-label',button.title);
    }
  }};
}
