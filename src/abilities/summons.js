import { activeGM } from '../combat-resources.js';
import { ATTACK_MODULE as ID } from '../combat-loadout.js';
import { isScripted,legacyActive } from '../combat-compat.js';

// Only our transient auto-placed activity may retire its own token without
// a second prompt. A native sheet summon or a copied flag never opts in.
const automatic=new WeakSet();
export const markStaticSpirit=activity=>automatic.add(activity);

// These native profiles all summon one spirit for up to an hour. In
// particular, do not attach undead minions or permanent mounts to a focus.
const spirits={
  'spirit-of-death':[4,'9rn7x1QM4gDtBMAc'],
  'summon-beast-tce':[2,'pVeXwQLWM8gweoLX','gaNfyDBzUEMDQRMz','cxF3dUKpYC5xQ9BC'],
  'summon-undead-tce':[3,'s4sCGqYityjtRDOT','mFzYZd4jVi2IGjVC','RvN6ekmPWqZBDGw6'],
  'summon-shadowspawn-tce':[3,'RsU3RO5BgJ5RB4FB','IZYLXSt8HoJrQPxf','wJxAzaf57kEXEIPp'],
  'summon-construct-tce':[4,'Dw9gMuH0300RUIb8','sfRgEjuY5E8NIkaH','IbLjg9KAQZbRtv9g'],
  'summon-elemental-tce':[4,'4TbPJddtvYBPvO84','AOKDuFkL50nyO3tk','qtXXO3Sbe27fRX5y','D9t3wqYOjEWXvG6C'],
  'summon-aberration-tce':[4,'mlsitsfnoVV5qyVX','Ab4PK6aFv6OLTkOV','ZUrEEHiYLZCmssDT'],
  'summon-celestial-tce':[5,'ERJdt7MDpuD3Q6MB','ZOgPmec1RGGWvVYu'],
  'summon-draconic-spirit':[5,'7rYYaM5UZgSnASMT','w9vBEjAX35YAbLyQ','moXLi5EXeRBmf76A'],
  'summon-fiend-tce':[6,'xooMjuD45groZpQI','xFCENLjagP4Be47E','UJlkxkchgHNCIdb8']
};
// Limit the GM-side summon to the original single-creature scaling formulas.
// In particular a matching compendium link alone must not authorize arbitrary
// counts or a bonus formula on an edited activity.
function fixedBonuses(a,k,level) {
  const add='@scaling+'+(level-1), hp=k==='summon-shadowspawn-tce'?'@scaling*15-15':
    ['summon-fiend-tce','summon-construct-tce'].includes(k)?'15*@scaling-15':
    k==='summon-beast-tce'?'5*@scaling-5':['summon-draconic-spirit','spirit-of-death'].includes(k)?'':'10*@scaling-10';
  const expected={ac:add,hp,hd:k==='summon-draconic-spirit'?'(@scaling-1)d10':'',
    attackDamage:k==='summon-construct-tce'?'+'+add:['spirit-of-death','summon-shadowspawn-tce'].includes(k)?'':add,
    saveDamage:['summon-beast-tce','summon-aberration-tce','summon-fiend-tce','summon-undead-tce','summon-celestial-tce'].includes(k)?add:'',
    healing:k==='summon-celestial-tce'?add:''};
  return Object.keys(expected).every(key=>(a.bonuses?.[key]??'')===expected[key]) &&
    Object.entries(a.bonuses??{}).every(([key,value])=>!value || Object.hasOwn(expected,key));
}
export function spiritActivity(a) {
  const i=a?.item,s=i?.system,k=s?.identifier;
  if (a?.type!=='summon' || i?.type!=='spell' || !Object.hasOwn(spirits,k)) return false;
  const [level,...ids]=spirits[k],dragon=k==='summon-draconic-spirit';
  const reaper=k==='spirit-of-death';
  return s.level===level && s.source?.rules==='2014' && s.source.book===(dragon?'FTD':reaper?'BMT':'TCE') &&
    s.activities.size===1 && !i.effects.size && !isScripted(i,a) && !a.isRider && !a.dependentOrigin &&
    a.activation?.type==='action' && (a.activation.value??1)===1 && !a.activation.condition &&
    a.range?.units==='ft' && Number(a.range.value)===(dragon || reaper?60:90) && a.requiresConcentration &&
    a.duration?.units==='hour' && Number(a.duration.value)===1 && !a.summon?.mode &&
    fixedBonuses(a,k,level) && a.profiles?.length===ids.length &&
    new Set(a.profiles.map(p=>p._id)).size===ids.length &&
    a.profiles.every((p,j)=>!p.count && !p.cr && ![...p.types??[]].length && /^[A-Za-z0-9]{16}$/.test(p._id) &&
      p.uuid==='Compendium.dnd5e_classpack.summons.Actor.'+ids[j]);
}

