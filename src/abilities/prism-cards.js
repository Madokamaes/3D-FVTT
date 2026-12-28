import { reviewed,cleanActivity,target } from './authored-activity.js';

export const prismProfiles={
  'prismatic-wall':{zoneCard:{level:9,school:'abj',range:60,kind:'wall',size:90,width:1/12,height:30,
    save:'dex',minutes:10,noFocus:true,noMaterial:true,untyped:true,
    decision:'仅竖直直墙。与任一生物占位重叠时仍消耗动作与法术位并失败。请指定免疫者。跨墙按未破除的颜色逐层结算。照明、伸手触墙与异界去向由 GM 处理。'},
    visiblePoint:true,noFocus:true,perMovement:true,prism:true,
    timing:{zone:true,barrier:'prism',prism:true,enter:true,start:true,entryAndEnd:true}},
  'prismatic-spray':{zoneCard:{primary:'QW4SiCkgIw67Hslp',level:7,school:'evo',range:'self',kind:'cone',size:60,
    decision:'旧卡只有后续感知豁免。按正文每名目标做一次敏捷豁免，掷 d8 决定颜色，8 时再掷两次且重掷后续的 8。异界去向由 GM 处理。'},
    timing:{initial:true,spray:true}}
};

const source={level:7,school:'evo',area:['cone',60],range:'self',target:'',kind:'utility',
  macro:['[postPreambleComplete]ItemMacro','4d610fcc'],effects:['b7a96efa'],options:{KK8eL0PBjt8i7wRv:'91a7fd84'},
  more:[{id:'1HUVcYlnyZUqnCF6',kind:'save',save:'wis',effects:['cb70b079'],auto:true,startSave:true}]};
export function sprayActivity(ctx,a) {
  const i=a.item,p=i.system.properties;
  if (i.type!=='spell' || a.id!==prismProfiles['prismatic-spray'].zoneCard.primary ||
      !p.has('vocal') || !p.has('somatic') || p.has('material') || p.has('concentration') ||
      Object.keys(i.flags?.['midi-qol']?.onUseMacroParts?.items??{}).length || !reviewed(ctx,a,source)) return;
  return cleanActivity(a,{type:'save',target:target('creature',null,{type:'cone',size:'60',count:'1',units:'ft'}),
    save:{ability:['dex'],dc:{calculation:'spellcasting',formula:''}},damage:{parts:[],onSave:'half'}});
}
