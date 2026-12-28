import { cleanActivity,range,target,dice } from './authored-activity.js';

// A conjured object stays a paid effect on its owner. The original activity
// spends the slot. Projected attacks are temporary Item5e clones only.
const minute={time:['minute',1],focus:true};
const meteor={level:3,book:'XGE',school:'evo',focus:true};
const attack=(reach,n,die,type,{ranged=false,scale,threshold=null,critical=''}={})=>({
  type:'attack',range:range(reach),target:target(),
  attack:{ability:'',bonus:'',flat:false,type:{value:ranged?'ranged':'melee',classification:'spell'},critical:{threshold}},
  'damage.parts':[dice(n,die,type,scale)],'damage.critical.bonus':critical
});
const burst={
  type:'save',range:range(120),target:target('',0,{type:'sphere',size:'5',units:'ft',count:'1'}),
  duration:{override:true,units:'minute',value:'10'},save:{ability:['dex'],dc:{calculation:'spellcasting',formula:''}},
  'damage.parts':[dice(2,6,'fire')],'damage.onSave':'half'
};
const shower={sustain:'投掷微流星',sustainBonus:true,later:true,changes:burst,
  centers:{limit:2,separate:true},stock:6,
  help:'左键投出一颗，按住 Shift 固定第一颗再左键投第二颗 · 可落在同一点，两次爆炸各自豁免 · 后续用附赠动作'};
const standing={kind:'utility',range:'self',target:'self'};
const summon={kind:'summon',target:'space',...minute};
export const conjuredAttacks={
  'melfs-minute-meteors':{source:{...meteor,...standing,time:['minute',10],effects:['42ad5564']},...shower},
  'x1-melfs-minute-meteors':{source:{...meteor,target:'',range:120,area:['radius',5],
    time:['',null],save:'dex',dice:[[2,6,'fire']]},...shower,
    decision:'旧卡漏记持续时间。将按 10 分钟专注处理，初始六颗，每升一环增加两颗。'},
  'crown-of-stars':{source:{level:7,school:'evo',book:'XGE',...standing,time:['hour',1],effects:['70488844']},
    selfEffect:true,statuses:['starlight'],sustain:'射出星光',sustainBonus:true,
    detached:true,stock:7,release:attack(120,4,12,'radiant',{ranged:true}),
    help:'环绕星光，附赠动作逐颗射出 · 至少四颗时明亮 30 尺，余一至三颗时仅微光，光照由 GM 布置'},
  'blade-of-disaster-tce':{source:{...summon,level:9,school:'con',book:'TCE',range:60,action:'bonus',profile:'qOyIfe2ftUO7FLtd'},
    changes:attack(60,4,12,'force',{threshold:18,critical:'4d12'}),projected:true,travel:30,allocation:{shots:2},
    sustain:'移动灾厄之刃并攻击',sustainBonus:true,
    decision:'沿直线把剑刃移到触及目标的空位，进行两次近战法术攻击，18 至 20 重击共 12d12。请核对未占据的空间。只攻一次、绕开视线障碍和攻击物件请由 GM 处理。'},
  'arcane-hand':{source:{...summon,level:5,school:'evo',range:120,count:1,profile:'w0VOLcXHPDyXiHzb'},
    changes:attack(120,4,8,'force',{scale:2}),projected:true,travel:60,later:true,
    sustain:'移动巨手并出拳',sustainBonus:true,
    decision:'选择金刚拳。请确认巨手能在目标 5 尺内的空位出现。每升一环加 2d8，之后每轮附赠动作移动至多 60 尺再攻。手掌的耐久、推挤、擒抱和掩护由 GM 处理。'}
};

export function stockActivity(activity,rule,cost) {
  return cost.focus && rule.release?cleanActivity(activity,rule.release):activity;
}

export function stockRemaining(spell,rule) {
  return rule.stock+2*(spell.cost.level-rule.source.level);
}
