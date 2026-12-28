import { magicChoices, metamagicNames, sorceryOptions } from './class-magic.js';
import { abilities, readSpell, spellBlock } from './spell-activity.js';
import { canSeeToken } from './combat-reach.js';

export function availableSpell(ctx,turn,activity) {
  const spell=readSpell(ctx,turn,activity);
  if (spellBlock(ctx,turn,spell)) {
    for (const s of spell.cost.slots.filter(c=>c.selection)) {
      try {
        const alternate=readSpell(ctx,turn,activity,s.selection);
        if (!spellBlock(ctx,turn,alternate)) return alternate;
      } catch {}
    }
    for (const {key} of magicChoices(turn,spell)) {
      try {
        const alternate=readSpell(ctx,turn,activity,spell.cost.selection??spell.cost.slot,undefined,{meta:key});
        if (!spellBlock(ctx,turn,alternate)) return alternate;
      } catch {}
    }
  }
  return spell;
}

export function installCastingOptions(view,{node,tools,cancel,turn,activity,initial,redraw,change}) {
  const widgets=[], selected=[], protectedIds=new Set();
  const picked=new Set();
  let bloom;
  function insert(el) {
    widgets.push(el);tools.insertBefore(el,cancel);return el;
  }
  function choice(label,entries,value) {
    const menu=node('select','');
    menu.setAttribute('aria-label',label);
    for (const [id,text] of entries) {
      const option=node('option','',text);option.value=id;menu.append(option);
    }
    menu.value=value??'';
    menu.onchange=()=>{change();view.stage.focus();};
    return insert(menu);
  }
  const metas=initial.native?[]:magicChoices(turn,initial);
  const {pair,free}=metas.length?sorceryOptions(turn,initial.worldModern):{};
  const menu=(label,empty,waive=false)=>choice(label,[['',empty],
    ...metas.map(m=>[m.key,m.title+(!m.cost?'':waive?' · 免费':' · '+m.cost+' 点')])],initial.meta);
  const elder=metas.some(m=>m.key==='elder-champion');
  const meta=metas.length ? menu(elder?'施法方式':'超魔法',elder?'通常动作':'不使用超魔',free):null;
  const channel=initial.channelOption && choice('超限导能',[['','正常伤害'],['max',initial.channelOption]]);
  const second=pair ? menu('第二项超魔法','不叠加超魔'):null;
  if (second) {second.value='';second.hidden=!meta.value;}
  const hex=initial.hex && choice('诅咒属性',Object.entries(abilities).map(([k,v])=>[k,'诅咒'+v]),initial.hex);
  const push=(initial.repel!=null || initial.grasp!=null) && choice('魔能爆 · 位移',[['','不推拉'],
    ...(initial.repel!=null?[['push','斥力 · 击退 10 尺']]:[]),
    ...(initial.grasp!=null?[['pull','哈达之握 · 首次命中拉近 10 尺']]:[])]);
  const lance=initial.lance!=null && choice('惰性魔枪',[['','不减速'],['slow','首次命中减速 10 尺']]);
  const protect=initial.sculpt || metas.some(m=>m.key==='careful-spell');
  const control=protect && choice('范围保护',[['auto','自动保护友方'],['pick','保护已指定目标'],['none','不保护']],'auto');
  const reset=node('button','','撤销一束');
  if (initial.shots || initial.count || metas.some(m=>['heightened-spell','twinned-spell'].includes(m.key)) || ['fly','jump','longstrider'].includes(initial.id)) {
    reset.type='button';reset.hidden=true;
    reset.onclick=()=>{selected.pop();redraw();view.stage.focus();};
    insert(reset);
  }
  function read(ctx,live,slot) {
    if (second) {
      second.hidden=!meta.value;
      const same=value=>value && value.split('/')[0]===meta.value.split('/')[0];
      if (!meta.value || same(second.value)) second.value='';
      for (const opt of second.options) opt.disabled=!!same(opt.value);
    }
    return readSpell(ctx,live,activity,slot,undefined,{meta:[meta?.value,second?.value].filter(Boolean).join('+'),
      hex:hex?.value,repel:push?.value==='push',grasp:push?.value==='pull',lance:lance?.value==='slow',
      overchannel:channel?.value==='max'});
  }
  return {
    read,
    refresh(spell) {
      if (channel && spell.channelOption) channel.options[1].textContent=spell.channelOption;
      if (control) control.hidden=!spell.sculpt && !spell.careful;
      reset.hidden=!selected.length;
      reset.textContent=spell.heightened?'取消升阶目标':spell.shots?'撤销一束':'撤销一个';
    },
    reset(){selected.length=0;protectedIds.clear();picked.clear();bloom=undefined;},
    select(p,spell) {
      const heighten=spell.heightened && spell.shape.kind!=='token';
      if (spell.selective && p?.shiftKey && (!heighten || p.ctrlKey)) {
        const key=view.pickToken(p,{bodyOnly:true});
        const id=view.snapshot.tokens.find(t=>t.key===key)?.id;
        const t=id && view.getContext().canvas.tokens.get(id);
        if (canSeeToken(t)) {
          const side=turn.source.document.disposition;
          if (Math.abs(side)===1 && t.document.disposition===-side) {
            if (!picked.delete(id)) picked.add(id);
          } else if (spell.bloom && (t===turn.source || t.document.disposition===side)) bloom=bloom===id?undefined:id;
          redraw();
        }
        return true;
      }
      if (!p?.shiftKey || !(heighten || spell.shots>1 || spell.count>1)) return false;
      const key=view.pickToken(p,{bodyOnly:true});
      const t=view.snapshot.tokens.find(t=>t.key===key);
      const token=t && view.getContext().canvas.tokens.get(t.id);
      if (canSeeToken(token)) {
        if (heighten) selected.splice(0,selected.length,t.id);
        else if (spell.count && selected.includes(t.id)) selected.splice(selected.indexOf(t.id),1);
        else if (selected.length<(spell.shots??spell.count)-1) selected.push(t.id);
        else view.actionNote.textContent='左键分配最后一个目标并施放，或先撤销一次选择';
        redraw();
      }
      return true;
    },
    adjust(aim,spell) {
      if (spell.selective) {
        if (picked.size) aim.pick=[...picked];
        if (bloom) aim.bloom=bloom;
      }
      if (spell.heightened) aim.heightened=selected[0];
      if (spell.shots) aim.split=[...selected,...Array(spell.shots-selected.length).fill(aim.target)];
      else if (spell.count) aim.split=[...new Set([...selected,aim.target])];
    },
    protect(plan) {
      const {spell}=plan, limit=Math.max(spell.sculpt??0,spell.careful??0);
      if (!limit || plan.reason || control.value==='none') return;
      protectedIds.clear();
      const marked=view.getContext().game.user.targets;
      for (const e of plan.targets) {
        if (protectedIds.size>=limit) break;
        if (e.bloom || e.heightened || e.token===turn.source || (control.value==='auto'? e.side!=='友方':!marked?.has(e.token))) continue;
        e.protected=true;
        protectedIds.add(e.token.id);
      }
      plan.protect=[...protectedIds];
      plan.wards=plan.targets.filter(e=>e.protected).map(e=>e.body);
    },
    block(busy){for (const el of widgets) el.disabled=busy;},
    dispose(){for (const el of widgets) el.remove();}
  };
}
export function optionText(s) {
  return [s.meta && (s.metaLabel ?? metamagicNames[s.meta])+(s.pool?' −'+s.pool.cost+' 术法点':''),
    s.apotheosis && '奥术化身 · 首项免费',s.sorcery && '天生魔力',s.archdruid && '大德鲁伊',s.overchannel?.label,
    s.shots>1 && s.shots+' 段',s.count>1 && '最多 '+s.count+' 人',s.repel && '命中击退',
    s.grasp && '首次命中拉近',s.lance && '首次命中减速'].filter(Boolean);
}
