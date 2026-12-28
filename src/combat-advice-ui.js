import { preset } from './encounter-roster.js';
import { adviceStamp, canAdvise, combatAdvice, missions, planFlight, worldNpcRank } from './combat-advice.js';
import { ranks, decimal, percent } from './combat-advice-score.js';
import { position } from './combat-reach.js';
import { drawApproach } from './combat-route-ui.js';
import { abilities, shapeNames } from './spell-activity.js';
import { spellGuide } from './spell-display.js';

export function spellPreview(view,plan) {
  const f=view.snapshot.coordinateFrame;
  if (!view.scene || !f) return;
  const guide=spellGuide(view.scene,g=>view.visionMaterials?.bind(g,{currentOnly:true}));
  try {
    guide.draw(plan,f,[view.spellFloor?.(plan.point),f.baseElevation]);
    return guide;
  } catch {guide.dispose();}
}

function recommendation(c) {
  if (c.intent && c.kind!=='spell') return c.title;
  if (c.kind==='hold') return '留在原位';
  if (c.kind==='position') return c.title;
  if (c.kind==='retreat') return c.disengage?'撤离后拉开距离':'拉开距离';
  if (c.kind==='approach') return '接近 '+c.enemy.name;
  if (c.kind==='spell') return (c.route?'移动后':'')+c.title+' → '+c.rows.map(r=>{
    if (!r.finisher || r.finisher.afterDrop || !(c.plan.spell.shots>1)) return r.name;
    const count=c.plan.targets.find(e=>e.token===r.token)?.rays;
    return count?r.name+' ×'+count:r.name;
  }).join('、');
  return (c.route?'移动后':'原地')+'用'+c.weapon.label+'攻击 '+c.enemy.name;
}

function detail(c,grid) {
  const pieces=[];
  if (c.route) {
    if (c.disengage) pieces.push(c.disengage.kind==='technique'?'先用附赠动作撤离':'先撤离');
    const {start,points,budget,risks}=c.route, end=points.at(-1);
    const dx=end.x-start.x, dy=end.y-start.y;
    const shift=(n,a,b)=>n ? (n>0?a:b)+decimal(Math.abs(n)/grid.size)+' 格' : '';
    pieces.push('移动 '+decimal(budget.cost)+' '+budget.units,
      shift(dx,'向东','向西'),shift(dy,'向南','向北'),
      end.elevation!==start.elevation && '高程 '+decimal(end.elevation)+' '+budget.units,
      risks.length && !c.disengage && '可能触发借机攻击 ×'+risks.length);
  }
  if (c.kind==='spell') {
    const {spell,targets}=c.plan, {cost,save,shape}=spell;
    pieces.push(spell.bonus?'附赠动作':'动作',cost.slot && (cost.slot==='pact'?'契约 ':'')+cost.level+' 环 · 余 '+cost.value,
      cost.resource && (cost.units>1?'消耗 '+cost.units+' 点充能，余 '+cost.uses:'余 '+cost.uses+' 次'),spell.concentration && '需专注',
      shape.kind==='token' && targets.length>1?'多目标':shapeNames[shape.kind],
      save && abilities[save.ability]+' DC '+save.dc,
      c.effective>0 && (spell.heal?(spell.heal==='temphp'?'预计新增临时生命 ':'预计回复 '):'预计扣血 ')+decimal(c.effective),
      (save || spell.attack) && (save?'豁免失败 ':'命中 ')+c.rows.map(r=>r.name+' '+percent(r.chance)).join('、'),
      targets.some(t=>t.protected) && '塑形保护 '+targets.filter(t=>t.protected).length+' 人');
    for (const {name,finisher:f} of c.rows) if (f) {
      pieces.push(name+(f.afterDrop?' 可能先被击倒':' 已有 '+f.before+'/3 次死亡豁免失败'),
        '预计新增失败 '+decimal(f.failures)+' 次',f.death>0 && '本次致死概率约 '+percent(f.death));
    }
  } else if (c.plan) {
    const {plan,outlook,enemy}=c;
    pieces.push('目标 HP '+Math.max(0,enemy.hp-enemy.temp)+(enemy.temp?' + '+enemy.temp+' 临时':''),'AC '+plan.ac,
      plan.chance==null?'命中未知':'命中 '+percent(plan.chance),
      enemy.down && outlook?'预计新增失败 '+decimal(outlook.failures)+' 次':
        outlook?'预计扣血 '+decimal(outlook.effective):'伤害未估算',
      outlook?.burst && '连击合计预计扣血 '+decimal(outlook.burst.effective),
      outlook?.drop>0 && '降至零血 '+percent(outlook.drop));
  }
  if (c.horizon) pieces.push('最多推演 '+c.horizon.depth+' 轮 · 自身倒下风险 '+percent(c.horizon.selfDown),
    c.horizon.reply && '对方可能'+c.horizon.reply.kind);
  else if (c.forecast) pieces.push('推演到下次行动前自身倒下 '+Math.round(c.forecast.selfDown*c.forecast.samples)+
    ' / '+c.forecast.samples+' 次');
  return pieces.concat(c.reasons).filter(Boolean).join(' · ');
}

