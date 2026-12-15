// Display-only records from the local class compendia. No source document,
// ability check or duration is synthesized here. An action has its own ID
// namespace, even if its English name also occurs on a spell.
// id, label, English, family, shape, colour, anchor, classes, [aliases...]
// Actions also have unlock level, exact native activity types and motion.
const spells = [
  ["druidcraft","德鲁伊伎俩","Druidcraft","arcane","ground","leaf","focus","druid barbarian"],
  ["vicious-mockery","恶言相加","Vicious Mockery","psychic","rune","rose","target","bard","恶言相讥"],
  ["thorn-whip","荆棘之鞭","Thorn Whip","thorns","tether","leaf","target","artificer druid"],
  ["eldritch-blast","魔能爆","Eldritch Blast","force","beam","scarlet","target","warlock","魔能轰"],
  ["magic-stone","魔石术","Magic Stone","mark","orbit","pearl","focus","artificer druid warlock"],
  ["produce-flame","燃火术","Produce Flame","fire","projectile","fire","focus","druid"],
  ["shillelagh","橡棍术","Shillelagh","mark","weapon","leaf","gear","druid"],
  ["primal-savagery","原初蛮击","Primal Savagery","acid","contact","acid","target","druid"],
  ["armor-of-agathys","艾嘉西斯之铠","Armor of Agathys","cold","shield","ice","self","warlock paladin"],
  ["dissonant-whispers","不谐低语","Dissonant Whispers","psychic","tether","mind","target","bard sorcerer"],
  ["hex","脆弱诅咒","Hex","mark","rune","witch","target","warlock"],
  ["chaos-bolt","混乱箭","Chaos Bolt","arcane","projectile","prism","target","sorcerer"],
  ["flame-blade","火焰刀","Flame Blade","fire","weapon","fire","focus","druid sorcerer"],
  ["enthrall","注目术","Enthrall","charm","aura","rose","target","warlock bard"],
  ["heat-metal","灼热金属","Heat Metal","fire","contact","fire","target","artificer druid bard cleric"],
  ["conjure-animals","动物咒唤术","Conjure Animals","summon","ground","leaf","focus","ranger druid"],
  ["wind-wall","风墙术","Wind Wall","wind","wall","wind","focus","ranger druid artificer cleric"],
  ["hunger-of-hadar","哈达之欲","Hunger of Hadar","cloud","vortex","void","focus","warlock sorcerer"],
  ["lightning-arrows","闪电箭矢","Lightning Arrows","lightning","projectile","spark","focus","ranger","Lightning Arrow","闪电箭"],
  ["conjure-barrage","召唤箭雨","Conjure Barrage","force","cone","silver","focus","ranger artificer"],
  ["call-lightning","召雷术","Call Lightning","lightning","storm","spark","focus","druid cleric"],
  ["speak-with-plants","植物交谈","Speak with Plants","divination","aura","leaf","self","ranger druid bard"],
  ["plant-growth","植物滋长","Plant Growth","thorns","ground","leaf","focus","ranger druid bard cleric paladin"],
  ["giant-insect","巨虫术","Giant Insect","summon","swarm","lime","focus","druid"],
  ["conjure-woodland-beings","林地之精咒唤术","Conjure Woodland Beings","summon","swarm","leaf","focus","druid"],
  ["shadow-of-moil","莫伊之影","Shadow of Moil","necrotic","veil","death","self","warlock"],
  ["compulsion","强迫术","Compulsion","charm","tether","mind","target","bard cleric"],
  ["grasping-vine","擒抱藤","Grasping Vine","ensnare","vines","leaf","focus","druid cleric"],
  ["dominate-beast","支配野兽","Dominate Beast","charm","tether","mind","target","druid sorcerer cleric"],
  ["guardian-of-nature","自然守卫","Guardian of Nature","bless","aura","leaf","self","druid"],
  ["maelstrom","大漩涡","Maelstrom","cloud","vortex","water","focus","druid"],
  ["antilife-shell","防活物护罩","Antilife Shell","protection","shield","dusk","self","druid cleric"],
  ["awaken","启蒙术","Awaken","divination","rune","lime","target","druid bard"],
  ["tree-stride","树跃术","Tree Stride","teleport","portal","leaf","self","druid cleric"],
  ["commune-with-nature","问道自然","Commune with Nature","divination","aura","leaf","self","druid barbarian"],
  ["destructive-wave","湮灭波","Destructive Wave","thunder","blast","sun","self","cleric"],
  ["reincarnate","转生术","Reincarnate","heal","column","healing","target","druid"],
  ["wrath-of-nature","自然之怒","Wrath of Nature","thorns","storm","leaf","focus","druid"],
  ["etherealness","以太化","Etherealness","teleport","veil","pearl","gear","ranger"],
];

