// Only local, explicit identifiers can select a payload. The caller still
// verifies the actual stack, ownership, equipment, activity and native cost.
export const knownPotion=new Map([['potion-of-healing','2d4+2'],['potion-of-greater-healing','4d4+4'],
  ['potion-of-superior-healing','8d4+8'],['potion-of-supreme-healing','10d4+20'],
  ['potion-of-healing-greater','4d4+4'],['potion-of-healing-superior','8d4+8'],['potion-of-healing-supreme','10d4+20']]);

export const arrowSpread=Object.freeze({limit:3,range:15,multiplier:.5});
const ammunition={
  fire:{name:'火焰箭',bolt:'火焰弩矢',damage:{dice:'1d6',type:'fire',label:'火焰'}},
  multi:{name:'多靶箭',bolt:'多靶弩矢',spread:arrowSpread}
};
export const ammoRule=kind=>Object.hasOwn(ammunition,kind)?ammunition[kind]:undefined;
export const ammoKinds=Object.freeze(Object.keys(ammunition));