export function installAdvice(view,{node,strip,current,clear,beforeOpen,adopt,focusTarget}) {
  function button(text,fn) {
    const el=node('button','',text); el.type='button'; el.onclick=fn; return el;
  }
  function select(label,options) {
    const el=node('select','');
    el.setAttribute('aria-label',label);
    for (const [value,text] of Object.entries(options)) {
      const opt=node('option','',text); opt.value=value; el.append(opt);
    }
    el.onchange=()=>analyse(true);
    return el;
  }
  const toggle=button('战术建议',open), book=node('section','fvtt3d-combat-menu fvtt3d-advice');
  toggle.className='fvtt3d-advice-open';
  toggle.hidden=book.hidden=true;
  toggle.setAttribute('aria-expanded','false');
  strip.append(toggle);
  const header=node('div','fvtt3d-combat-menu-row'), summary=node('strong',''), list=node('div','fvtt3d-advice-list');
  const task=select('战斗任务',missions), rank=select('战术智能',ranks.map((r,i)=>i?i+' · '+r:'自动智能'));
  const radius=select('守区半径',{0:'固定原位',1:'守 1 格',2:'守 2 格',4:'守 4 格',6:'守 6 格'});
  const reset=button('重设守点',()=>analyse(true,true));
  reset.title='以当前棋子位置为守区中心，按三维直线距离限制整段路径';
  const help=node('small',''), refresh=button('重算',()=>analyse());
  header.append(node('b','',adopt?'仅 GM · 每次执行一步':'仅 GM · 只读'),task,rank,radius,reset,refresh,button('收起',()=>{close();view.stage.focus();}));
  summary.setAttribute('aria-live','polite');
  book.append(header,summary,list,help);view.actionNote.before(book);
  const prefs=new Map();
  let encounter, opened, job, stamp, preview, timer, guide;
  function clearPath() {
    if (!preview) return;
    if (guide) {guide.dispose();guide=null;preview=null;return;}
    view.movementHud?.clearDragPreview?.(); view.setPreviewMovementCost?.(0); preview=null;
  }
  function stop() {
    clearTimeout(timer); job?.abort(); job=null; clearPath(); list.replaceChildren();
    help.textContent=summary.textContent='';
  }
  function close() {
    stop(); opened=stamp=null;
    book.hidden=true; toggle.setAttribute('aria-expanded','false');
  }
  function eligible(s) {
    return !!s?.turn && canAdvise(s.ctx,s.turn) && !view.endingTurn && !view.closed && !view.parked &&
      !view.failed && !view.windowControls?.collapsed && !view.templatePlacement && !view.moveMode &&
      !view.targetMode && !view.snapshot?.targetSelectorActive;
  }
  function show(report,s) {
    const {style,choices,notes,rejected}=report;
    summary.textContent=[s.turn.source.document.name||s.actor.name,style.role,...style.traits,
      ranks[style.rank]+(rank.value==='0'?'（自动）':''),'共 '+report.considered+' 个方案',
      report.search?.branches && '推演 '+report.search.branches+' 项',
      report.search?.simulation?.passes && '深入比较 '+report.search.simulation.paths+' 项 · '+
        report.search.simulation.leaves+' 条分支',
      report.search && Math.round(report.search.elapsedMs)+' ms'].filter(Boolean).join(' · ');
    choices.forEach((c,i)=>{
      const row=node('div','fvtt3d-advice-row'), line=node('div','fvtt3d-advice-line');
      line.append(node('b','',i?'备选 '+i:'推荐'),node('strong','',recommendation(c)),
        node('span','',decimal(c.score)+' 分'));
      row.append(line,node('div','',detail(c,s.turn.scene.grid)));
      if (c.factors) row.append(node('small','',c.factors.map(f=>f.name+(f.value>=0?' +':' ')+decimal(f.value)).join('　')));
      if (c.route || c.kind==='spell' && view.scene) {
        const trace=button(c.route?'看路线':c.plan.volume?'看范围':'看目标',()=>{});
        trace.title='悬停或聚焦查看，不消耗资源';
        trace.onclick=trace.onpointerenter=trace.onfocus=()=>{
          const live=current();
          if (book.hidden || !eligible(live) || live.turn.stamp!==opened ||
            live.ctx.attacks.busy || view.busy || adviceStamp(live.ctx,live.turn)!==report.stamp) return close();
          if (preview===trace) return;
          clear();clearPath();preview=trace;
          if (c.route) return drawApproach(view,live.selected,c.route);
          guide=spellPreview(view,c.plan);
        };
        trace.onblur=trace.onpointerleave=()=>{if (preview===trace) clearPath();};
        line.append(trace);
      }
      if (adopt && (c.kind!=='spell' || c.route) && (!report.unconfirmed || c.kind==='spell') && c.kind!=='hold' && (c.kind!=='attack' || c.plan.chance!=null && c.outlook)) {
        const label=c.disengage?'只执行撤离':c.route?'只执行移动':c.intent?'执行此项':report.series?'启动已确认连击':'执行这一击';
        const step=button(label,()=>{
          if (book.hidden || !list.contains(step)) return;
          const live=current();
          if (!eligible(live) || live.turn.stamp!==opened || live.turn.source!==s.turn.source ||
            live.turn.actor!==s.turn.actor || live.turn.current!==s.turn.current || live.ctx.attacks.busy || view.busy)
            return close();
          if (adviceStamp(live.ctx,live.turn)!==report.stamp) return analyse();
          adopt(live.turn,report,c);
        });
        step.title='实际执行所选方案的第一步，会消耗对应资源。完成后停下，不会自动结束回合';
        step.className='fvtt3d-advice-step';
        line.append(step);
      }
      list.append(row);
    });
    if (report.abilities?.length) {
      const more=node('details',''), catalog=report.abilities;
      const possible=catalog.filter(a=>a.targets).length;
      more.append(node('summary','','空间能力核对 · 找到可用方案 '+possible+' / '+catalog.length));
      more.ontoggle=()=>{
        if (!more.open || more.childElementCount>1) return;
        for (const a of catalog) {
          const detail=[a.title,a.kind,a.action,a.cost,a.review && '托管前需 GM 核对',a.skipped && '托管跳过此项',
            a.reason??'可影响 '+a.targets+' 人'].filter(Boolean);
          more.append(node('div','',detail.join(' · ')));
        }
      };
      list.append(more);
    }
    if (rejected.length) {
      const more=node('details','');
      more.append(node('summary','','未采用的选择'),...rejected.map(text=>node('div','',text)));
      list.append(more);
    }
    help.textContent=[...notes,'推演用简化的攻防估算比较方案，未计入所有追加和临时反应。使用能力会实际消耗资源。'].join('　');
  }
  async function analyse(change=false,resetAnchor=false) {
    stop();
    const s=current();
    if (!eligible(s) || opened!==s.turn.stamp || s.ctx.attacks.busy || view.busy) return close();
    const {turn,ctx}=s, key=turn.current.id+'/'+turn.source.id;
    const old=prefs.get(key)??preset(turn);
    const fixed=worldNpcRank(ctx);
    const options=change ? {task:task.value,rank:fixed?old.rank:Number(rank.value),radius:Number(radius.value),anchor:old.anchor} : old;
    if (options.task==='guard' && (resetAnchor || old.task!=='guard' || !options.anchor)) options.anchor=position(turn.source);
    prefs.set(key,options);
    rank.disabled=!!fixed;
    rank.title=fixed?'由世界设置「统一 NPC 战术智能」指定':'战术智能';
    task.value=options.task; rank.value=String(fixed||options.rank);radius.value=String(options.radius);
    radius.hidden=reset.hidden=options.task!=='guard';
    const controller=job=new AbortController();
    summary.textContent='正在比较目标、站位和行动…';
    try {
      stamp=adviceStamp(ctx,turn);
      const report=await combatAdvice(ctx,{...options,signal:controller.signal,flying:planFlight(s.turn,s.selected),
        focusTarget:focusTarget?.(turn)});
      if (controller.signal.aborted) return;
      const live=current();
      if (!eligible(live) || live.turn.stamp!==opened || live.ctx.attacks.busy || view.busy) return close();
      if (adviceStamp(live.ctx,live.turn)!==stamp) throw Error('局面已变化，请重算');
      show(report,live);
    } catch(e) {
      if (!controller.signal.aborted) summary.textContent=e.message;
    }
  }
  function open() {
    if (!book.hidden) return close();
    const s=current();
    if (!eligible(s) || toggle.disabled) return;
    clear();beforeOpen();opened=s.turn.stamp;
    book.hidden=false;toggle.setAttribute('aria-expanded','true'); void analyse();
  }
  book.onkeydown=e=>{ if (e.key==='Escape') { e.preventDefault();close();view.stage.focus(); } };
  return {
    close,clearPath,
    options(turn) {
      const key=turn.current.id+'/'+turn.source.id;
      if (!prefs.has(key)) {
        const options=preset(turn);
        if(options.task==='guard') options.anchor=position(turn.source);
        prefs.set(key,options);
      }
      return prefs.get(key);
    },
    refresh(s,locked) {
      const combat=view.getContext()?.game?.combat;
      if (combat!==encounter || !combat?.started) {prefs.clear();encounter=combat;}
      toggle.hidden=!eligible(s);
      toggle.disabled=!!locked || !!s?.ctx.game.paused;
      if (book.hidden) return;
      if (toggle.hidden || toggle.disabled || opened!==s.turn.stamp) return close();
      const latest=adviceStamp(s.ctx,s.turn);
      if (latest!==stamp) {
        stop(); stamp=latest; summary.textContent='战场已变化，正在更新…';
        timer=setTimeout(()=>analyse(),120);
      }
    },
    cancel(){ if (book.hidden) return false; close(); return true; },
    dispose(){close();prefs.clear();book.remove();toggle.remove();}
  };
}