const actions = [
  // fighter
  ["second-wind","回气","Second Wind","heal","aura","healing","self","fighter",1,"heal","heal"],
  ["interception","拦截","Interception","shield","contact","silver","self","fighter",1,"utility","-","战斗风格：拦截 Fighting Style: Interception"],
  ["protection","守护","Protection","shield","shield","gold","guard","fighter",1,"utility","-","战斗风格：守护 Fighting Style:Protection","战斗风格：保护"],
  ["unarmed-fighting","徒手战斗","Unarmed Fighting","force","contact","bronze","target","fighter",1,"attack","weapon-unarmed","战斗风格：徒手战斗 Fighting Style: Unarmed Fighting"],
  ["action-surge","动作如潮","Action Surge","bless","vortex","gold","self","fighter",2,"utility","-"],
  // monk
  ["step-of-the-wind","飞檐走壁","Step of the Wind","wind","vortex","chi","self","monk",2,"utility","-","气：飞檐走壁 Step of the Wind","疾步如风"],
  ["flurry-of-blows","疾风连击","Flurry of Blows","force","contact","chi","strike","monk",2,"utility","flurry","气：疾风连击 Flurry of Blows"],
  ["patient-defense","坚强防御","Patient Defense","shield","orbit","chi","self","monk",2,"utility","-","气：坚强防御 Patient Defense"],
  ["deflect-missiles","拨挡飞弹","Deflect Missiles","shield","contact","chi","self","monk",3,"utility","-"],
  ["return-missile","拨挡飞弹（反弹）","Return Missile","force","projectile","chi","target","monk",3,"attack","-","反弹飞弹","Deflect Missiles (Return)"],
  ["ki-fueled-attack","驭气以击","Ki-Fueled Attack","force","contact","chi","strike","monk",3,"utility","-"],
  ["quickened-healing","加速愈合","Quickened Healing","heal","aura","healing","self","monk",4,"heal","heal"],
  ["focused-aim","凝神聚气","Focused Aim","divination","rune","chi","self","monk",5,"utility","-"],
  ["stunning-strike","震慑拳","Stunning Strike","force","contact","chi","strike","monk",5,"save","-","气：震慑拳 Stunning Strike"],
  ["stillness-of-mind","心如止水","Stillness of Mind","protection","aura","chi","self","monk",7,"utility","-"],
  // warlock
  ["gaze-of-two-minds","共视感官","Gaze of Two Minds","divination","tether","eldritch","target","warlock",2,"utility","cast","魔能祈唤: 共视感官 Eldritch Invocations: Gaze of Two Minds"],
  ["rebuke-of-the-talisman","符令责斥","Rebuke of the Talisman","psychic","blast","witch","target","warlock",2,"damage","-","魔能祈唤：符令责斥Eldritch Invocation: Rebuke of the Talisman","@eldritch-invocationrebuke-of-the-talisman"],
  ["pact-of-the-talisman","符之魔契","Pact of the Talisman","protection","rune","eldritch","gear","warlock",3,"utility","cast"],
  ["pact-of-the-chain","链之魔契","Pact of the Chain","summon","tether","eldritch","focus","warlock",3,"summon","cast"],
  ["pact-of-the-blade","刃之魔契","Pact of the Blade","mark","weapon","eldritch","self","warlock",3,"utility","cast"],
  ["one-with-shadows","融身入影","One with Shadows","illusion","veil","dusk","self","warlock",5,"utility","cast","魔能祈唤: 融身入影 Eldritch Invocations: One with Shadows"],
  ["maddening-hex","癫狂巫咒","Maddening Hex","psychic","blast","witch","target","warlock",5,"damage","-","魔能祈唤:癫狂巫咒 Eldritch Invocations: Maddening Hex"],
  ["cloak-of-flies","飞蝇斗篷","Cloak of Flies","poison","swarm","poison","self","warlock",5,"utility","cast","魔能祈唤:飞蝇斗篷 Eldritch Invocations: Cloak of Flies"],
  ["tomb-of-levistus","莱维斯图斯之墓","Tomb of Levistus","cold","shield","ice","self","warlock",5,"heal","-","魔能祈唤:莱维斯图斯之墓 Eldritch Invocations: Tomb of Levistus"],
  ["eldritch-smite","魔能斩击","Eldritch Smite","force","weapon","eldritch","strike","warlock",5,"damage","-","魔能祈唤:魔能斩击 Eldritch Invocations: Eldritch Smite"],
  ["far-scribe","遥远音讯","Far Scribe","arcane","tether","eldritch","focus","warlock",5,"utility","cast","魔能祈唤：遥远音讯Eldritch Invocation:  Far Scribe","@eldritch-invocation-far-scribe"],
  ["protection-of-the-talisman","护符庇佑","Protection of the Talisman","protection","shield","eldritch","gear","warlock",7,"utility","-","魔能祈唤：护符庇佑Eldritch Invocation: Protection of the Talisman","@eldritch-invocationprotection-of-the-talisman"],
  ["ghostly-gaze","幽魂凝视","Ghostly Gaze","divination","veil","eldritch","self","warlock",7,"utility","cast","魔能祈唤:幽魂凝视 Eldritch Invocations: Ghostly Gaze"],
  ["gift-of-the-protectors","守护馈赠","Gift of the Protectors","protection","rune","eldritch","gear","warlock",9,"utility","cast","魔能祈唤：守护馈赠Eldritch Invocation: Gift of the Protectors","@eldritch-invocationgift-of-the-protectors"],
  // barbarian
  ["rage","狂暴","Rage","bless","aura","blood","self","barbarian",1,"utility","-"],
  ["reckless-attack","鲁莽攻击","Reckless Attack","mark","weapon","blood","self","barbarian",2,"utility","-"],
  // sorcerer
  ["font-of-magic","魔力泉涌","Font of Magic","arcane","vortex","arcane","self","sorcerer",2,"utility","cast"],
  ["careful-spell","谨慎法术","Careful Spell","arcane","shield","pearl","self","sorcerer",3,"utility","-","超魔法: 谨慎法术 Metamagic: Careful Spell"],
  ["subtle-spell","精妙法术","Subtle Spell","arcane","veil","silver","self","sorcerer",3,"utility","-","超魔法: 精妙法术 Metamagic: Subtle Spell"],
  ["twinned-spell","孪生法术","Twinned Spell","arcane","projectile","arcane","self","sorcerer",3,"utility","-","超魔法: 孪生法术 Metamagic: Twinned Spell"],
  ["empowered-spell","强效法术","Empowered Spell","arcane","blast","gold","self","sorcerer",3,"utility","-","超魔法: 强效法术 Metamagic: Empowered Spell"],
  ["heightened-spell","升阶法术","Heightened Spell","arcane","column","rose","self","sorcerer",3,"utility","-","超魔法: 升阶法术 Metamagic: Heightened Spell"],
  ["quickened-spell","瞬发施法","Quickened Spell","arcane","vortex","spark","self","sorcerer",3,"utility","-","超魔法: 瞬发施法 Metamagic: Quickened Spell","瞬发法术"],
  ["extended-spell","延效法术","Extended Spell","arcane","orbit","time","self","sorcerer",3,"utility","-","超魔法: 延效法术 Metamagic: Extended Spell"],
  ["distant-spell","远程法术","Distant Spell","arcane","beam","wind","self","sorcerer",3,"utility","-","超魔法: 远程法术 Metamagic: Distant Spell"],
  ["transmuted-spell","转化法术","Transmuted Spell","arcane","vortex","prism","self","sorcerer",3,"utility","-","超魔法：转化法术 Metamagic : Transmuted Spell","@metamagic--transmuted-spell"],
  ["seeking-spell","追踪法术","Seeking Spell","arcane","rune","arcane","self","sorcerer",3,"utility","-","超魔法：追踪法术 Metamagic : Seeking Spell","@metamagic-seeking-spell"],
  ["magical-guidance","魔法指引","Magical Guidance","divination","rune","pearl","self","sorcerer",5,"utility","-"],
  // bard
  ["bardic-inspiration","诗人激励","Bardic Inspiration","bless","tether","music","target","bard",1,"utility","cast"],
  ["song-of-rest","休憩曲","Song of Rest","heal","aura","healing","guard","bard",2,"heal","heal"],
  ["countercharm","反迷惑","Countercharm","protection","aura","music","self","bard",6,"utility","cast"],
  // druid
  ["druidic","德鲁伊语","Druidic","divination","rune","leaf","focus","druid",1,"utility save","cast"],
  ["wild-companion","荒野伙伴","Wild Companion","summon","orbit","leaf","focus","druid",2,"utility","cast"],
  ["wild-shape","荒野形态","Wild Shape","summon","aura","leaf","self","druid",2,"transform","cast"],
  // artificer
  ["magical-tinkering","魔法工艺","Magical Tinkering","arcane","rune","bronze","focus","artificer",1,"utility","cast"],
  ["the-right-tool-for-the-job","称手工具","The Right Tool for the Job","summon","weapon","bronze","self","artificer",3,"utility","cast"],
  ["flash-of-genius","灵光一闪","Flash of Genius","bless","rune","bronze","guard","artificer",7,"utility","-"],
  // rogue
  ["uncanny-dodge","直觉闪避","Uncanny Dodge","illusion","veil","silver","self","rogue",5,"utility","-"],
  // ranger
  ["tireless","不知疲倦","Tireless","heal","aura","time","self","ranger",10,"heal","-"],
  ["hide-in-plain-sight","遁术","Hide in Plain Sight","illusion","ground","earth","self","ranger",10,"utility","-"],
  ["natures-veil","自然面纱","Nature's Veil","illusion","veil","leaf","self","ranger",10,"utility","-"],
];

