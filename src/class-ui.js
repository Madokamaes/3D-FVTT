import { poseStamp } from './basic-attack.js';
import { approveBindings, bindingChoices } from './class-bindings.js';
import { techniqueChoices, checkRecipient, planTechnique } from './class-actions.js';
import { createMistyStepNotice } from './misty-step-picker.js';
import { riderChoices, riderPlan } from './class-strike.js';
import { featKey, featurePool, isScripted, nativePower, usableFeature } from './class-features.js';
import { modernRules, slotChoices } from './spell-activity.js';
import { tactics } from './combat-tactics.js';
import { pickJump } from './combat-jump-ui.js';
import { activeGM } from './combat-resources.js';
import { coveragePanel } from './combat-coverage.js';
import { touchOptions } from './class-restoration.js';
import { optionLabel } from './class-conjure-cards.js';
import { levelOf } from './class-features.js';

const costs={action:'动作',haste:'加速动作',bonus:'附赠',free:'自由',attack:'一次攻击',move:'移动力',reaction:'反应'};
const nativeShortcuts=new Set(['manifest-mind','wizardly-quill','smite-delusion','radiant-consumption',
  'wild-shape','wild-companion','pact-of-the-chain','pact-of-the-blade','divine-intervention']);
const modes={utility:'启用',damage:'掷伤害',heal:'治疗',summon:'召唤',transform:'变身',save:'豁免',attack:'攻击'};
const passive=new Map([
  ['studied-attacks','研究攻击'],['improved-critical','精通重击'],['superior-critical','高等重击'],
  ['survivor','生还者'],['elusive','飘忽不定'],['brutal-critical','凶蛮重击'],['heightened-focus','专注强化'],
  ['deflect-energy','拨挡能量'],['ki-empowered-strikes','气劲拳'],['indomitable-might','不屈力量'],
  ['sneak-attack','偷袭'],['evasion','闪避'],['danger-sense','危险感知'],['uncanny-dodge','直觉闪避'],
  ['dread-ambusher','恐惧奇兵'],['aura-of-protection','守护灵光'],['aura-of-hate','憎恨灵光'],['aura-of-courage','勇气灵光'],
  ['aura-of-warding','守御灵光'],['aura-of-devotion','奉献灵光'],['divine-health','神佑'],['supernatural-resistance','超自然抗性'],
  ['feral-instinct','野性本能'],['war-caster','战地施法者'],['eldritch-mind','魔能心智'],
  ['dark-ones-blessing','黑暗赐福'],['divine-strike','神圣打击'],
  ['improved-divine-smite','精通至圣斩'],['radiant-strikes','光耀打击'],['blessed-strikes','受祝击'],
  ['deflect-attacks','拨挡攻击'],['deflect-missiles','拨挡飞弹'],['extra-attack','额外攻击'],
  ['arcane-recovery','短休奥术回想'],['natural-recovery','短休自然恢复'],['slow-fall','轻身坠'],
  ['superior-inspiration','卓越激励'],['words-of-creation','创造真言'],['restoring-touch','复原之触'],
  ['precise-hunter','精准猎手'],['relentless-hunter','不懈猎手'],['foe-slayer','屠敌者'],
  ['feral-senses','野性感官'],
  ['overchannel','超限导能'],
  ['thirsting-blade','嗜血之刃'],['devouring-blade','吞噬之刃'],['lifedrinker','饮命者'],
  ['eldritch-spear','魔能长枪'],['grasp-of-hadar','哈达之握'],['lance-of-lethargy','惰性魔枪'],
  ['witch-sight','女巫视界'],['shroud-of-shadow','暗影笼罩'],['chains-of-carceri','卡瑟利之链'],
  ['otherworldly-leap','异界之跃'],['fiendish-vigor','魔鬼活力'],
  ['seeking-spell','追踪法术'],['empowered-spell','强效法术'],['magical-guidance','魔法指引'],
  ['beast-spells','兽形施法'],['archdruid','大德鲁伊'],['improved-elemental-fury','精通元素之怒'],
  ['supreme-healing','至高治疗'],['blessed-healer','受祝福的医者'],['divine-intervention','神圣干预'],
  ['sorcerous-restoration','术法复苏'],['sorcery-incarnate','术法化身'],['arcane-apotheosis','奥术化身'],
  ['spell-mastery','法术精通'],['signature-spells','招牌法术'],['mystic-arcanum','魔能秘奥'],
  ['perfect-self','完美自我'],['perfect-focus','完美专注'],
  ['sculpt-spells','法术塑形'],['repelling-blast','斥力魔爆'],['agonizing-blast','苦痛魔爆'],
  ['interception','拦截'],['cutting-words','语出惊人'],['great-weapon-master','乘胜追击'],
  ['colossus-slayer','巨像屠夫'],['frenzy','狂怒'],['potent-spellcasting','强力施法'],
  ['disciple-of-life','生命门徒'],['empowered-evocation','强效塑能'],['potent-cantrip','强力戏法']
]);

