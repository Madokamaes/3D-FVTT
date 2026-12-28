import {classFeatures, classSpells} from './class-performances.js';

// Display profiles for audited character spells. These records never grant a
// spell, create a condition, or calculate its result. Family coverage shares art.
const namedProfiles = new Set([
  "fireball", "fire-bolt", "magic-missile", "ray-of-frost", "guiding-bolt",
  "sacred-flame", "feign-death", "spirit-guardians", "divine-smite",
  "manifest-mind", "twilight-sanctuary", "radiant-form", "divine-intervention", "steps-of-night",
  "sneak-attack", "precision-strike", "dash", "disengage", "hide", "aim", "ensnare", "thorns", "wind", "rope-trick", "shadow-veil", "claw-strike"
]);

// The data block is generated from the read-only native roster. English and
// Chinese aliases are explicit, so a misleading substring cannot match a spell.
export const SPELL_CATALOG = Object.freeze([
  ...classSpells,
  Object.freeze({"identifier":"absorb-elements","canonicalName":"Absorb Elements","effect":"protection","coverage":"family","aliases":["吸收元素 Absorb Elements","吸收元素","吸收元素AbsorbElements"],"source":"audited-class-scope-10","classScope10":["wizard","ranger"]}),
  Object.freeze({"identifier":"acid-arrow","canonicalName":"Acid Arrow","effect":"acid","coverage":"family","aliases":["马友夫强酸箭 Acid Arrow","马友夫强酸箭"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"acid-splash","canonicalName":"Acid Splash","effect":"acid","coverage":"family","aliases":["酸液飞溅 Acid Splash","酸液飞溅","酸液飞溅AcidSplash"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"aganazzars-scorcher","canonicalName":"Aganazzar’s Scorcher","effect":"fire","coverage":"family","aliases":["阿迦纳萨喷火术 Aganazzar’s Scorcher","阿迦纳萨喷火术","阿迦纳萨喷火术Aganazzar’sScorcher"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"aid","canonicalName":"Aid","effect":"heal","coverage":"family","aliases":["援助术 Aid","援助术"],"source":"audited-native-roster","classScope10":["cleric","paladin","ranger"]}),
  Object.freeze({"identifier":"air-bubble","canonicalName":"Air Bubble","effect":"summon","coverage":"family","aliases":["空气泡泡 Air Bubble","空气泡泡"],"source":"audited-class-scope-10","classScope10":["wizard","ranger"]}),
  Object.freeze({"identifier":"alarm","canonicalName":"Alarm","effect":"protection","coverage":"family","aliases":["警报术 Alarm","警报术"],"source":"audited-class-scope-10","classScope10":["wizard","ranger"]}),
  Object.freeze({"identifier":"alter-self","canonicalName":"Alter Self","effect":"arcane","coverage":"family","aliases":["变身术 Alter Self","变身术","变身术AlterSelf"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"animal-friendship","canonicalName":"Animal Friendship","effect":"charm","coverage":"family","aliases":["化兽为友 Animal Friendship","化兽为友"],"source":"audited-class-scope-10","classScope10":["ranger"]}),
  Object.freeze({"identifier":"animal-messenger","canonicalName":"Animal Messenger","effect":"summon","coverage":"family","aliases":["动物信使 Animal Messenger","动物信使"],"source":"audited-class-scope-10","classScope10":["ranger"]}),
  Object.freeze({"identifier":"animate-dead","canonicalName":"Animate Dead","effect":"summon","coverage":"family","aliases":["活化死尸 Animate Dead","活化死尸","操纵死尸 Animate Dead"],"source":"audited-native-roster","classScope10":["wizard","cleric","paladin"]}),
  Object.freeze({"identifier":"animate-objects","canonicalName":"Animate Objects","effect":"summon","coverage":"family","aliases":["活化物件 Animate Objects","活化物件","活化物件AnimateObjects"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"antagonize","canonicalName":"Antagonize","effect":"psychic","coverage":"family","aliases":["敌意术 Antagonize","敌意术"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"arcane-eye","canonicalName":"Arcane Eye","effect":"divination","coverage":"family","aliases":["秘法眼 Arcane Eye","秘法眼"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"arcane-hand","canonicalName":"Arcane Hand","effect":"summon","coverage":"family","aliases":["毕格比之手 Arcane Hand","毕格比之手","毕格比之手ArcaneHand"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"arcane-lock","canonicalName":"Arcane Lock","effect":"protection","coverage":"family","aliases":["秘法锁 Arcane Lock","秘法锁"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"arcanists-magic-aura","canonicalName":"Arcanist's Magic Aura","effect":"illusion","coverage":"family","aliases":["涅斯图魔法灵光 Arcanist's Magic Aura","涅斯图魔法灵光"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"arms-of-hadar","canonicalName":"arms of hadar","effect":"necrotic","coverage":"family","aliases":["哈达之臂 arms of hadar","哈达之臂"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"ashardalons-stride","canonicalName":"Ashardalon's Stride","effect":"arcane","coverage":"family","aliases":["阿莎德隆奔行 Ashardalon's Stride","阿莎德隆奔行"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"augury","canonicalName":"Augury","effect":"divination","coverage":"family","aliases":["卜筮术 Augury","卜筮术"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"aura-of-life","canonicalName":"Aura of Life","effect":"heal","coverage":"family","aliases":["生命灵光 Aura of Life","生命灵光"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"aura-of-purity","canonicalName":"Aura of Purity","effect":"heal","coverage":"family","aliases":["净化灵光Aura of Purity","净化灵光"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"aura-of-vitality","canonicalName":"Aura of Vitality","effect":"heal","coverage":"family","aliases":["活力灵光Aura of Vitality","活力灵光"],"source":"audited-native-roster","classScope10":["cleric","paladin"]}),
  Object.freeze({"identifier":"bane","canonicalName":"Bane","effect":"charm","coverage":"family","aliases":["灾祸术 Bane","灾祸术"],"source":"audited-class-scope-10","classScope10":["cleric"]}),
  Object.freeze({"identifier":"banishment","canonicalName":"Banishment","effect":"teleport","coverage":"family","aliases":["放逐术 Banishment","放逐术","放逐术Banishment"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"barkskin","canonicalName":"Barkskin","effect":"arcane","coverage":"family","aliases":["树肤术 Barkskin","树肤术"],"source":"audited-class-scope-10","classScope10":["ranger"]}),
  Object.freeze({"identifier":"beacon-of-hope","canonicalName":"Beacon of Hope","effect":"protection","coverage":"family","aliases":["希望信标 Beacon of Hope","希望信标"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"beast-bond","canonicalName":"Beast Bond","effect":"divination","coverage":"family","aliases":["兽之联结Beast Bond","兽之联结"],"source":"audited-class-scope-10","classScope10":["ranger"]}),
  Object.freeze({"identifier":"beast-sense","canonicalName":"Beast Sense","effect":"divination","coverage":"family","aliases":["野兽知觉 Beast Sense","野兽知觉"],"source":"audited-class-scope-10","classScope10":["ranger"]}),
  Object.freeze({"identifier":"bestow-curse","canonicalName":"Bestow Curse","effect":"necrotic","coverage":"family","aliases":["降咒 Bestow Curse","降咒"],"source":"audited-native-roster","classScope10":["wizard","cleric","paladin"]}),
  Object.freeze({"identifier":"black-tentacles","canonicalName":"Black Tentacles","effect":"summon","coverage":"family","aliases":["艾伐黑触手 Black Tentacles","艾伐黑触手"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"blade-ward","canonicalName":"blade ward","effect":"protection","coverage":"family","aliases":["剑刃防护 blade ward","剑刃防护","剑刃防护bladeward"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"bless","canonicalName":"Bless","effect":"bless","coverage":"family","aliases":["祝福术 Bless","祝福术"],"source":"audited-native-roster","classScope10":["cleric","paladin"]}),
  Object.freeze({"identifier":"blight","canonicalName":"Blight","effect":"necrotic","coverage":"family","aliases":["枯萎术","枯萎术 Blight","枯萎术Blight"],"source":"future-explicit-profile","classScope10":["wizard"]}),
  Object.freeze({"identifier":"blinding-smite","canonicalName":"Blinding Smite","effect":"divine-smite","coverage":"family","aliases":["致盲斩 Blinding Smite","致盲斩"],"source":"audited-native-roster","classScope10":["paladin"]}),
  Object.freeze({"identifier":"blindnessdeafness","canonicalName":"Blindness/Deafness","effect":"necrotic","coverage":"family","aliases":["目盲术/耳聋术 Blindness/Deafness","目盲术/耳聋术","目盲/耳聋术 Blindness/Deafness","目盲/耳聋术Blindness/Deafness"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"blink","canonicalName":"Blink","effect":"teleport","coverage":"family","aliases":["闪现术 Blink","闪现术","闪现术Blink"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"blur","canonicalName":"Blur","effect":"illusion","coverage":"family","aliases":["朦胧术 Blur","朦胧术","朦胧术Blur"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"booming-bladetce","canonicalName":"Booming Blade（TCE）","effect":"thunder","coverage":"family","aliases":["轰雷剑 Booming Blade（TCE）","轰雷剑","轰雷剑BoomingBlade（TCE）"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"borrowed-knowledge","canonicalName":"Borrowed Knowledge","effect":"divination","coverage":"family","aliases":["借鉴才学 Borrowed Knowledge","借鉴才学"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"branding-smite","canonicalName":"Branding Smite","effect":"divine-smite","coverage":"family","aliases":["印记斩 Branding Smite","印记斩"],"source":"audited-native-roster","classScope10":["paladin"]}),
  Object.freeze({"identifier":"burning-hands","canonicalName":"Burning Hands","effect":"fire","coverage":"family","aliases":["燃烧之手 Burning Hands","燃烧之手","燃烧之手BurningHands"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"calm-emotions","canonicalName":"Calm Emotions","effect":"charm","coverage":"family","aliases":["安定心神 Calm Emotions","安定心神"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"catapult","canonicalName":"Catapult","effect":"force","coverage":"family","aliases":["弹射术 Catapult","弹射术","弹射Catapult"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"catnap","canonicalName":"Catnap","effect":"charm","coverage":"family","aliases":["假寐术Catnap","假寐术"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"cause-fear","canonicalName":"Cause Fear","effect":"fear","coverage":"family","aliases":["造成恐惧Cause Fear","造成恐惧"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"ceremony","canonicalName":"Ceremony","effect":"bless","coverage":"family","aliases":["典礼术Ceremony","典礼术"],"source":"audited-native-roster","classScope10":["cleric","paladin"]}),
  Object.freeze({"identifier":"charm-monster","canonicalName":"Charm Monster","effect":"charm","coverage":"family","aliases":["魅惑怪物 Charm Monster","魅惑怪物","魅惑怪物Charm Monster"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"charm-person","canonicalName":"Charm Person","effect":"charm","coverage":"family","aliases":["魅惑人类 Charm Person","魅惑人类","魅惑人类CharmPerson"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"chill-touch","canonicalName":"Chill Touch","effect":"necrotic","coverage":"family","aliases":["冻寒之触 Chill Touch","冻寒之触","冻寒之触ChillTouch"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"chromatic-orb","canonicalName":"Chromatic Orb","effect":"arcane","coverage":"family","aliases":["繁彩球 Chromatic Orb","繁彩球","繁彩球 ","繁彩球ChromaticOrb","繁彩球\tChromatic Orb"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"circle-of-power","canonicalName":"Circle of Power","effect":"protection","coverage":"family","aliases":["原力法阵 Circle of Power","原力法阵"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"clairvoyance","canonicalName":"Clairvoyance","effect":"divination","coverage":"family","aliases":["鹰眼术 Clairvoyance","鹰眼术","鹰眼术Clairvoyance"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"cloud-of-daggers","canonicalName":"Cloud of Daggers","effect":"cloud","coverage":"family","aliases":["匕首之云Cloud of Daggers","匕首之云","匕首之云CloudofDaggers"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"cloudkill","canonicalName":"Cloudkill","effect":"cloud","coverage":"family","aliases":["死云术 Cloudkill","死云术","死云术Cloudkill"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"color-spray","canonicalName":"Color Spray","effect":"illusion","coverage":"family","aliases":["七彩喷射 Color Spray","七彩喷射","七彩喷射ColorSpray"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"command","canonicalName":"Command","effect":"charm","coverage":"family","aliases":["命令术 Command","命令术"],"source":"audited-native-roster","classScope10":["cleric","paladin"]}),
  Object.freeze({"identifier":"commune","canonicalName":"Commune","effect":"divination","coverage":"family","aliases":["通神术 Commune","通神术"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"compelled-duel","canonicalName":"Compelled Duel","effect":"charm","coverage":"family","aliases":["强令对决 Compelled Duel","强令对决"],"source":"audited-native-roster","classScope10":["paladin"]}),
  Object.freeze({"identifier":"comprehend-languages","canonicalName":"Comprehend Languages","effect":"divination","coverage":"family","aliases":["通晓语言 Comprehend Languages","通晓语言","通晓语言ComprehendLanguages"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"cone-of-cold","canonicalName":"Cone of Cold","effect":"cold","coverage":"family","aliases":["寒冰锥 Cone of Cold","寒冰锥","寒冰锥ConeofCold"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"confusion","canonicalName":"Confusion","effect":"charm","coverage":"family","aliases":["困惑术","困惑术 Confusion","困惑术Confusion"],"source":"future-explicit-profile","classScope10":["wizard"]}),
  Object.freeze({"identifier":"conjure-elemental","canonicalName":"Conjure Elemental","effect":"summon","coverage":"family","aliases":["元素咒唤术 Conjure Elemental","元素咒唤术","召唤元素生物 Conjure Elemental"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"conjure-minor-elementals","canonicalName":"Conjure Minor Elementals","effect":"summon","coverage":"family","aliases":["次级元素咒唤术 Conjure Minor Elementals","次级元素咒唤术","召唤次级元素生物 Conjure Minor Elementals"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"contact-other-plane","canonicalName":"Contact Other Plane","effect":"divination","coverage":"family","aliases":["异界探知 Contact Other Plane","异界探知"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"contagion","canonicalName":"Contagion","effect":"poison","coverage":"family","aliases":["疫病术 Contagion","疫病术"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"continual-flame","canonicalName":"Continual Flame","effect":"fire","coverage":"family","aliases":["不灭明焰 Continual Flame","不灭明焰"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"control-flames","canonicalName":"Control Flames","effect":"fire","coverage":"family","aliases":["控火术 Control Flames","控火术","控火Control Flames","控火ControlFlames"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"control-water","canonicalName":"Control Water","effect":"arcane","coverage":"family","aliases":["操控水体 Control Water","操控水体"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"control-wind","canonicalName":"Control Wind","effect":"arcane","coverage":"family","aliases":["操控风力Control Wind","操控风力","操控风力ControlWind"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"cordon-of-arrows","canonicalName":"Cordon of Arrows","effect":"thorns","coverage":"family","aliases":["警戒箭阵 Cordon of Arrows","警戒箭阵","警戒之箭"],"source":"audited-native-roster","classScope10":["ranger"]}),
  Object.freeze({"identifier":"counterspell","canonicalName":"Counterspell","effect":"protection","coverage":"family","aliases":["法术反制 Counterspell","法术反制","法术反制Counterspell"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"create-bonfire","canonicalName":"Create Bonfire","effect":"fire","coverage":"family","aliases":["创造篝火Create Bonfire","创造篝火","创造篝火CreateBonfire"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"create-food-and-water","canonicalName":"Create Food and Water","effect":"arcane","coverage":"family","aliases":["造粮术 Create Food and Water","造粮术"],"source":"audited-native-roster","classScope10":["cleric","paladin"]}),
  Object.freeze({"identifier":"create-or-destroy-water","canonicalName":"Create or Destroy Water","effect":"arcane","coverage":"family","aliases":["造水术／枯水术 Create or Destroy Water","造水术／枯水术","造水/枯水术 Create or Destroy Water"],"source":"audited-class-scope-10","classScope10":["cleric"]}),
  Object.freeze({"identifier":"creation","canonicalName":"Creation","effect":"illusion","coverage":"family","aliases":["造物术 Creation","造物术","造物术Creation"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"crown-of-madness","canonicalName":"Crown of Madness","effect":"charm","coverage":"family","aliases":["疯狂冠冕Crown of Madness","疯狂冠冕"],"source":"audited-native-roster","classScope10":["wizard","paladin"]}),
  Object.freeze({"identifier":"crusaders-mantle","canonicalName":"Crusader's Mantle","effect":"bless","coverage":"family","aliases":["十字军披风 Crusader's Mantle","十字军披风"],"source":"audited-native-roster","classScope10":["paladin"]}),
  Object.freeze({"identifier":"cure-wounds","canonicalName":"Cure Wounds","effect":"heal","coverage":"family","aliases":["疗伤术 Cure Wounds","疗伤术"],"source":"audited-native-roster","classScope10":["cleric","paladin","ranger"]}),
  Object.freeze({"identifier":"dancing-lights","canonicalName":"Dancing Lights","effect":"arcane","coverage":"family","aliases":["舞光术 Dancing Lights","舞光术","舞光术DancingLights"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"danse-macabre","canonicalName":"Danse Macabre","effect":"summon","coverage":"family","aliases":["骷髅之舞Danse Macabre","骷髅之舞"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"darkness","canonicalName":"Darkness","effect":"illusion","coverage":"family","aliases":["黑暗术 Darkness","黑暗术","黑暗术Darkness"],"source":"audited-native-roster","classScope10":["wizard","paladin"]}),
  Object.freeze({"identifier":"darkvision","canonicalName":"Darkvision","effect":"arcane","coverage":"family","aliases":["黑暗视觉 Darkvision","黑暗视觉","黑暗视觉Darkvision"],"source":"audited-class-scope-10","classScope10":["wizard","ranger"]}),
  Object.freeze({"identifier":"dawn","canonicalName":"Dawn","effect":"sacred-flame","coverage":"family","aliases":["拂晓Dawn","拂晓"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"daylight","canonicalName":"Daylight","effect":"sacred-flame","coverage":"family","aliases":["昼明术 Daylight","昼明术","昼明术Daylight"],"source":"audited-native-roster","classScope10":["cleric","paladin"]}),
  Object.freeze({"identifier":"death-ward","canonicalName":"Death Ward","effect":"protection","coverage":"family","aliases":["防死结界 Death Ward","防死结界"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"detect-evil-and-good","canonicalName":"Detect Evil and Good","effect":"divination","coverage":"family","aliases":["侦测善恶 Detect Evil and Good","侦测善恶"],"source":"audited-native-roster","classScope10":["cleric","paladin"]}),
  Object.freeze({"identifier":"detect-magic","canonicalName":"Detect Magic","effect":"divination","coverage":"family","aliases":["侦测魔法 Detect Magic","侦测魔法","侦测魔法DetectMagic"],"source":"audited-native-roster","classScope10":["wizard","cleric","paladin","ranger"]}),
  Object.freeze({"identifier":"detect-poison-and-disease","canonicalName":"Detect Poison and Disease","effect":"divination","coverage":"family","aliases":["侦测毒性和疾病 Detect Poison and Disease","侦测毒性和疾病"],"source":"audited-native-roster","classScope10":["cleric","paladin","ranger"]}),
  Object.freeze({"identifier":"detect-thoughts","canonicalName":"Detect Thoughts","effect":"divination","coverage":"family","aliases":["侦测思想 Detect Thoughts","侦测思想","侦测思想DetectThoughts"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"dimension-door","canonicalName":"Dimension Door","effect":"teleport","coverage":"family","aliases":["任意门 Dimension Door","任意门","任意门DimensionDoor"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"disguise-self","canonicalName":"Disguise Self","effect":"illusion","coverage":"family","aliases":["易容术 Disguise Self","易容术","易容术DisguiseSelf"],"source":"audited-native-roster","classScope10":["wizard","ranger"]}),
  Object.freeze({"identifier":"dispel-evil-and-good","canonicalName":"Dispel Evil and Good","effect":"arcane","coverage":"family","aliases":["反制善恶 Dispel Evil and Good","反制善恶"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"dispel-magic","canonicalName":"Dispel Magic","effect":"arcane","coverage":"family","aliases":["解除魔法 Dispel Magic","解除魔法","解除魔法DispelMagic"],"source":"audited-native-roster","classScope10":["wizard","cleric","paladin"]}),
  Object.freeze({"identifier":"distort-value","canonicalName":"Distort Value","effect":"illusion","coverage":"family","aliases":["扭曲价值 Distort Value","扭曲价值"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"divination","canonicalName":"Divination","effect":"divination","coverage":"family","aliases":["预言术 Divination","预言术"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"divine-favor","canonicalName":"Divine Favor","effect":"bless","coverage":"family","aliases":["神恩 Divine Favor","神恩"],"source":"audited-native-roster","classScope10":["paladin"]}),
  Object.freeze({"identifier":"divine-smite","canonicalName":"Divine Smite","effect":"divine-smite","coverage":"named","aliases":["至圣斩","至圣斩 Divine Smite"],"source":"future-explicit-profile","scopeExcluded":true}),
  Object.freeze({"identifier":"dominate-person","canonicalName":"Dominate Person","effect":"charm","coverage":"family","aliases":["支配人类","支配人类 Dominate Person","支配人类DominatePerson"],"source":"future-explicit-profile","classScope10":["wizard"]}),
  Object.freeze({"identifier":"dragons-breath","canonicalName":"Dragon's Breath","effect":"arcane","coverage":"family","aliases":["龙息术Dragon's Breath","龙息术","龙息术Dragon'sBreath"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"dream","canonicalName":"Dream","effect":"psychic","coverage":"family","aliases":["托梦术 Dream","托梦术"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"dust-devil","canonicalName":"Dust Devil","effect":"cloud","coverage":"family","aliases":["龙卷尘暴 Dust Devil","龙卷尘暴","尘土恶魔Dust Devil","尘土恶魔DustDevil"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"earth-tremor","canonicalName":"Earth Tremor","effect":"force","coverage":"family","aliases":["地颤 Earth Tremor","地颤","地颤Earth Tremor","地动EarthTremor"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"earthbind","canonicalName":"Earthbind","effect":"arcane","coverage":"family","aliases":["地缚 Earthbind","地缚","地缚Earthbind"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"elemental-bane","canonicalName":"Elemental Bane","effect":"arcane","coverage":"family","aliases":["元素灾厄Elemental Bane","元素灾厄"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"elemental-weapon","canonicalName":"Elemental Weapon","effect":"mark","coverage":"family","aliases":["元素武器 Elemental Weapon","元素武器"],"source":"audited-native-roster","classScope10":["paladin"]}),
  Object.freeze({"identifier":"enemies-abound","canonicalName":"Enemies Abound","effect":"charm","coverage":"family","aliases":["敌群环绕Enemies Abound","敌群环绕","敌群环绕EnemiesAbound"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"enervation","canonicalName":"Enervation","effect":"necrotic","coverage":"family","aliases":["汲能术Enervation","汲能术"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"enhance-ability","canonicalName":"Enhance Ability","effect":"bless","coverage":"family","aliases":["强化属性 Enhance Ability","强化属性","强化属性EnhanceAbility"],"source":"audited-native-roster","classScope10":["wizard","cleric","ranger"]}),
  Object.freeze({"identifier":"enlargereduce","canonicalName":"Enlarge/Reduce","effect":"arcane","coverage":"family","aliases":["变巨/缩小术 Enlarge/Reduce","变巨/缩小术","变巨/缩小术Enlarge/Reduce"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"ensnaring-strike","canonicalName":"Ensnaring Strike","effect":"ensnare","coverage":"family","aliases":["诱捕打击 Ensnaring Strike","诱捕打击"],"source":"audited-native-roster","classScope10":["ranger"]}),
  Object.freeze({"identifier":"entangle","canonicalName":"Entangle","effect":"ensnare","coverage":"family","aliases":["纠缠术 Entangle","纠缠术"],"source":"audited-class-scope-10","classScope10":["ranger"]}),
  Object.freeze({"identifier":"erupting-earth","canonicalName":"Erupting Earth","effect":"force","coverage":"family","aliases":["土石喷发Erupting Earth","土石喷发","土石喷发EruptingEarth"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"expeditious-retreat","canonicalName":"Expeditious Retreat","effect":"bless","coverage":"family","aliases":["脚底抹油 Expeditious Retreat","脚底抹油","脚底摸油 Expeditious Retreat","脚底抹油ExpeditiousRetreat"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"fabricate","canonicalName":"Fabricate","effect":"arcane","coverage":"family","aliases":["鬼斧神工 Fabricate","鬼斧神工"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"faerie-fire","canonicalName":"Faerie Fire","effect":"mark","coverage":"family","aliases":["妖火 Faerie Fire","妖火"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"false-life","canonicalName":"False Life","effect":"heal","coverage":"family","aliases":["虚假生命 False Life","虚假生命","虚假生命FalseLife"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"far-step","canonicalName":"Far Step","effect":"teleport","coverage":"family","aliases":["渺远步Far Step","渺远步","渺远步FarStep"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"fast-friends","canonicalName":"Fast Friends","effect":"charm","coverage":"family","aliases":["快速交友 Fast Friends","快速交友","快速交友 Fast  Friends"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"fear","canonicalName":"Fear","effect":"fear","coverage":"family","aliases":["恐惧术 Fear","恐惧术","恐惧术Fear"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"feather-fall","canonicalName":"Feather Fall","effect":"bless","coverage":"family","aliases":["羽落术 Feather Fall","羽落术","羽落术FeatherFall"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"feign-death","canonicalName":"Feign Death","effect":"feign-death","coverage":"named","aliases":["假死术Feign Death","假死术"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"find-familiar","canonicalName":"Find Familiar","effect":"summon","coverage":"family","aliases":["寻获魔宠 Find Familiar","寻获魔宠","获得魔宠 Find Familiar"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"find-steed","canonicalName":"Find Steed","effect":"summon","coverage":"family","aliases":["寻获坐骑 Find Steed","寻获坐骑","召唤坐骑 Find Steed"],"source":"audited-native-roster","classScope10":["paladin"]}),
  Object.freeze({"identifier":"find-traps","canonicalName":"Find Traps","effect":"divination","coverage":"family","aliases":["寻找陷阱 Find Traps","寻找陷阱"],"source":"audited-native-roster","classScope10":["cleric","ranger"]}),
  Object.freeze({"identifier":"fire-bolt","canonicalName":"Fire Bolt","effect":"fire-bolt","coverage":"named","aliases":["火焰箭 Fire Bolt","火焰箭","火焰箭FireBolt"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"fire-shield","canonicalName":"Fire Shield","effect":"shield","coverage":"family","aliases":["火焰护盾 Fire Shield","火焰护盾","火焰护盾FireShield"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"fireball","canonicalName":"Fireball","effect":"fireball","coverage":"named","aliases":["火球术 Fireball","火球术","火球术Fireball"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"flame-arrows","canonicalName":"Flame Arrows","effect":"fire","coverage":"family","aliases":["烈焰箭矢 Flame Arrows","烈焰箭矢","火箭Flame Arrows","火箭FlameArrows","烈焰箭矢Flame Arrows"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"flame-strike","canonicalName":"Flame Strike","effect":"fire","coverage":"family","aliases":["焰击术 Flame Strike","焰击术"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"flaming-sphere","canonicalName":"Flaming Sphere","effect":"fire","coverage":"family","aliases":["炽焰法球 Flaming Sphere","炽焰法球","炽焰法球FlamingSphere"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"flock-of-familiars","canonicalName":"Flock of Familiars","effect":"summon","coverage":"family","aliases":["魔宠群 Flock of Familiars","魔宠群"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"fly","canonicalName":"Fly","effect":"bless","coverage":"family","aliases":["飞行术 Fly","飞行术","飞行术Fly"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"fog-cloud","canonicalName":"Fog Cloud","effect":"cloud","coverage":"family","aliases":["云雾术 Fog Cloud","云雾术","云雾术FogCloud"],"source":"audited-class-scope-10","classScope10":["wizard","ranger"]}),
  Object.freeze({"identifier":"freedom-of-movement","canonicalName":"Freedom of Movement","effect":"protection","coverage":"family","aliases":["行动自如 Freedom of Movement","行动自如"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"friends","canonicalName":"friends","effect":"charm","coverage":"family","aliases":["交友术 friends","交友术","交友术friends"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"frost-finger","canonicalName":"Frost Finger","effect":"cold","coverage":"family","aliases":["冷冻一指 Frost Finger","冷冻一指"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"frostbite","canonicalName":"Frostbite","effect":"cold","coverage":"family","aliases":["霜噬Frostbite","霜噬"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"galders-speedy-courier","canonicalName":"Galder's Speedy Courier","effect":"summon","coverage":"family","aliases":["加德尔急速邮差 Galder's Speedy Courier","加德尔急速邮差"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"galders-tower","canonicalName":"Galder's Tower","effect":"summon","coverage":"family","aliases":["加德尔高塔术 Galder's Tower","加德尔高塔术"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"gaseous-form","canonicalName":"Gaseous Form","effect":"illusion","coverage":"family","aliases":["气化形体 Gaseous Form","气化形体","气化形体GaseousForm"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"gate-seal","canonicalName":"Gate Seal","effect":"protection","coverage":"family","aliases":["界门封锁 Gate Seal","界门封锁"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"geas","canonicalName":"Geas","effect":"charm","coverage":"family","aliases":["指使术 Geas","指使术"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"gentle-repose","canonicalName":"Gentle Repose","effect":"necrotic","coverage":"family","aliases":["遗体防腐 Gentle Repose","遗体防腐"],"source":"audited-native-roster","classScope10":["wizard","cleric","paladin"]}),
  Object.freeze({"identifier":"glyph-of-warding","canonicalName":"Glyph of Warding","effect":"mark","coverage":"family","aliases":["守卫刻文 Glyph of Warding","守卫刻文","守卫刻纹","守卫刻纹 Glyph of Warding"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"goodberry","canonicalName":"Goodberry","effect":"arcane","coverage":"family","aliases":["神莓术 Goodberry","神莓术"],"source":"audited-class-scope-10","classScope10":["ranger"]}),
  Object.freeze({"identifier":"gravity-sinkhole","canonicalName":"Gravity Sinkhole","effect":"force","coverage":"family","aliases":["引力裂沟Gravity Sinkhole","引力裂沟"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"grease","canonicalName":"Grease","effect":"mark","coverage":"family","aliases":["油腻术 Grease","油腻术","油腻术Grease"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"greater-invisibility","canonicalName":"Greater Invisibility","effect":"illusion","coverage":"family","aliases":["高等隐形术 Greater Invisibility","高等隐形术","高等隐形术GreaterInvisibility"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"greater-restoration","canonicalName":"Greater Restoration","effect":"heal","coverage":"family","aliases":["高等复原术 Greater Restoration","高等复原术"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"green-flame-blade","canonicalName":"Green-Flame Blade","effect":"fire","coverage":"family","aliases":["翠炎剑 Green-Flame Blade","翠炎剑"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"green-flame-bladetce","canonicalName":"Green-Flame Blade（TCE）","effect":"fire","coverage":"family","aliases":["翠炎剑 Green-Flame Blade（TCE）","翠炎剑","翠炎剑Green-FlameBlade（TCE）"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"guardian-of-faith","canonicalName":"Guardian of Faith","effect":"summon","coverage":"family","aliases":["信仰守卫 Guardian of Faith","信仰守卫"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"guidance","canonicalName":"Guidance","effect":"bless","coverage":"family","aliases":["神导术 Guidance","神导术"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"guiding-bolt","canonicalName":"Guiding Bolt","effect":"guiding-bolt","coverage":"named","aliases":["光导箭 Guiding Bolt","光导箭","曳光弹 Guiding Bolt"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"gust","canonicalName":"Gust","effect":"arcane","coverage":"family","aliases":["舞风术 Gust","舞风术","舞风 Gust","舞风Gust"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"gust-of-wind","canonicalName":"Gust of Wind","effect":"wind","coverage":"family","aliases":["造风术 Gust of Wind","造风术","造风术GustofWind"],"source":"audited-native-roster","classScope10":["wizard","ranger"]}),
  Object.freeze({"identifier":"hail-of-thorns","canonicalName":"Hail of Thorns","effect":"thorns","coverage":"family","aliases":["棘雹术Hail of Thorns","棘雹术"],"source":"audited-native-roster","classScope10":["ranger"]}),
  Object.freeze({"identifier":"hallow","canonicalName":"Hallow","effect":"protection","coverage":"family","aliases":["圣居 Hallow","圣居"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"hallucinatory-terrain","canonicalName":"Hallucinatory Terrain","effect":"illusion","coverage":"family","aliases":["幻景 Hallucinatory Terrain","幻景"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"haste","canonicalName":"Haste","effect":"bless","coverage":"family","aliases":["加速术 Haste","加速术","加速术Haste"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"healing-spirit","canonicalName":"Healing Spirit","effect":"heal","coverage":"family","aliases":["治愈之魂Healing Spirit","治愈之魂"],"source":"audited-class-scope-10","classScope10":["ranger"]}),
  Object.freeze({"identifier":"healing-word","canonicalName":"Healing Word","effect":"heal","coverage":"family","aliases":["治愈真言 Healing Word","治愈真言"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"hellish-rebuke","canonicalName":"Hellish Rebuke","effect":"fire","coverage":"family","aliases":["炼狱叱喝 Hellish Rebuke","炼狱叱喝"],"source":"audited-native-roster","classScope10":["paladin"]}),
  Object.freeze({"identifier":"heroism","canonicalName":"Heroism","effect":"bless","coverage":"family","aliases":["英雄气概 Heroism","英雄气概"],"source":"audited-native-roster","classScope10":["paladin"]}),
  Object.freeze({"identifier":"hideous-laughter","canonicalName":"Hideous Laughter","effect":"charm","coverage":"family","aliases":["塔莎狂笑术 Hideous Laughter","塔莎狂笑术"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"hold-monster","canonicalName":"Hold Monster","effect":"charm","coverage":"family","aliases":["怪物定身术 Hold Monster","怪物定身术","怪物定身术HoldMonster"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"hold-person","canonicalName":"Hold Person","effect":"charm","coverage":"family","aliases":["人类定身术 Hold Person","人类定身术","人类定身术HoldPerson"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"holy-weapon","canonicalName":"Holy Weapon","effect":"mark","coverage":"family","aliases":["神圣武器Holy Weapon","神圣武器"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"hunters-mark","canonicalName":"Hunter's Mark","effect":"mark","coverage":"family","aliases":["猎人印记 Hunter's Mark","猎人印记"],"source":"audited-native-roster","classScope10":["ranger"]}),
  Object.freeze({"identifier":"hypnotic-pattern","canonicalName":"Hypnotic Pattern","effect":"illusion","coverage":"family","aliases":["催眠图纹 Hypnotic Pattern","催眠图纹","催眠图纹HypnoticPattern"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"ice-knife","canonicalName":"Ice Knife","effect":"cold","coverage":"family","aliases":["冰刃 Ice Knife","冰刃","冰刃Ice Knife","冰刃IceKnife"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"ice-storm","canonicalName":"Ice Storm","effect":"cold","coverage":"family","aliases":["冰风暴 Ice Storm","冰风暴","冰风暴IceStorm"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"identify","canonicalName":"Identify","effect":"divination","coverage":"family","aliases":["鉴定术 Identify","鉴定术"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"illusory-script","canonicalName":"Illusory Script","effect":"illusion","coverage":"family","aliases":["迷幻手稿 Illusory Script","迷幻手稿"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"immolation","canonicalName":"Immolation","effect":"fire","coverage":"family","aliases":["焚烧术 Immolation","焚烧术","焚烧Immolation"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"incite-greed","canonicalName":"Incite Greed","effect":"charm","coverage":"family","aliases":["鼓动贪欲 Incite Greed","鼓动贪欲","鼓动贪欲 Incite  Greed"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"infernal-calling","canonicalName":"Infernal Calling","effect":"summon","coverage":"family","aliases":["地狱呼唤Infernal Calling","地狱呼唤"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"infestation","canonicalName":"Infestation","effect":"poison","coverage":"family","aliases":["虫群孳生Infestation","虫群孳生"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"inflict-wounds","canonicalName":"Inflict Wounds","effect":"necrotic","coverage":"family","aliases":["致伤术 Inflict Wounds","致伤术"],"source":"audited-native-roster","classScope10":["cleric","paladin"]}),
  Object.freeze({"identifier":"insect-plague","canonicalName":"Insect Plague","effect":"cloud","coverage":"family","aliases":["疫病虫群 Insect Plague","疫病虫群","疫病虫群InsectPlague"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"intellect-fortress-tce","canonicalName":"Intellect Fortress","effect":"protection","coverage":"family","aliases":["智能壁垒 Intellect Fortress (TCE)","智能壁垒","智能壁垒IntellectFortress(TCE)"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"invisibility","canonicalName":"Invisibility","effect":"illusion","coverage":"family","aliases":["隐形术 Invisibility","隐形术","隐形术Invisibility"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"jims-glowing-coin","canonicalName":"Jim's Glowing Coin","effect":"charm","coverage":"family","aliases":["吉姆的发光硬币 Jim's Glowing Coin","吉姆的发光硬币"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"jims-magic-missile","canonicalName":"Jim's Magic Missile","effect":"arcane","coverage":"family","aliases":["吉姆的魔法飞弹 Jim's Magic Missile","吉姆的魔法飞弹"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"jump","canonicalName":"Jump","effect":"bless","coverage":"family","aliases":["跳跃术 Jump","跳跃术","跳跃术Jump"],"source":"audited-native-roster","classScope10":["wizard","ranger"]}),
  Object.freeze({"identifier":"kinetic-jaunt","canonicalName":"Kinetic Jaunt","effect":"bless","coverage":"family","aliases":["动力短行 Kinetic Jaunt","动力短行"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"knock","canonicalName":"Knock","effect":"arcane","coverage":"family","aliases":["敲击术 Knock","敲击术","敲击术Knock"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"legend-lore","canonicalName":"Legend Lore","effect":"divination","coverage":"family","aliases":["通晓传奇 Legend Lore","通晓传奇"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"leomunds-tiny-hut","canonicalName":"Leomund's Tiny Hut","effect":"protection","coverage":"family","aliases":["李欧蒙小屋 Leomund's Tiny Hut","李欧蒙小屋","李欧蒙小屋 Tiny Hut"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"lesser-restoration","canonicalName":"Lesser Restoration","effect":"heal","coverage":"family","aliases":["次级复原术 Lesser Restoration","次级复原术"],"source":"audited-native-roster","classScope10":["cleric","paladin","ranger"]}),
  Object.freeze({"identifier":"levitate","canonicalName":"Levitate","effect":"bless","coverage":"family","aliases":["浮空术 Levitate","浮空术","浮空术Levitate"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"life-transference","canonicalName":"Life Transference","effect":"necrotic","coverage":"family","aliases":["生命转换Life Transference","生命转换"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"light","canonicalName":"Light","effect":"sacred-flame","coverage":"family","aliases":["光亮术 Light","光亮术","光亮术Light"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"lightning-bolt","canonicalName":"Lightning Bolt","effect":"lightning","coverage":"family","aliases":["闪电束 Lightning Bolt","闪电束","闪电束LightningBolt","闪电术","闪电术 Lightning Bolt"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"lightning-lure","canonicalName":"Lightning Lure","effect":"lightning","coverage":"family","aliases":["闪电牵引 Lightning Lure","闪电牵引"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"lightning-luretce","canonicalName":"Lightning Lure（TCE）","effect":"lightning","coverage":"family","aliases":["闪电牵引 Lightning Lure（TCE）","闪电牵引","闪电牵引LightningLure（TCE）"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"locate-animals-or-plants","canonicalName":"Locate Animals or Plants","effect":"divination","coverage":"family","aliases":["动植物定位术 Locate Animals or Plants","动植物定位术"],"source":"audited-class-scope-10","classScope10":["ranger"]}),
  Object.freeze({"identifier":"locate-creature","canonicalName":"Locate Creature","effect":"divination","coverage":"family","aliases":["生物定位术 Locate Creature","生物定位术"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"locate-object","canonicalName":"Locate Object","effect":"divination","coverage":"family","aliases":["物件定位术 Locate Object","物件定位术"],"source":"audited-native-roster","classScope10":["wizard","cleric","paladin","ranger"]}),
  Object.freeze({"identifier":"longstrider","canonicalName":"Longstrider","effect":"bless","coverage":"family","aliases":["大步奔行 Longstrider","大步奔行"],"source":"audited-class-scope-10","classScope10":["wizard","ranger"]}),
  Object.freeze({"identifier":"mage-armor","canonicalName":"Mage Armor","effect":"shield","coverage":"family","aliases":["法师护甲 Mage Armor","法师护甲","法师护甲MageArmor","魔法护甲","魔法护甲 Mage Armor"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"mage-hand","canonicalName":"Mage Hand","effect":"summon","coverage":"family","aliases":["法师之手 Mage Hand","法师之手","法师之手MageHand"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"magic-circle","canonicalName":"Magic Circle","effect":"protection","coverage":"family","aliases":["防护法阵 Magic Circle","防护法阵"],"source":"audited-native-roster","classScope10":["wizard","cleric","paladin"]}),
  Object.freeze({"identifier":"magic-missile","canonicalName":"Magic Missile","effect":"magic-missile","coverage":"named","aliases":["魔法飞弹 Magic Missile","魔法飞弹","魔法飞弹MagicMissile"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"magic-mouth","canonicalName":"Magic Mouth","effect":"illusion","coverage":"family","aliases":["魔嘴术 Magic Mouth","魔嘴术"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"magic-weapon","canonicalName":"Magic Weapon","effect":"mark","coverage":"family","aliases":["魔化武器 Magic Weapon","魔化武器","魔化武器MagicWeapon"],"source":"audited-native-roster","classScope10":["wizard","paladin","ranger"]}),
  Object.freeze({"identifier":"major-image","canonicalName":"Major Image","effect":"illusion","coverage":"family","aliases":["高等幻影 Major Image","高等幻影","高等幻影MajorImage"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"mass-cure-wounds","canonicalName":"Mass Cure Wounds","effect":"heal","coverage":"family","aliases":["群体疗伤术 Mass Cure Wounds","群体疗伤术"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"mass-healing-word","canonicalName":"Mass Healing Word","effect":"heal","coverage":"family","aliases":["群体治愈真言 Mass Healing Word","群体治愈真言"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"maximilians-earthen-grasp","canonicalName":"Maximilian’s Earthen Grasp","effect":"force","coverage":"family","aliases":["麦克斯米利安的地之攫Maximilian’s Earthen Grasp","麦克斯米利安的地之攫","麦克斯米利安的地之攫Maximilian’sEarthenGrasp"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"meld-into-stone","canonicalName":"Meld into Stone","effect":"arcane","coverage":"family","aliases":["融身入石 Meld into Stone","融身入石"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"melfs-minute-meteors","canonicalName":"Melf’s Minute Meteors","effect":"fire","coverage":"family","aliases":["马友夫微流星Melf’s Minute Meteors","马友夫微流星","马友夫微流星Melf’sMinuteMeteors"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"mending","canonicalName":"Mending","effect":"arcane","coverage":"family","aliases":["修复术 Mending","修复术","修复术Mending"],"source":"audited-class-scope-10","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"message","canonicalName":"Message","effect":"arcane","coverage":"family","aliases":["传讯术 Message","传讯术","传讯术Message"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"mind-slivertce","canonicalName":"Mind Sliver（TCE）","effect":"psychic","coverage":"family","aliases":["心灵之楔 Mind Sliver（TCE）","心灵之楔","心灵之楔MindSliver（TCE）"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"mind-spike","canonicalName":"Mind Spike","effect":"psychic","coverage":"family","aliases":["心灵尖刺Mind Spike","心灵尖刺","心灵尖刺MindSpike"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"minor-illusion","canonicalName":"Minor Illusion","effect":"illusion","coverage":"family","aliases":["次级幻影 Minor Illusion","次级幻影","次级幻影MinorIllusion"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"mirror-image","canonicalName":"Mirror Image","effect":"illusion","coverage":"family","aliases":["镜影术 Mirror Image","镜影术","镜影术MirrorImage"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"mislead","canonicalName":"Mislead","effect":"illusion","coverage":"family","aliases":["假象术 Mislead","假象术"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"misty-step","canonicalName":"Misty Step","effect":"teleport","coverage":"family","aliases":["迷踪步 Misty Step","迷踪步","迷踪步MistyStep"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"modify-memory","canonicalName":"Modify Memory","effect":"charm","coverage":"family","aliases":["篡改记忆 Modify Memory","篡改记忆"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"mold-earth","canonicalName":"Mold Earth","effect":"arcane","coverage":"family","aliases":["塑土术 Mold Earth","塑土术","塑土Mold Earth","塑土MoldEarth"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"moonbeam","canonicalName":"Moonbeam","effect":"sacred-flame","coverage":"family","aliases":["月华之光 Moonbeam","月华之光"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"mordenkainens-faithful-hound","canonicalName":"Mordenkainen's Faithful Hound","effect":"summon","coverage":"family","aliases":["魔邓肯忠犬 Mordenkainen's Faithful Hound","魔邓肯忠犬","摩登肯忠犬 Faithful Hound"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"mordenkainens-private-sanctum","canonicalName":"Mordenkainen's Private Sanctum","effect":"protection","coverage":"family","aliases":["魔邓肯私人密室 Mordenkainen's Private Sanctum","魔邓肯私人密室","摩登肯私人密室 Private Sanctum"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"motivational-speech","canonicalName":"Motivational Speech","effect":"bless","coverage":"family","aliases":["励志演讲 Motivational Speech","励志演讲"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"nathairs-mischief","canonicalName":"Nathair's Mischief","effect":"illusion","coverage":"family","aliases":["纳撒尔恶作剧 Nathair's Mischief","纳撒尔恶作剧"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"negative-energy-flood","canonicalName":"Negative Energy Flood","effect":"necrotic","coverage":"family","aliases":["负能量洪流Negative Energy Flood","负能量洪流"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"nondetection","canonicalName":"Nondetection","effect":"protection","coverage":"family","aliases":["回避侦测 Nondetection","回避侦测"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"pass-without-trace","canonicalName":"Pass without Trace","effect":"shadow-veil","coverage":"family","aliases":["行动无踪 Pass without Trace","行动无踪"],"source":"audited-native-roster","classScope10":["ranger"]}),
  Object.freeze({"identifier":"passwall","canonicalName":"Passwall","effect":"arcane","coverage":"family","aliases":["穿墙术 Passwall","穿墙术"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"phantasmal-force","canonicalName":"phantasmal force","effect":"illusion","coverage":"family","aliases":["魅影之力 phantasmal force","魅影之力"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"phantasmal-killer","canonicalName":"Phantasmal Killer","effect":"fear","coverage":"family","aliases":["魅影杀手 Phantasmal Killer","魅影杀手"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"phantom-steed","canonicalName":"Phantom Steed","effect":"illusion","coverage":"family","aliases":["魅影驹 Phantom Steed","魅影驹"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"planar-binding","canonicalName":"Planar Binding","effect":"arcane","coverage":"family","aliases":["异界誓缚 Planar Binding","异界誓缚"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"poison-spray","canonicalName":"Poison Spray","effect":"poison","coverage":"family","aliases":["毒气喷溅 Poison Spray","毒气喷溅","毒气喷溅PoisonSpray"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"polymorph","canonicalName":"Polymorph","effect":"arcane","coverage":"family","aliases":["变形术 Polymorph","变形术","变形术Polymorph"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"power-word-heal","canonicalName":"Power Word Heal","effect":"heal","coverage":"family","aliases":["律令医疗","律令医疗 Power Word Heal"],"source":"future-explicit-profile","scopeExcluded":true}),
  Object.freeze({"identifier":"prayer-of-healing","canonicalName":"Prayer of Healing","effect":"heal","coverage":"family","aliases":["治疗祷言 Prayer of Healing","治疗祷言"],"source":"audited-native-roster","classScope10":["cleric","paladin"]}),
  Object.freeze({"identifier":"prestidigitation","canonicalName":"Prestidigitation","effect":"arcane","coverage":"family","aliases":["魔法伎俩 Prestidigitation","魔法伎俩","魔法伎俩Prestidigitation"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"protection-from-energy","canonicalName":"Protection from Energy","effect":"protection","coverage":"family","aliases":["防护能量伤害 Protection from Energy","防护能量伤害","防护能量伤害ProtectionfromEnergy"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"protection-from-evil-and-good","canonicalName":"Protection from Evil and Good","effect":"protection","coverage":"family","aliases":["防护善恶 Protection from Evil and Good","防护善恶"],"source":"audited-native-roster","classScope10":["wizard","cleric","paladin"]}),
  Object.freeze({"identifier":"protection-from-poison","canonicalName":"Protection from Poison","effect":"protection","coverage":"family","aliases":["防护毒素 Protection from Poison","防护毒素"],"source":"audited-native-roster","classScope10":["cleric","paladin","ranger"]}),
  Object.freeze({"identifier":"purify-food-and-drink","canonicalName":"Purify Food and Drink","effect":"arcane","coverage":"family","aliases":["净化食粮 Purify Food and Drink","净化食粮"],"source":"audited-native-roster","classScope10":["cleric","paladin"]}),
  Object.freeze({"identifier":"pyrotechnics","canonicalName":"Pyrotechnics","effect":"arcane","coverage":"family","aliases":["烟火术 Pyrotechnics","烟火术","烟火Pyrotechnics"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"raise-dead","canonicalName":"Raise Dead","effect":"heal","coverage":"family","aliases":["死者复活 Raise Dead","死者复活"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"raulothims-psychic-lance","canonicalName":"Raulothim's Psychic Lance","effect":"psychic","coverage":"family","aliases":["劳洛希姆心灵长枪 Raulothim's Psychic Lance","劳洛希姆心灵长枪"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"ray-of-enfeeblement","canonicalName":"Ray of Enfeeblement","effect":"necrotic","coverage":"family","aliases":["衰弱射线 Ray of Enfeeblement","衰弱射线"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"ray-of-frost","canonicalName":"Ray of Frost","effect":"ray-of-frost","coverage":"named","aliases":["冷冻射线","冷冻射线 Ray of Frost","冷冻射线RayofFrost"],"source":"future-explicit-profile","classScope10":["wizard"]}),
  Object.freeze({"identifier":"ray-of-sickness","canonicalName":"Ray of Sickness","effect":"poison","coverage":"family","aliases":["致病射线 Ray of Sickness","致病射线","致病射线RayofSickness"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"remove-curse","canonicalName":"Remove Curse","effect":"heal","coverage":"family","aliases":["移除诅咒 Remove Curse","移除诅咒"],"source":"audited-native-roster","classScope10":["wizard","cleric","paladin"]}),
  Object.freeze({"identifier":"resilient-sphere","canonicalName":"Resilient Sphere","effect":"shield","coverage":"family","aliases":["欧提路克弹力法球 Resilient Sphere","欧提路克弹力法球"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"resistance","canonicalName":"Resistance","effect":"protection","coverage":"family","aliases":["提升抗性 Resistance","提升抗性"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"revivify","canonicalName":"Revivify","effect":"heal","coverage":"family","aliases":["回生术 Revivify","回生术"],"source":"audited-native-roster","classScope10":["cleric","paladin"]}),
  Object.freeze({"identifier":"rimes-binding-ice","canonicalName":"Rime's Binding Ice","effect":"cold","coverage":"family","aliases":["雾凇霜缚 Rime's Binding Ice","雾凇霜缚","莱姆束缚之霜 Rime's Binding Ice"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"rope-trick","canonicalName":"Rope Trick","effect":"rope-trick","coverage":"named","aliases":["魔绳术 Rope Trick","魔绳术"],"source":"audited-native-roster","classScope10":["wizard","ranger"]}),
  Object.freeze({"identifier":"sacred-flame","canonicalName":"Sacred Flame","effect":"sacred-flame","coverage":"named","aliases":["圣火术","圣火术 Sacred Flame"],"source":"future-explicit-profile","classScope10":["cleric"]}),
  Object.freeze({"identifier":"sanctuary","canonicalName":"Sanctuary","effect":"protection","coverage":"family","aliases":["庇护术 Sanctuary","庇护术"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"scorching-ray","canonicalName":"Scorching Ray","effect":"fire","coverage":"family","aliases":["灼热射线 Scorching Ray","灼热射线","灼热射线ScorchingRay"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"scrying","canonicalName":"Scrying","effect":"divination","coverage":"family","aliases":["探知 Scrying","探知"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"searing-smite","canonicalName":"Searing Smite","effect":"fire","coverage":"family","aliases":["炽焰斩Searing Smite","炽焰斩"],"source":"audited-native-roster","classScope10":["paladin","ranger"]}),
  Object.freeze({"identifier":"secret-chest","canonicalName":"Secret Chest","effect":"summon","coverage":"family","aliases":["李欧蒙秘藏箱 Secret Chest","李欧蒙秘藏箱"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"see-invisibility","canonicalName":"See Invisibility","effect":"divination","coverage":"family","aliases":["识破隐形 See Invisibility","识破隐形","识破隐形SeeInvisibility"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"seeming","canonicalName":"Seeming","effect":"illusion","coverage":"family","aliases":["伪装术 Seeming","伪装术","伪装术Seeming"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"sending","canonicalName":"Sending","effect":"arcane","coverage":"family","aliases":["短讯术 Sending","短讯术"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"shadow-blade","canonicalName":"Shadow Blade","effect":"mark","coverage":"family","aliases":["幽影刃Shadow Blade","幽影刃","幽影刃ShadowBlade"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"shape-water","canonicalName":"Shape Water","effect":"arcane","coverage":"family","aliases":["操水术 Shape Water","操水术","操水Shape Water","塑水ShapeWater"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"shatter","canonicalName":"Shatter","effect":"thunder","coverage":"family","aliases":["粉碎音波 Shatter","粉碎音波","粉碎音波Shatter"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"shield","canonicalName":"Shield","effect":"shield","coverage":"family","aliases":["护盾术 Shield","护盾术","护盾术Shield"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"shield-of-faith","canonicalName":"Shield of Faith","effect":"shield","coverage":"family","aliases":["虔诚护盾 Shield of Faith","虔诚护盾"],"source":"audited-native-roster","classScope10":["cleric","paladin"]}),
  Object.freeze({"identifier":"shocking-grasp","canonicalName":"Shocking Grasp","effect":"lightning","coverage":"family","aliases":["电爪 Shocking Grasp","电爪","电爪ShockingGrasp"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"sickening-radiance","canonicalName":"Sickening Radiance","effect":"sacred-flame","coverage":"family","aliases":["致病辐射Sickening Radiance","致病辐射","致病辐射SickeningRadiance"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"silence","canonicalName":"Silence","effect":"illusion","coverage":"family","aliases":["沉默术 Silence","沉默术"],"source":"audited-native-roster","classScope10":["cleric","ranger"]}),
  Object.freeze({"identifier":"silent-image","canonicalName":"Silent Image","effect":"illusion","coverage":"family","aliases":["无声幻影 Silent Image","无声幻影","无声幻影SilentImage"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"silvery-barbs","canonicalName":"Silvery Barbs","effect":"charm","coverage":"family","aliases":["银光锐语 Silvery Barbs","银光锐语"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"skill-empowerment","canonicalName":"Skill Empowerment","effect":"arcane","coverage":"family","aliases":["授予技能Skill Empowerment","授予技能","授予技能SkillEmpowerment"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"skywrite","canonicalName":"Skywrite","effect":"arcane","coverage":"family","aliases":["写入空中Skywrite","写入空中"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"sleep","canonicalName":"Sleep","effect":"charm","coverage":"family","aliases":["睡眠术 Sleep","睡眠术","睡眠术Sleep"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"sleet-storm","canonicalName":"Sleet Storm","effect":"cloud","coverage":"family","aliases":["雪雨暴 Sleet Storm","雪雨暴","雪雨暴SleetStorm"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"slow","canonicalName":"Slow","effect":"arcane","coverage":"family","aliases":["缓慢术 Slow","缓慢术","缓慢术Slow"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"snare","canonicalName":"Snare","effect":"ensnare","coverage":"family","aliases":["圈套术 Snare","圈套术","圈套术Snare","魔法圈套Snare"],"source":"audited-native-roster","classScope10":["wizard","ranger"]}),
  Object.freeze({"identifier":"snillocs-snowball-swarm","canonicalName":"Snilloc’s Snowball Swarm","effect":"cold","coverage":"family","aliases":["史尼洛雪球群 Snilloc’s Snowball Swarm","史尼洛雪球群","史尼洛雪球群Snilloc’sSnowballSwarm"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"spare-the-dying","canonicalName":"Spare the Dying","effect":"heal","coverage":"family","aliases":["维生术 Spare the Dying","维生术"],"source":"audited-class-scope-10","classScope10":["cleric"]}),
  Object.freeze({"identifier":"speak-with-animals","canonicalName":"Speak with Animals","effect":"divination","coverage":"family","aliases":["动物交谈 Speak with Animals","动物交谈"],"source":"audited-class-scope-10","classScope10":["ranger"]}),
  Object.freeze({"identifier":"speak-with-dead","canonicalName":"Speak with Dead","effect":"necrotic","coverage":"family","aliases":["死者交谈 Speak with Dead","死者交谈"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"spider-climb","canonicalName":"Spider Climb","effect":"bless","coverage":"family","aliases":["蛛行术 Spider Climb","蛛行术","蛛行术SpiderClimb"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"spike-growth","canonicalName":"Spike Growth","effect":"thorns","coverage":"family","aliases":["荆棘丛生 Spike Growth","荆棘丛生"],"source":"audited-class-scope-10","classScope10":["ranger"]}),
  Object.freeze({"identifier":"spirit-guardians","canonicalName":"Spirit Guardians","effect":"spirit-guardians","coverage":"named","aliases":["灵体卫士 Spirit Guardians","灵体卫士"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"spirit-of-death","canonicalName":"Spirit of Death","effect":"summon","coverage":"family","aliases":["死神灵魄 Spirit of Death","死神灵魄"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"spirit-shroud","canonicalName":"Spirit Shroud","effect":"necrotic","coverage":"family","aliases":["魂灵环绕","魂灵环绕 Spirit Shroud"],"source":"future-explicit-profile","scopeExcluded":true}),
  Object.freeze({"identifier":"spirit-shroud-tce","canonicalName":"Spirit Shroud","effect":"necrotic","coverage":"family","aliases":["魂灵环绕 Spirit Shroud (TCE)","魂灵环绕"],"source":"audited-native-roster","classScope10":["wizard","cleric","paladin"]}),
  Object.freeze({"identifier":"spiritual-weapon","canonicalName":"Spiritual Weapon","effect":"force","coverage":"family","aliases":["灵体武器 Spiritual Weapon","灵体武器"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"spray-of-cards","canonicalName":"Spray of Cards","effect":"force","coverage":"family","aliases":["卡牌喷射 Spray of Cards","卡牌喷射"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"steel-wind-strike","canonicalName":"Steel Wind Strike","effect":"force","coverage":"family","aliases":["钢风斩Steel Wind Strike","钢风斩"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"stinking-cloud","canonicalName":"Stinking Cloud","effect":"summon","coverage":"family","aliases":["臭云术 Stinking Cloud","臭云术","臭云术StinkingCloud"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"stone-shape","canonicalName":"Stone Shape","effect":"arcane","coverage":"family","aliases":["塑石术 Stone Shape","塑石术"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"stoneskin","canonicalName":"Stoneskin","effect":"protection","coverage":"family","aliases":["石肤术 Stoneskin","石肤术","石肤术Stoneskin"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"storm-sphere","canonicalName":"Storm Sphere","effect":"force","coverage":"family","aliases":["暴风法球Storm Sphere","暴风法球","暴风球Storm Sphere","暴风球StormSphere"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"suggestion","canonicalName":"Suggestion","effect":"charm","coverage":"family","aliases":["暗示术 Suggestion","暗示术","暗示术Suggestion"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"summon-aberration-tce","canonicalName":"Summon Aberration","effect":"summon","coverage":"family","aliases":["异怪召唤术 Summon Aberration (TCE)","异怪召唤术"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"summon-beast-tce","canonicalName":"Summon Beast","effect":"summon","coverage":"family","aliases":["野兽召唤术 Summon Beast (TCE)","野兽召唤术"],"source":"audited-class-scope-10","classScope10":["ranger"]}),
  Object.freeze({"identifier":"summon-celestial","canonicalName":"Summon Celestial","effect":"summon","coverage":"family","aliases":["天界召唤术","天界召唤术 Summon Celestial"],"source":"future-explicit-profile","scopeExcluded":true}),
  Object.freeze({"identifier":"summon-celestial-tce","canonicalName":"Summon Celestial","effect":"summon","coverage":"family","aliases":["天界召唤术 Summon Celestial (TCE)","天界召唤术"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"summon-construct-tce","canonicalName":"Summon Construct","effect":"summon","coverage":"family","aliases":["构装召唤术 Summon Construct (TCE)","构装召唤术","构装体召唤术 Summon Construct (TCE)"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"summon-draconic-spirit","canonicalName":"Summon Draconic Spirit","effect":"summon","coverage":"family","aliases":["龙类灵魄召唤术 Summon Draconic Spirit","龙类灵魄召唤术","龙类精魂召唤术 Summon Draconic Spirit"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"summon-elemental-tce","canonicalName":"Summon Elemental","effect":"summon","coverage":"family","aliases":["元素召唤术 Summon Elemental (TCE)","元素召唤术"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"summon-fey-tce","canonicalName":"Summon Fey","effect":"summon","coverage":"family","aliases":["精类召唤术 Summon Fey (TCE)","精类召唤术"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"summon-greater-demon","canonicalName":"Summon Greater Demon","effect":"summon","coverage":"family","aliases":["高阶恶魔召唤术 Summon Greater Demon","高阶恶魔召唤术","召唤高等恶魔Summon Greater Demon"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"summon-lesser-demon","canonicalName":"Summon Lesser Demon","effect":"summon","coverage":"family","aliases":["低阶恶魔召唤术 Summon Lesser Demon","低阶恶魔召唤术","召唤次级恶魔Summon Lesser Demon"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"summon-shadowspawn-tce","canonicalName":"Summon Shadowspawn","effect":"summon","coverage":"family","aliases":["暗影衍体召唤术 Summon Shadowspawn (TCE)","暗影衍体召唤术"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"summon-undead-tce","canonicalName":"Summon Undead","effect":"summon","coverage":"family","aliases":["亡灵召唤术 Summon Undead (TCE)","亡灵召唤术"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"sunbeam","canonicalName":"Sunbeam","effect":"sacred-flame","coverage":"family","aliases":["阳炎射线","阳炎射线 Sunbeam"],"source":"future-explicit-profile","scopeExcluded":true}),
  Object.freeze({"identifier":"sunburst","canonicalName":"Sunburst","effect":"sacred-flame","coverage":"family","aliases":["阳炎爆","阳炎爆 Sunburst"],"source":"future-explicit-profile","scopeExcluded":true}),
  Object.freeze({"identifier":"sword-burst","canonicalName":"Sword Burst","effect":"force","coverage":"family","aliases":["剑刃爆发 Sword Burst","剑刃爆发"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"sword-burst-tce","canonicalName":"Sword Burst","effect":"force","coverage":"family","aliases":["剑刃爆发 Sword Burst (TCE)","剑刃爆发","剑刃爆发SwordBurst(TCE)"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"synaptic-static","canonicalName":"Synaptic Static","effect":"psychic","coverage":"family","aliases":["突触静止Synaptic Static","突触静止","突触静止SynapticStatic"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"tashas-caustic-brew-tce","canonicalName":"Tasha’s Caustic Brew","effect":"acid","coverage":"family","aliases":["塔莎酸蚀酿 Tasha’s Caustic Brew (TCE)","塔莎酸蚀酿","塔莎酸蚀酿Tasha’sCausticBrew(TCE)"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"tashas-mind-whip","canonicalName":"Tasha's Mind Whip","effect":"psychic","coverage":"family","aliases":["塔莎心灵鞭","塔莎心灵鞭 Tasha's Mind Whip"],"source":"future-explicit-profile","scopeExcluded":true}),
  Object.freeze({"identifier":"tashas-mind-whip-tce","canonicalName":"Tasha’s Mind Whip","effect":"psychic","coverage":"family","aliases":["塔莎心灵鞭 Tasha’s Mind Whip (TCE)","塔莎心灵鞭","塔莎心灵鞭Tasha’sMindWhip(TCE)","塔莎心灵鞭 Tasha’s Mind Whip  (TCE)"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"telekinesis","canonicalName":"Telekinesis","effect":"arcane","coverage":"family","aliases":["心灵遥控 Telekinesis","心灵遥控","心灵遥控Telekinesis"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"telepathic-bond","canonicalName":"Telepathic Bond","effect":"divination","coverage":"family","aliases":["拉瑞心灵联结 Telepathic Bond","拉瑞心灵联结"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"teleportation-circle","canonicalName":"Teleportation Circle","effect":"teleport","coverage":"family","aliases":["传送法阵 Teleportation Circle","传送法阵","传送法阵TeleportationCircle"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"tensers-floating-disk","canonicalName":"Tenser's Floating Disk","effect":"summon","coverage":"family","aliases":["谭森浮碟术Tenser's Floating Disk","谭森浮碟术","谭森浮碟术 "],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"thaumaturgy","canonicalName":"Thaumaturgy","effect":"arcane","coverage":"family","aliases":["奇术 Thaumaturgy","奇术"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"thunder-step","canonicalName":"Thunder Step","effect":"teleport","coverage":"family","aliases":["雷霆步Thunder Step","雷霆步","雷霆步ThunderStep"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"thunderclap","canonicalName":"Thunderclap","effect":"thunder","coverage":"family","aliases":["鸣雷破Thunderclap","鸣雷破"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"thunderous-smite","canonicalName":"Thunderous Smite","effect":"thunder","coverage":"family","aliases":["雷鸣斩 Thunderous Smite","雷鸣斩"],"source":"audited-native-roster","classScope10":["paladin"]}),
  Object.freeze({"identifier":"thunderwave","canonicalName":"Thunderwave","effect":"thunder","coverage":"family","aliases":["雷鸣波 Thunderwave","雷鸣波","雷鸣波Thunderwave"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"tidal-wave","canonicalName":"Tidal Wave","effect":"force","coverage":"family","aliases":["潮涌Tidal Wave","潮涌","潮涌TidalWave"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"tiny-servant","canonicalName":"Tiny Servant","effect":"arcane","coverage":"family","aliases":["迷你仆役Tiny Servant","迷你仆役"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"toll-the-dead","canonicalName":"Toll the Dead","effect":"necrotic","coverage":"family","aliases":["亡者丧钟Toll the Dead","亡者丧钟","亡者丧钟 Toll the Dead"],"source":"audited-class-scope-10","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"tongues","canonicalName":"Tongues","effect":"divination","coverage":"family","aliases":["巧言术 Tongues","巧言术","巧言术Tongues"],"source":"audited-native-roster","classScope10":["wizard","cleric"]}),
  Object.freeze({"identifier":"transmute-rock","canonicalName":"Transmute Rock","effect":"force","coverage":"family","aliases":["转化岩石Transmute Rock","转化岩石"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"true-strike","canonicalName":"True Strike","effect":"divination","coverage":"family","aliases":["克敌机先 True Strike","克敌机先","克敌机先TrueStrike"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"unseen-servant","canonicalName":"Unseen Servant","effect":"summon","coverage":"family","aliases":["隐形仆役 Unseen Servant","隐形仆役"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"vampiric-touch","canonicalName":"Vampiric Touch","effect":"necrotic","coverage":"family","aliases":["吸血鬼之触 Vampiric Touch","吸血鬼之触","吸血鬼之触VampiricTouch"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"vitriolic-sphere","canonicalName":"Vitriolic Sphere","effect":"acid","coverage":"family","aliases":["浓酸球Vitriolic Sphere","浓酸球","浓酸球VitriolicSphere"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"vortex-warp","canonicalName":"Vortex Warp","effect":"teleport","coverage":"family","aliases":["涡旋翘曲 Vortex Warp","涡旋翘曲"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"wall-of-fire","canonicalName":"Wall of Fire","effect":"wall","coverage":"family","aliases":["火墙术 Wall of Fire","火墙术","火墙术WallofFire"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"wall-of-force","canonicalName":"Wall of Force","effect":"wall","coverage":"family","aliases":["力场墙 Wall of Force","力场墙"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"wall-of-light","canonicalName":"Wall of Light","effect":"wall","coverage":"family","aliases":["光墙Wall of Light","光墙","光墙WallofLight"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"wall-of-sand","canonicalName":"Wall of Sand","effect":"wall","coverage":"family","aliases":["沙墙Wall of Sand","沙墙"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"wall-of-stone","canonicalName":"Wall of Stone","effect":"wall","coverage":"family","aliases":["石墙术 Wall of Stone","石墙术","石墙术WallofStone"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"wall-of-water","canonicalName":"Wall of Water","effect":"wall","coverage":"family","aliases":["水墙术 Wall of Water","水墙术","水墙Wall of Water","水墙WallofWater"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"warding-bond","canonicalName":"Warding Bond","effect":"protection","coverage":"family","aliases":["守护之链 Warding Bond","守护之链"],"source":"audited-native-roster","classScope10":["cleric","paladin"]}),
  Object.freeze({"identifier":"warding-wind","canonicalName":"Warding Wind","effect":"protection","coverage":"family","aliases":["守护之风Warding Wind","守护之风","守护之风WardingWind"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"warp-sense","canonicalName":"Warp Sense","effect":"divination","coverage":"family","aliases":["侦测扭曲 Warp Sense","侦测扭曲"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"water-breathing","canonicalName":"Water Breathing","effect":"arcane","coverage":"family","aliases":["水下呼吸 Water Breathing","水下呼吸","水中呼吸 Water Breathing","水中呼吸WaterBreathing"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"water-walk","canonicalName":"Water Walk","effect":"bless","coverage":"family","aliases":["水上行走 Water Walk","水上行走","水面行走 Water Walk","水面行走WaterWalk"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"watery-sphere","canonicalName":"Watery Sphere","effect":"summon","coverage":"family","aliases":["碧水法球 Watery Sphere","碧水法球","碧水球Watery Sphere","碧水球WaterySphere"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"web","canonicalName":"Web","effect":"summon","coverage":"family","aliases":["蛛网术 Web","蛛网术","蛛网术Web"],"source":"audited-class-scope-10","classScope10":["wizard"]}),
  Object.freeze({"identifier":"witch-bolt","canonicalName":"Witch Bolt","effect":"lightning","coverage":"family","aliases":["巫术箭 Witch Bolt","巫术箭","巫术箭WitchBolt"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"wither-and-bloom","canonicalName":"Wither and Bloom","effect":"necrotic","coverage":"family","aliases":["靡叶生华 Wither and Bloom","靡叶生华"],"source":"audited-native-roster","classScope10":["wizard"]}),
  Object.freeze({"identifier":"word-of-radiance","canonicalName":"Word of Radiance","effect":"sacred-flame","coverage":"family","aliases":["光耀祷词Word of Radiance","光耀祷词"],"source":"audited-native-roster","classScope10":["cleric"]}),
  Object.freeze({"identifier":"wrathful-smite","canonicalName":"Wrathful Smite","effect":"fear","coverage":"family","aliases":["激愤斩Wrathful Smite","激愤斩"],"source":"audited-native-roster","classScope10":["paladin"]}),
  Object.freeze({"identifier":"zephyr-strike","canonicalName":"Zephyr Strike","effect":"arcane","coverage":"family","aliases":["西风打击Zephyr Strike","西风打击"],"source":"audited-class-scope-10","classScope10":["ranger"]}),
  Object.freeze({"identifier":"zone-of-truth","canonicalName":"Zone of Truth","effect":"charm","coverage":"family","aliases":["诚实之域 Zone of Truth","诚实之域"],"source":"audited-native-roster","classScope10":["cleric","paladin"]}),
]);

export const FEATURE_CATALOG = Object.freeze([
  ...classFeatures,
  { identifier: "divine-smite", canonicalName: "Divine Smite", effect: "divine-smite", aliases: ["至圣斩", "至圣斩 Divine Smite"] },
  { identifier: "smite-delusion", canonicalName: "Smite Delusion", effect: "divine-smite", aliases: ["破妄斩", "破妄斩 Smite Delusion"] },
  { identifier: "manifest-mind", canonicalName: "Manifest Mind", effect: "manifest-mind", aliases: ["神识显现", "神识显现 Manifest Mind", "神魂显现", "思维具现"] },
  { identifier: "twilight-sanctuary", canonicalName: "Twilight Sanctuary", effect: "twilight-sanctuary", aliases: ["暮光圣域", "引导神力：暮光圣域", "Channel Divinity: Twilight Sanctuary", "引导神力：暮光圣域  Channel Divinity:Twilight Sanctuary"] },
  { identifier: "radiant-consumption", canonicalName: "Radiant Consumption", effect: "radiant-form", aliases: ["光辉焚化", "光辉焚化(EGW阿斯莫)"] },
  { identifier: "radiant-soul", canonicalName: "Radiant Soul", effect: "radiant-form", aliases: ["光辉灵魂", "光辉灵魂 Radiant Soul"] },
  { identifier: "necrotic-shroud", canonicalName: "Necrotic Shroud", effect: "fear", aliases: ["死灵面纱", "死灵面纱 Necrotic Shroud"] },
  { identifier: "lay-on-hands", canonicalName: "Lay on Hands", effect: "heal", aliases: ["圣疗", "圣疗 Lay on Hands"] },
  { identifier: "healing-hands", canonicalName: "Healing Hands", effect: "heal", aliases: ["治愈之手", "治愈之手(EGW阿斯莫) Healing Hands"] },
  { identifier: "divine-sense", canonicalName: "Divine Sense", effect: "divination", aliases: ["神圣感知", "神圣感知 Divine Sense"] },
  { identifier: "control-undead", canonicalName: "Control Undead", effect: "necrotic", aliases: ["控制亡灵", "Channel Divinity: Control Undead", "引导神力：控制亡灵 Channel Divinity: Control Undead"] },
  { identifier: "dreadful-aspect", canonicalName: "Dreadful Aspect", effect: "fear", aliases: ["恐怖显现", "Channel Divinity: Dreadful Aspect", "引导神力：恐怖显现 Channel Divinity: Dreadful Aspect"] },
  { identifier: "aura-of-hate", canonicalName: "Aura of Hate", effect: "necrotic", aliases: ["憎恨灵光", "憎恨灵光 Aura of Hate"] },
  { identifier: "eyes-of-night", canonicalName: "Eyes of Night", effect: "divination", aliases: ["黑夜明目", "黑夜明目 Eyes of Night"] },
  { identifier: "vigilant-blessing", canonicalName: "Vigilant Blessing", effect: "bless", aliases: ["警觉赐福", "警觉赐福 Vigilant Blessing"] },
  { identifier: "channel-divinity-turn-undead", canonicalName: "Turn Undead", effect: "fear", aliases: ["驱散不死生物", "Channel Divinity: Turn Undead", "引导神力：驱散不死生物 Channel Divinity: Turn Undead"] },
  { identifier: "steps-of-night", canonicalName: "Steps of Night", effect: "steps-of-night", aliases: ["午夜飞步", "午夜飞步 Steps of Night"] },
  { identifier: "harness-divine-power", canonicalName: "Harness Divine Power", effect: "bless", aliases: ["驾驭神力", "驾驭神力 Harness Divine Power", "神力掌控 Harness Divine Power"] },
  { identifier: "arcane-recovery", canonicalName: "Arcane Recovery", effect: "arcane", aliases: ["奥术回想", "奥术回想 Arcane Recovery"] },
  { identifier: "wizardly-quill", canonicalName: "Wizardly Quill", effect: "manifest-mind", aliases: ["法师之笔", "法师之笔 Wizardly Quill"] },
  { identifier: "master-scrivener", canonicalName: "Master Scrivener", effect: "manifest-mind", aliases: ["书士宗师", "书士宗师 Master Scrivener", "卷宗大师", "抄写大师", "Master Scrivener"] },
  { identifier: "blessed-strikes", canonicalName: "Blessed Strikes", effect: "divine-smite", aliases: ["受祝击", "受祝击 Blessed Strikes"] },
  { identifier: "channel-divinity", canonicalName: "Channel Divinity", effect: "bless", aliases: ["引导神力", "引导神力 Channel Divinity", "引导神力 (牧师)", "引导神力 (圣武士)"] },
  { identifier: "sneak-attack", canonicalName: "Sneak Attack", effect: "sneak-attack", aliases: ["偷袭", "偷袭 Sneak Attack"] },
  { identifier: "favored-foe", canonicalName: "Favored Foe", effect: "precision-strike", aliases: ["夙敌", "夙敌 Favored Foe"] },
  { identifier: "dread-ambusher", canonicalName: "Dread Ambusher", effect: "precision-strike", aliases: ["恐惧奇兵", "恐惧奇兵 Dread Ambusher"] },
  { identifier: "cunning-action-dash", canonicalName: "Cunning Action: Dash", effect: "dash", aliases: ["灵巧动作-疾走", "灵巧动作：疾走"] },
  { identifier: "cunning-action-disengage", canonicalName: "Cunning Action: Disengage", effect: "disengage", aliases: ["灵巧动作-撤离", "灵巧动作：撤离"] },
  { identifier: "cunning-action-hide", canonicalName: "Cunning Action: Hide", effect: "hide", aliases: ["灵巧动作-躲藏", "灵巧动作：躲藏"] },
  { identifier: "sharpshooter", canonicalName: "Sharpshooter", effect: "aim", aliases: ["神射手", "神射手 Sharpshooter"] },
  { identifier: "great-weapon-master", canonicalName: "Great Weapon Master", effect: "aim", activityTypes: ["utility"], aliases: ["巨武器大师", "巨武器大师 Great Weapon Master"] },
  { identifier: "steady-aim", canonicalName: "Steady Aim", effect: "aim", aliases: ["手稳就准", "手稳就准 Steady Aim", "稳定瞄准"] },
  { identifier: "cats-claws", canonicalName: "Cat's Claws", effect: "claw-strike", aliases: ["猫之利爪", "猫之利爪(EGW)Cat's Claws"] },
  { identifier: "primeval-awareness", canonicalName: "Primeval Awareness", effect: "divination", aliases: ["原初意识", "原初意识 Primeval Awareness"] },
  { identifier: "divine-intervention", canonicalName: "Divine Intervention", effect: "divine-intervention", aliases: ["神圣干预", "神圣干预 Divine Intervention"] }
].map(record => Object.freeze({ ...record, aliases: Object.freeze(record.aliases), ...(record.activityTypes ? { activityTypes: Object.freeze(record.activityTypes) } : {}) })));

const sourceSuffix = /\s*(?:\((?:tce|xge|phb|dmg|egw|srd|2014|2024)\)|\[(?:tce|xge|phb|dmg|egw|srd|2014|2024)\])\s*$/i;
export function normalizeSpellAlias(value) {
  if (typeof value !== "string") return "";
  let normalized = value.normalize("NFKC").replace(/[’‘]/g, "'").replace(/\s+/g, " ").replace(/\s*:\s*/g, ":").trim();
  // Strip only known standalone source suffixes, never arbitrary parentheses.
  while (sourceSuffix.test(normalized)) normalized = normalized.replace(sourceSuffix, "").trim();
  return normalized.toLowerCase();
}
function identifier(value) {
  return typeof value === "string" ? value.normalize("NFKC").trim().toLowerCase().replace(/^-/, "") : "";
}
function index(records) {
  const byIdentifier = new Map(), byName = new Map();
  for (const record of records) {
    byIdentifier.set(identifier(record.identifier), record);
    for (const alt of record.identifiers ?? []) byIdentifier.set(identifier(alt), record);
    for (const alias of [record.canonicalName, ...record.aliases]) byName.set(normalizeSpellAlias(alias), record);
  }
  return { byIdentifier, byName };
}
const spellIndex = index(SPELL_CATALOG), featureIndex = index(FEATURE_CATALOG);
function recognition(record) {
  return record ? { effect: record.effect, coverage: record.coverage ?? (namedProfiles.has(record.effect) && record.identifier === record.effect ? "named" : "family"), canonicalName: record.canonicalName } : null;
}
function find(item, lookup) {
  // Explicit system identifiers take precedence over a localized display name.
  const key = identifier(item?.system?.identifier);
  return (key && lookup.byIdentifier.get(key)) || lookup.byName.get(normalizeSpellAlias(item?.name));
}
export function spellRecord(item) {
  return item?.type === "spell" ? find(item, spellIndex) : null;
}
export function recognizedSpell(item) {
  return recognition(spellRecord(item));
}
// These exact catalogue entries are alternate source identifiers for the same
// spell. Keep the old recognition and alias precedence; unify only VFX identity.
const canonicalSpellIdentifiers = new Map([
  ["green-flame-bladetce", "green-flame-blade"],
  ["lightning-luretce", "lightning-lure"],
  ["spirit-shroud-tce", "spirit-shroud"],
  ["summon-celestial-tce", "summon-celestial"],
  ["sword-burst-tce", "sword-burst"],
  ["tashas-mind-whip-tce", "tashas-mind-whip"]
]);
export function recognizedSpellIdentifier(item, effect) {
  // 只返回已收录法术的规范标识，不把名称、描述或完整物品投影出去。
  // 旧效果路由有独立别名优先级；不一致时退回原有通用表现。
  const record = item?.type === "spell" ? find(item, spellIndex) : null;
  return record && record.effect === effect
    ? canonicalSpellIdentifiers.get(record.identifier) ?? record.identifier : null;
}
const activeTypes = new Set(["attack", "save", "damage", "heal", "utility", "summon", "enchant"]);
export function featureRecord(item, activity) {
  if (item?.type !== "feat" || !activity?.type) return null;
  const record = find(item, featureIndex);
  if (record?.activityTypes ? !record.activityTypes.includes(activity.type) : !activeTypes.has(activity.type)) return null;
  return record ?? null;
}
export function recognizedFeature(item, activity) {
  return recognition(featureRecord(item,activity));
}
const damageProfiles = Object.freeze({ fire: "fire", cold: "cold", lightning: "lightning", thunder: "thunder", acid: "acid", poison: "poison", necrotic: "necrotic", radiant: "sacred-flame", psychic: "psychic", force: "force", bludgeoning: "force", piercing: "force", slashing: "force" });
const schoolProfiles = Object.freeze({ abj: "protection", con: "summon", div: "divination", enc: "charm", evo: "arcane", ill: "illusion", nec: "necrotic", trs: "arcane" });
function values(value) { return value instanceof Set ? [...value] : Array.isArray(value) ? value : []; }
function hasNativeSpellData(system) {
  if (typeof system.school === "string" && schoolProfiles[system.school.toLowerCase()]) return true;
  const activities = system.activities;
  if (activities && typeof activities === "object") {
    const entries = typeof activities.values === "function" ? [...activities.values()] : Object.values(activities);
    if (entries.some(entry => activeTypes.has(entry?.type))) return true;
  }
  return false;
}
export function profileForSpell(item, activity) {
  if (item?.type !== "spell") return null;
  const exact = recognizedSpell(item);
  if (exact) return exact;
  const system = item.system;
  if (!system || typeof system !== "object" || !hasNativeSpellData(system)) return null;
  const family = effect => ({ effect, coverage: "family" });
  if (activity?.type === "heal" || activity?.healing) return family("heal");
  if (activity?.type === "summon") return family("summon");
  const types = new Set(values(activity?.damage?.parts).flatMap(part => values(part?.types)).filter(type => damageProfiles[type]));
  // Do not guess the chosen element of a damage-type selection.
  if (types.size === 1) return family(damageProfiles[[...types][0]]);
  if (types.size > 1) return family("arcane");
  if (activity?.type === "enchant") return family("mark");
  const school = typeof system.school === "string" ? system.school.toLowerCase() : "";
  if (schoolProfiles[school]) return family(schoolProfiles[school]);
  if (activeTypes.has(activity?.type)) return family("arcane");
  return null;
}