function record(row,feature) {
  const [identifier,cn,canonicalName,effect,variant,hue,anchor,classes] = row;
  const names = row.slice(feature ? 11 : 8);
  const aliases = new Set([cn,cn+' '+canonicalName,cn+canonicalName]);
  const identifiers = new Set();
  for (const name of names) {
    if (name.startsWith('@')) identifiers.add(name.slice(1));
    else aliases.add(name);
  }
  // The pack mixes singular and plural headings, full-width colons and
  // headings without spaces. Accept only complete, enumerated labels.
  if (feature) {
    const label = names.find(n=>/[:：]/.test(n));
    if (label) {
      const group = label.split(/[:：]/)[0].trim();
      const english = {战斗风格:['Fighting Style'],魔能祈唤:['Eldritch Invocation','Eldritch Invocations'],超魔法:['Metamagic'],气:['Ki']}[group] ?? [];
      for (const prefix of english) {
        aliases.add(prefix+': '+canonicalName);
        identifiers.add(prefix.toLowerCase().replaceAll(' ','-')+'-'+identifier);
      }
      aliases.add(group+'：'+cn);
    }
  }
  return Object.freeze({
    identifier,canonicalName,cn,effect,variant,hue,anchor,
    aliases:Object.freeze([...aliases]),identifiers:Object.freeze([...identifiers]),
    classScope10:Object.freeze(classes.split(' ')),source:'all-classes-10',coverage:'family',
    ...(feature ? {level:row[8],activityTypes:Object.freeze(row[9].split(' ')),motion:row[10]==='-'?null:row[10]} : {})
  });
}

export const classSpells = Object.freeze(spells.map(row=>record(row,false)));
export const classFeatures = Object.freeze(actions.map(row=>record(row,true)));

function illustration({identifier:id,effect,variant,hue,anchor,motion}) {
  return [id,{id,form:id,effect,variant,hue,anchor,motion,mark:'-'}];
}
export const classSpellArt = new Map(classSpells.map(illustration));
export const featureArt = new Map(classFeatures.map(illustration));