export function installClassControls(view,{node,strip,current,command,clear,sync,beforeOpen}) {
  const button=(label,run)=>{
    const b=node('button','',label);b.type='button';b.onclick=run;return b;
  };
  const toggle=button('职业与战术',open), armed=button('',()=>arm(null));
  toggle.className='fvtt3d-class-open';armed.className='fvtt3d-armed';
  const power=button('强力 −5 / +10 ×',()=>setPower(null));
  power.className='fvtt3d-armed';power.hidden=true;
  strip.append(toggle,armed,power);
  const book=node('section','fvtt3d-combat-menu fvtt3d-class-book'), header=node('div','fvtt3d-combat-menu-row');
  let picking;
  const search=node('input',''), list=node('div','fvtt3d-class-list'), help=node('small','');
  const form=node('div','fvtt3d-combat-menu-row fvtt3d-technique');
  search.placeholder='搜索职业能力';search.setAttribute('aria-label',search.placeholder);
  const native=button('原生能力',()=>{showNative=!showNative;search.value='';populate();});
  header.append(search,native,button('收起',()=>{close();view.stage.focus();}));
  book.append(header,list,form,help);
  view.actionNote.before(book);book.hidden=armed.hidden=true;
  let opened,showNative=false,rider,jump,heavy;
  function setPower(stamp) {
    heavy=stamp;power.hidden=!stamp;
    clear();close();view.stage.focus();
  }
  const option=(select,id,label)=>{
    const opt=node('option','',label);opt.value=String(id);select.append(opt);
  };
  function close() {
    picking?.dispose();picking=null;
    book.hidden=true;toggle.setAttribute('aria-expanded','false');
    list.replaceChildren();form.replaceChildren();opened=null;
  }
  function open() {
    if (!book.hidden) return close();
    const state=current();
    if (!state?.turn || state.ctx.attacks.busy || view.busy) return;
    clear();beforeOpen?.();
    opened=state.turn.stamp;showNative=false;
    book.hidden=false;toggle.setAttribute('aria-expanded','true');
    search.value='';populate();search.focus();
  }
  function arm(choice) {
    rider=choice;armed.hidden=!choice;
    if (choice) {
      armed.textContent=choice.label+' ×';
      armed.title='仅为下一击准备，命中才扣费。点击取消';
      close();view.stage.focus();
    }
    clear();
  }
  function populate() {
    const state=current();
    if (!state?.turn || state.turn.stamp!==opened) return close();
    const {turn,ctx,actor}=state, q=search.value.trim().toLowerCase();
    list.replaceChildren();form.replaceChildren();
    native.textContent=showNative?'返回自动化':'原生能力';
    if (!q && activeGM(ctx.game) && !ctx.gmVisionPreview && turn.actor===actor) {
      const panel=coveragePanel(node,ctx,turn);
      if (panel.style) panel.style.gridColumn='1 / -1';
      list.append(panel);
    }
    const add=(title,tag,detail,run,reason)=>{
      if (!title.toLowerCase().includes(q)) return;
      const row=button('',run);
      row.append(node('strong','',title),node('span','',tag+' · '+(reason||detail)));
      row.disabled=!!reason;list.append(row);
    };
    function nativeEntries() {
      for (const item of actor.items.values()) {
        if (item.type!=='feat' || item.isOwner===false) continue;
        const shortcut=nativeShortcuts.has(featKey(item));
        for (const a of item.system.activities?.values?.() ?? []) {
          const shape=a.type==='transform' || a.type==='summon';
          if (!shape && !showNative && !q && !shortcut) continue;
          if (a.canUse!==true || a.visible===false || typeof a.use!=='function') continue;
          const title=[item.name,item.system.activities.size>1 && (a.name || modes[a.type])].filter(Boolean).join(' · ');
          add(title,'原生',costs[a.activation?.type] ?? '角色卡',()=>{
            const fresh=current();
            if (fresh?.turn?.stamp!==opened || fresh.actor!==actor) return close();
            close();void view.perform('useActivity',{itemId:item.id,activityId:a.id},fresh.selected);
          });
        }
      }
    }
    if (showNative) {
      nativeEntries();
      help.textContent='由角色卡处理原生活动、变身、召唤和特殊选择，沿用当前目标。';
    } else {
      if (activeGM(ctx.game) && !ctx.gmVisionPreview && bindingChoices(actor,ctx.game).length)
        add('核准旧版职业法术','主 GM','法术精通、招牌法术、玄奥秘法及原始意识',()=>{
          close();
          void command(async live=>{
            if (live.actor!==actor || live.turn?.stamp!==turn.stamp) throw Error('当前回合已变化');
            await approveBindings(ctx.game,actor,()=>{
              const fresh=current();
              return fresh?.actor===actor && fresh.turn?.stamp===turn.stamp && !fresh.ctx.gmVisionPreview;
            });
          });
        });
      for (const choice of techniqueChoices(ctx,turn)) {
        add(choice.title,costs[choice.price],choice.detail,()=>configure(state,choice),choice.disabled);
      }
      for (const [id,label] of riderChoices(turn,ctx.game)) add(label,'下次攻击',
        id.startsWith('brutal/')?'放弃优势，本回合仅一击':id.startsWith('cunning/')?'命中时扣减偷袭骰':'命中后才消耗资源',
        ()=>arm({id,label,turn:turn.stamp}));
      const strong=[...actor.items.values()].filter(i=>['sharpshooter','great-weapon-master'].includes(featKey(i))
        && !modernRules(ctx.game,i) && !isScripted(i));
      if (strong.length) add(strong.map(i=>featKey(i)==='sharpshooter'?'神射手':'巨武器大师').join(' / '),
        '本回合',heavy?'关闭强力攻击':'开启命中 −5，伤害 +10',()=>setPower(heavy?null:turn.stamp),
        !heavy && strong.every(i=>nativePower(actor,i))?'角色卡效果已开启':'');
      nativeEntries();
      for (const choice of tactics(ctx,turn)) add(choice.title,costs[choice.price],choice.detail,()=>{
        if (choice.key!=='jump') return configure(state,{...choice,tactic:true});
        close();
        jump=pickJump(view,state,{current,sync,command,clear,onClose:()=>{jump=null;}});
      },choice.disabled);
      const names=new Set([...actor.items.values()].filter(usableFeature).map(item=>passive.get(featKey(item))).filter(Boolean));
      help.textContent=names.size?'按条件触发 · '+[...names].join('、'):'选择能力可查看目标和消耗。';
    }
    if (!list.childElementCount) list.append(node('small','',q?'没有匹配的能力':'当前没有可用条目'));
  }
  function configure(state,choice) {
    picking?.dispose();picking=null;
    const {turn,ctx,actor}=state;
    const target=node('select',''), amount=node('input',''), slot=node('select','');
    const title=node('strong','',choice.title), status=node('small','');
    form.replaceChildren(title);
    const sequence=[];
    if (choice.choices) {
      const multi=choice.key==='multiattack', last=turn.previous?.routine;
      const saved=multi && last?.item===choice.item.id && last.keys.every(k=>choice.choices.some(w=>w.key===k))
        ?last.keys:[];
      const size=node('select',''), group=node('div','fvtt3d-attack-sequence');
      if (multi) {
        for (let i=2;i<=8;i++) option(size,i,i+' 击');
        size.value=String(saved.length||2);
        size.setAttribute('aria-label','多重攻击次数');form.append(size);
      }
      const update=()=>{
        const keys=sequence.length?sequence.map(s=>s.value):saved;
        sequence.length=0;group.replaceChildren();
        for (let i=0;i<(multi?Number(size.value):choice.count);i++) {
          const s=node('select','');
          for (const w of choice.choices) option(s,w.key,(i+1)+' · '+w.label);
          s.setAttribute('aria-label','第 '+(i+1)+' 击');
          s.value=keys[i]??choice.choices[0].key;
          s.oninput=validate;sequence.push(s);group.append(s);
        }
      };
      size.oninput=()=>{update();validate();};
      update();form.append(group);
    }
    let n=0;
    const positions=new Map(), eyes=choice.key==='eyes-of-night', recipients=[];
    const burst=choice.key==='holy-burst';
    const release=choice.long?.finish && !choice.long.rite, speech=release && choice.long.speech;
    const multi=eyes || burst || speech || choice.protect || release && choice.long.multi;
    const profile=release && choice.long.summon && !choice.long.random && node('select','');
    const variant=release && choice.long.variants && node('select','');
    const preserve=choice.key==='preserve-life', allocation=[], purify=[];
    const budget=preserve?levelOf(actor,'cleric')*5:0;
    const checkboxes=node('div','fvtt3d-eye-targets');
    for (const t of view.snapshot.tokens) {
      const token=ctx.canvas.tokens.get(t.id);
      try { checkRecipient(ctx,turn,token,choice,ctx.game.user); } catch {continue;}
      if (['bardic-inspiration','divine-spark','eyes-of-night','dread-cloak'].includes(choice.key) && token===turn.source) continue;
      option(target,t.id,token===turn.source?'自己':t.name || '人物 '+(++n));
      positions.set(t.id,poseStamp(token));
      if (ctx.game.user.targets?.has(token)) target.value=t.id;
      if (preserve) {
        const label=node('label',''), points=node('input','');
        points.type='number';points.min='0';points.max=String(budget);points.value='0';points.step='1';
        const name=target.options[target.options.length-1].textContent;
        points.setAttribute('aria-label',name+'治疗量');points.oninput=validate;
        label.append(name,points);checkboxes.append(label);allocation.push({points,id:t.id});
      }
      if (multi) {
        const label=node('label',''), box=node('input','');
        box.type='checkbox';box.value=t.id;box.checked=!!ctx.game.user.targets?.has(token);
        label.append(box,target.options[target.options.length-1].textContent);
        checkboxes.append(label);recipients.push(box);
      }
    }
    if (preserve) {
      form.append(node('small','','维持生命 · 合计最多 '+budget+' 点'),checkboxes);
    } else if (multi) {
      if (recipients.length && !recipients.some(b=>b.checked)) recipients[0].checked=true;
      checkboxes.onchange=validate;
      form.append(node('small','',choice.protect?'10 尺内的自己或同伴':burst?'持有者 30 尺内的可见敌人':speech?'可听见演讲的听众 · 最多 5 人':
        choice.long?.meal?'最多 12 位同伴 · 用餐一小时后由主 GM 核实':choice.long?.multi?'30 尺内的同伴':
        '自愿同伴 · 最多 '+Math.max(1,actor.system.abilities.wis.mod)+' 人'),checkboxes);
    } else if (choice.target!=='self') {
      target.setAttribute('aria-label','目标');form.append(target);
    }
    if (['lay-on-hands','create-slot','harness-divine-power','archdruid-slot'].includes(choice.key)) {
      amount.type='number';amount.min='1';amount.step='1';amount.value='1';
      if (choice.key==='lay-on-hands') {
        amount.min='0';
        try {amount.max=String(Math.min(100,featurePool(actor,[],1,choice.item).before));}
        catch {amount.max='0';}
        for (const [k,[name]] of touchOptions(ctx.game,actor,choice.modern)) {
          const label=node('label',''), box=node('input','');
          box.type='checkbox';box.value=k;box.onchange=validate;
          label.append(box,'解除'+name+' −5');checkboxes.append(label);purify.push(box);
        }
        form.append(checkboxes);
      } else if (choice.key==='archdruid-slot') {
        amount.min=amount.step=amount.value='2';amount.max='8';
      } else amount.max=choice.key==='harness-divine-power'?String(Math.ceil(actor.system.attributes.prof/2)):'5';
      const label=choice.key==='lay-on-hands'?'治疗点数':choice.key==='create-slot'?'创造环阶':'恢复环阶';
      amount.setAttribute('aria-label',label);form.append(node('span','',label),amount);
    }
    if (['convert-slot','wild-resurgence','combat-wild-shape','font-inspiration','primeval-awareness'].includes(choice.key) ||
      eyes && choice.item.system.uses?.value===0 || choice.forgeSlot || release) {
      for (const s of slotChoices(actor,release?choice.item.system.level:1))
        option(slot,s.slot,(s.slot==='pact'?'契约 ':'')+s.level+' 环 × '+s.value);
      if (release && choice.long.bound)
        option(slot,choice.long.bound.selection,choice.long.bound.label+' · 不消耗法术位');
      slot.setAttribute('aria-label','消耗法术位');form.append(slot);
    }
    if (choice.portent && choice.dice) {
      for (const d of choice.dice) option(slot,d.value,'第 '+(d.i+1)+' 枚预知骰 · '+d.face);
      slot.setAttribute('aria-label','预知骰');form.append(slot);
    }
    if (choice.key==='sacred-weapon') {
      for (const weapon of actor.items.values())
        if (weapon.type==='weapon' && weapon.system.equipped) option(slot,weapon.id,weapon.name);
      slot.setAttribute('aria-label','正持握的武器');form.append(slot);
    }
    if (profile) {
      if (choice.long.options) {
        const update=()=>{
          profile.replaceChildren();
          const level=choice.long.bound?.selection===slot.value?choice.long.bound.level:
            slotChoices(actor,choice.item.system.level).find(s=>s.slot===slot.value)?.level;
          if (level) for (const o of choice.long.options) {
            if (!(o.min>level || o.max<level)) option(profile,o.id,optionLabel(o,level));
          }
        };
        update();slot.addEventListener('input',update);
      } else for (const [j,p] of choice.long.activity.profiles.entries()) {
        if (choice.long.familiar && choice.long.activity.profiles.findIndex(o=>o.uuid===p.uuid)!==j) continue;
        const parts=p.uuid.split('.'), pack=ctx.game.packs?.get(parts.slice(1,3).join('.'));
        option(profile,p._id,pack?.index?.get(parts.at(-1))?.name || p.name || '召唤形态 '+(profile.options.length+1));
      }
      profile.setAttribute('aria-label','召唤形态');profile.oninput=validate;form.append(profile);
    }
    if (variant) {
      for (const [key,title] of Object.entries(choice.long.variants)) option(variant,key,title);
      variant.setAttribute('aria-label','法术效果');variant.oninput=validate;form.append(variant);
    }
    const from=poseStamp(turn.source), points=[];
    const asks=(release || choice.long?.follow) && choice.long?.points;
    if (asks) for (const [index,spec] of asks.entries()) {
      const pick=button('点选'+spec.name,()=>{
        picking?.dispose();
        picking=createMistyStepNotice({document:book.ownerDocument,getView:()=>view,getContext:()=>current()?.ctx??ctx,
          token:turn.source.document,elevation:turn.source.document.elevation,spellName:spec.name,autoStart:true,
          readyText:'请在三维地图选择'+spec.name+'，确认使用前不会结算。',rangeLabel:spec.range?spec.range+' 尺':'视线内',
          hintText:(spec.range?spec.range+' 尺范围':'视线内')+'。点选后将重新核对位置与权限，确认使用前可放弃或重选。',
          onPick:p=>{
            if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || p.elevation!=null && !Number.isFinite(p.elevation))
              return {ok:false,message:'不是有效坐标'};
            points[index]={x:p.x,y:p.y,elevation:p.elevation??turn.source.document.elevation};
            pick.textContent=spec.name+'已选 · 重选';validate();return {ok:true};
          }});
      });
      form.append(pick);
    }
    function intent() {
      if (asks && asks.some((_,i)=>!points[i])) throw Error('请在地图上完成点选');
      const allies=preserve?allocation.filter(e=>e.points.valueAsNumber!==0)
        .map(({points,id})=>({token:id,position:positions.get(id),value:points.valueAsNumber})):
        multi && recipients.filter(b=>b.checked).map(b=>({token:b.value,position:positions.get(b.value)}));
      if (allies && !allies.length) throw Error(preserve?'请分配治疗点数':burst?'请选择爆发目标':'请选择自愿同伴');
      const token=allies?allies[0].token:target.value;
      return {kind:choice.tactic?'tactic':'technique',turn:turn.stamp,previous:turn.previous?.id ?? '',actor:from,
        key:choice.key,item:choice.item?.id??choice.receipt??'',target:token,position:positions.get(token),...(allies?{allies}:{}),
        ...(purify.length?{purify:purify.filter(box=>box.checked).map(box=>box.value)}:{}),
        ...(profile?{profile:profile.value}:{}),
        ...(variant?{variant:variant.value}:{}),
        ...(asks?choice.long.zone?{zonePoint:points[0]}:{points}:{}),
        value:choice.key==='wild-slot'?1:amount.valueAsNumber,slot:slot.value,...(sequence.length?{sequence:sequence.map(s=>s.value)}:{})};
    }
    const use=button('确认使用',()=>{
      const request=intent();
      close();
      void command(async live=>{
        if (live.turn?.stamp!==turn.stamp || actor!==live.actor) throw Error('当前回合已变化');
        await view.actions.settleMovement(turn.source.document);
        return ctx.attacks.submit(request);
      });
    });
    function validate() {
      try {
        if (!target.value) throw Error('范围内没有合法目标');
        if (!choice.tactic) planTechnique(ctx,turn,intent(),ctx.game.user);
        status.textContent=[costs[choice.price],choice.range && choice.target!=='self' && choice.range+' 尺内',choice.detail].filter(Boolean).join(' · ');
        use.disabled=false;
      } catch (error) {status.textContent=error.message;use.disabled=true;}
    }
    for (const input of [target,slot,amount]) input.oninput=validate;
    form.append(use,status);validate();
  }
  search.oninput=populate;
  book.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();close();view.stage.focus();}};
  return {
    close,
    refresh(state,locked) {
      toggle.hidden=!state?.turn;toggle.disabled=!!locked;
      if (!book.hidden && (locked || !state?.turn || opened!==state.turn.stamp ||
        list.firstElementChild?.tagName==='DETAILS' && (!activeGM(state.ctx.game) || state.ctx.gmVisionPreview))) close();
      if (rider && rider.turn!==state?.turn?.stamp) arm(null);
      if (heavy && heavy!==state?.turn?.stamp) {heavy=null;power.hidden=true;}
    },
    power:turn=>!!heavy && heavy===turn.stamp && !turn.record?.sequence?.length,
    rider:turn=>rider?.turn===turn.stamp?rider.id:undefined,
    next(live) {
      const intent=live.power?{...live.intent,power:true}:live.intent;
      if (!rider || rider.turn!==live.turn.stamp) return intent;
      riderPlan(live.ctx,live.turn,live.weapon,rider.id);
      const request={...intent,rider:rider.id};
      arm(null);
      return request;
    },
    dispose(){jump?.cancel();close();book.remove();}
  };
}
