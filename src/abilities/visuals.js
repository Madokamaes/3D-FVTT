// Presentation only. Templates never select targets or grant visibility.
// Each entry configures existing artists' components. The score catalogue
// and runtime derive their routing from this same list.
const restore=(mode,mass=false)=>({family:'restorative',mode,mass});
const impact=(component,options={})=>({family:'targeted',component,...options});
const field=(component,held=false)=>({family:'area',component,held});

const recipes={
  'healing-word':restore('word'), 'mass-healing-word':restore('word',true),
  'cure-wounds':restore('touch'), 'mass-cure-wounds':restore('touch',true),
  revivify:restore('revive'), bless:restore('bless'), 'shield-of-faith':restore('shield'),
  'fire-bolt':impact('orb',{travel:true}),
  'ray-of-frost':impact('missile',{travel:true,element:'ice'}),
  'scorching-ray':impact('volley',{attackOnly:true}),
  'guiding-bolt':impact('missile',{travel:true,element:'radiance'}),
  'shocking-grasp':impact('arc'), 'sacred-flame':impact('votive'),
  'inflict-wounds':impact('grasp'), 'toll-the-dead':impact('knell',{duration:2.58}),
  'lightning-bolt':field('ray'), 'cone-of-cold':field('cone'),
  shatter:field('shatter'), thunderwave:field('shockwave'), web:field('weave',true),
  'ice-storm':field('hail'), 'flame-strike':field('strike'),
  'spirit-guardians':field('guardians',true), moonbeam:field('moonlight',true)
};
export const visualRecipe=id=>Object.hasOwn(recipes,id)?recipes[id]:undefined;
export const visualIds=family=>Object.freeze(Object.keys(recipes).filter(id=>recipes[id].family===family));
