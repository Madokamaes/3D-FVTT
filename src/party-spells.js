export const partyFeatures=new Set([
  'dreadful-aspect','lay-on-hands','aura-of-hate','channel-divinity-turn-undead','radiant-consumption',
  'cats-claws','favored-foe','dread-ambusher','sharpshooter','cunning-action-disengage','cunning-action-dash','cunning-action-hide'
]);
export const elements=['acid','cold','fire','lightning','poison','thunder'];
export const partyScores=new Set([
  ...partyFeatures,'gravity-sinkhole','synaptic-static','wall-of-force','dimension-door','haste','chromatic-orb',
  ...elements.map(x=>'chromatic-orb-'+x),'arms-of-hadar','fire-bolt','shocking-grasp',
  'searing-smite','thunderous-smite','wrathful-smite','branding-smite','blinding-smite',
  'divine-favor','magic-weapon','elemental-weapon','aura-of-life','aura-of-vitality','aura-of-purity',
  'circle-of-power','healing-word','mass-healing-word','mass-cure-wounds',
  'disguise-self','rope-trick','ensnaring-strike','snare','hail-of-thorns','pass-without-trace','gust-of-wind','cordon-of-arrows'
]);

// The list of legal choices on an activity is not the user's selection.
export function castElement(activity,rolls){
  const types=new Set((Array.isArray(rolls)?rolls:[]).map(r=>r?.options?.type).filter(x=>elements.includes(x)));
  if(!types.size)for(const part of activity?.damage?.parts??[])
    for(const type of part.types??[])if(elements.includes(type))types.add(type);
  return types.size===1?[...types][0]:undefined;
}
