// Shared by item adapters and spell classification. Keep these definitions independent of combat runtime imports.
export const favor='divine-favor', mantle='crusaders-mantle';
export const radiantSpells=new Set([favor,mantle]);

export const rules=new Map([
  ['blinding-smite',{title:'致盲斩',id:'fP5sOHKAl0vQtXhc',type:'radiant',dice:3,die:8,save:'con',blind:true,
    card:{level:3,school:'evo',ability:'con',kind:'damage',target:'self',dice:[[3,8,'radiant']],
      more:[{id:'MSCXFP5Emy8PfQui',kind:'save',save:'',dice:[],auto:true}]}}],
  ['staggering-smite',{title:'惊惧斩',id:'dnd5eactivity000',type:'psychic',dice:4,die:6,save:'wis',stagger:true,
    card:{level:4,school:'evo',ability:'wis',target:'self',save:'wis',onSave:'full',
      dice:[[4,6,'psychic']],effects:['67a988b3']}}],
  ['banishing-smite',{title:'放逐斩',id:'K61NgUtLVpMT3Mln',type:'force',dice:5,die:10,banish:true,
    card:{level:5,school:'con',kind:'damage',target:'creature',dice:[[5,10,'force',1]],trigger:'效用',
      more:[{id:'Bj7OyhsgGLfvthsn',kind:'utility',dice:[],effects:['d08749ad'],auto:true,trigger:'none',
        useIf:'target.attributes.hp.value < 50'}]}}],
  ['thunderous-smite',{title:'雷鸣斩',id:'1HU1NGOVPxXCDgAZ',effect:'3mJVw9LIaOggakpU',type:'thunder',dice:2,save:'str'}],
  ['wrathful-smite',{title:'激愤斩',id:'EGesGZMSekdJmeag',effect:'vSwDQ6ZGpaPgCKbS',type:'psychic',dice:1,save:'wis',tag:'6afbc13d'}],
  ['searing-smite',{title:'炽焰斩',id:'dnd5eactivity000',effect:'zJedZ10PTuYRlDoJ',type:'fire',dice:1,tag:'52835b01'}],
  ['branding-smite',{title:'印记斩',id:'dYnp98j4o1jbRyoT',effect:'Ev3cdHcGtfPnEhLL',type:'radiant',dice:2}],
  ['ensnaring-strike',{title:'诱捕打击',id:'dnd5eactivity000',effect:'TEJp35Q6LTBQfOfs',type:'piercing',
    ranger:'ensnare',tag:'176ebce4'}],
  ['hail-of-thorns',{title:'棘雹术',id:'dnd5eactivity000',type:'piercing',ranger:'hail'}]
]);
export const smiteSpells=new Set(rules.keys());

export const enchantments=new Set(['magic-weapon','elemental-weapon','holy-weapon']);
export const weaponElements=['acid','cold','fire','lightning','thunder'];

export const shroudId='spirit-shroud-tce', shroudElements=['radiant','necrotic','cold'];