// TokenDocument5e is not a DependentDocument. Never infer ownership from
// editable token flags alone. This is local to the GM who performed the
// native use; no socket commands, compendium imports or second slot debit.
export function installSpirits({hooks,getContext,warn}) {
  const pending=new WeakMap(),bound=new Map(),used=new WeakSet(),created=new WeakSet();
  const enabled=game=>activeGM(game) && game.socket?.connected && !legacyActive(game) &&
    !game.modules?.get('dae')?.active && ['auto','confirm'].includes(game.settings.get(ID,'spatialSpells'));
  const live=(r,ctx)=>{
    const {doc,actor,scene,gm,profile,item,id}=r,m=actor.flags?.dnd5e?.summon;
    return enabled(ctx.game) && gm===ctx.game.user && scene===ctx.canvas.scene && doc.parent===scene &&
      doc.actorLink===false && doc.actor===actor && scene.tokens.get(doc.id)===doc && actor.isToken &&
      m?.origin===item.uuid && m.activity===id && m.profile===profile;
  };
  const ended=r=>r.actor.system.attributes.hp.value===0 || !r.caster.effects.has(r.focus.id) ||
    getContext().game.time.worldTime>=r.expires;
  async function dismiss(r) {
    if (r.asking || !ended(r)) return;
    r.asking=true;
    const {doc}=r;
    try {
      if (!live(r,getContext())) throw Error();
      const name=String(doc.name).replace(/[<>&]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;'})[c]);
      const dialog=globalThis.foundry?.applications?.api?.DialogV2;
      if (!r.auto && !dialog) throw Error();
      if (!r.auto && !await dialog.confirm({window:{title:'召唤结束'},content:'<p>专注结束、持续时间已到或生命归零。移除本次召唤的棋子「'+name+'」？保留原角色资料。</p>',
        rejectClose:false,defaultYes:false})) return;
      if (bound.get(doc)!==r || !ended(r) || !live(r,getContext())) return;
      await doc.delete();
      if (r.scene.tokens.has(doc.id)) throw Error();
    } catch {warn('无法核实召唤物退场，请 GM 手动核对棋子。');}
    finally {bound.delete(doc);}
  }
  hooks.on('dnd5e.beginConcentrating',(caster,item,focus,a)=>{
    if (a?.type==='summon' && spiritActivity(a) && enabled(getContext().game) &&
        caster===a.actor && focus?.parent===caster && focus.flags?.dnd5e?.activity?.uuid===a.uuid)
      created.add(focus);
  });
  hooks.on('dnd5e.preSummon',(a,p,options)=>{
    if (!spiritActivity(a) || !options || !a.profiles.includes(p)) return;
    const {game,canvas}=getContext(),caster=a.actor,item=caster?.items.get(a.item.id);
    if (!enabled(game) || !canvas?.scene || item?.uuid!==a.item.uuid) return;
    const matches=[...caster.concentration.effects].filter(e=>created.has(e) && !e.disabled && !e.isSuppressed &&
      e.flags.dnd5e.activity.uuid===a.uuid && e.flags.dnd5e.item?.uuid===item.uuid);
    const [focus]=matches;
    if (matches.length!==1 || !Number.isFinite(focus.duration?.startTime)) return;
    if (game.time.worldTime>=focus.duration.startTime+3600) {warn('召唤期限已过，请 GM 核对专注。');return false;}
    if (used.has(focus)) {warn('本次专注已有召唤物，未重复放置。');return false;}
    pending.set(options,{caster,item,focus,scene:canvas.scene,gm:game.user,id:a.id,profile:p._id,auto:automatic.has(a),
      expires:focus.duration.startTime+3600});
  });
  hooks.on('dnd5e.postSummon',(a,p,docs,options)=>{
    const r=pending.get(options);
    pending.delete(options);
    if (!r || !docs?.length) return;
    r.doc=docs[0];r.actor=r.doc.actor;
    if (used.has(r.focus) || docs.length!==1 || !r.actor || r.caster!==a.actor || r.id!==a.id ||
        r.profile!==p._id || !live(r,getContext())) return warn('召唤回执不匹配，请 GM 核对数量和退场。');
    used.add(r.focus);
    bound.set(r.doc,r);
    void dismiss(r);
  });
  hooks.on('deleteToken',doc=>{bound.delete(doc);});
  hooks.on('deleteActiveEffect',e=>{for (const r of bound.values()) if (r.focus===e) void dismiss(r);});
  hooks.on('updateActor',actor=>{for (const r of bound.values()) if (r.actor===actor) void dismiss(r);});
  hooks.on('updateWorldTime',()=>{for (const r of bound.values()) void dismiss(r);});
  hooks.on('canvasTearDown',()=>bound.clear());
}
