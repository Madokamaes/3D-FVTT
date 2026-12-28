// Read only prepared actor data or a linked race item. A token's display name,
// portrait, class and faction never establish creature type.
const labels={
  aberration:'异怪',beast:'野兽',celestial:'天界生物 天界',construct:'构装 构装体 构装生物',
  dragon:'龙 龙类',elemental:'元素 元素生物',fey:'精类 精类生物 妖精',
  fiend:'邪魔 邪魔生物 恶魔 魔鬼 demon devil',giant:'巨人 巨人类',
  humanoid:'类人 类人生物 人形生物',monstrosity:'怪兽 怪物生物',ooze:'软泥怪 软泥',
  plant:'植物 植物生物',undead:'亡灵 不死生物 不死族 亡灵生物'
};
const types=new Map(Object.entries(labels).flatMap(([id,text])=>[id,...text.split(' ')].map(k=>[k,id])));
const key=v=>typeof v==='string'?v.trim().toLowerCase().replace(/[ _]+/g,'-'):'';
const races=new Map([
  ['humanoid','human elf high-elf wood-elf drow half-elf half-orc orc dwarf gnome halfling dragonborn tiefling tabaxi goblin hobgoblin kobold 人类 精灵 高等精灵 木精灵 卓尔 半精灵 半兽人 兽人 矮人 侏儒 半身人 龙裔 提夫林 斑猫人 猫人 地精 大地精 狗头人'],
  ['undead','skeleton zombie ghoul vampire lich 骷髅 僵尸 丧尸 食尸鬼 吸血鬼 巫妖'],
  ['construct','golem animated-armor 魔像 活化盔甲'],
  ['elemental','water-elemental air-elemental fire-elemental earth-elemental 水元素 气元素 风元素 火元素 土元素']
].flatMap(([id,text])=>text.split(' ').map(k=>[k,id])));
// Some legacy race names combine both labels ("精灵 Elf", "木精灵（Wood Elf）").
// Accept a split only at the language boundary and only when both complete
// labels have the same known creature type. Never search for substrings.
function* labelsOf(value) {
  const k=key(value);
  if (!k) return;
  yield k;
  if (!/[\u3400-\u9fff]/.test(k) || !/[a-z]/.test(k)) return;
  const pair=k.split(/(?<=[\u3400-\u9fff])[-（(/·]*(?=[a-z])|(?<=[a-z])[-（(/·]*(?=[\u3400-\u9fff])/)
    .map(x=>x.replace(/[-）)]+$/,''));
  if (pair.length!==2) return;
  const [a,b]=pair.map(x=>types.get(x)??races.get(x));
  if (a && a===b) yield* pair;
}

function raceItem(actor) {
  const d=actor?.system?.details, race=d?.race??d?.species;
  if (race?.system) return race;
  const ref=typeof race==='string'?race:race?.id??race?._id;
  const item=ref && actor?.items?.get?.(ref);
  if (item?.type==='race' || item?.type==='species') return item;
  // Old actor exports can have the item but no resolved reference.
  if (!ref) {
    let found;
    for (const i of actor?.items?.values?.()??[]) if (i.type==='race' || i.type==='species') {
      if (found) return;
      found=i;
    }
    return found;
  }
}
function explicit(t) {
  const value=t?.value??t;
  if (types.has(value)) return types.get(value);
  for (const k of labelsOf(value==='custom'?t.custom:value)) if (types.has(k)) return types.get(k);
}
function* raceKeys(actor,race) {
  const d=actor?.system?.details;
  for (const v of [d?.type?.subtype,race?.system?.type?.subtype,race?.system?.identifier,
    d?.race?.identifier,d?.species?.identifier,race?.name,d?.race?.name,d?.species?.name,d?.race,d?.species]) {
    yield* labelsOf(v);
  }
}
export function creatureType(actor) {
  const t=actor?.system?.details?.type, prepared=explicit(t);
  if (prepared) return prepared;
  const race=raceItem(actor), linked=explicit(race?.system?.type);
  if (linked) return linked;
  for (const k of raceKeys(actor,race)) {
    const type=types.get(k)??races.get(k);
    if (type) return type;
  }
}
export function speciesIs(actor,...names) {
  const wanted=new Set(names.map(key).filter(Boolean));
  for (const k of raceKeys(actor,raceItem(actor))) if (wanted.has(k)) return true;
  return wanted.has(key(actor?.system?.identifier));
}
