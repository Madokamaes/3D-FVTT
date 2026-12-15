import {polar,tau} from './vfx-traces.js';
import {effigy,pinions} from './vfx-effigy.js';
import {circle,embers,gauze,pool,ripple,shine,spirals} from './vfx-lit.js';
import {plume} from './vfx-matter.js';

function hand(x){
  const {form,hue}=x;
  const earth=hue==='earth',small=form==='spectralHand';
  const skin=earth?0:6;
  effigy(x,earth?'earthen-grasp':'open-hand',({rod,curve,ball,cut,ring,gem})=>{
    const joint=earth?cut:ball;
    rod([0,0,-.09],[0,.646,0],.217,.271,skin);
    joint([0,.818,0],[.401,.436,.222],skin);
    for(let i=0;i<4;i++){
      const length=[.616,.742,.681,.496][i],dx=(i-1.5)*.19;
      const root=[dx,1.107-.019*(i-1.39)**2,.019],part=i+1;
      const knuckle=[dx*1.31,root[1]+.466*length,.056];
      const second=[dx*1.47,root[1]+.763*length,earth?.239:.081];
      const tip=[dx*1.52,root[1]+length*(earth?.814:1.),earth?.391:.139];
      curve([root,knuckle,second,tip],.106,.062,skin,part,root);
      for(const p of [root,knuckle,second,tip]){
        const w=p===tip?.069:p===root?.109:.086;
        joint(p,[w,w,w],skin,part,[0,0,0],root);
      }
      if(earth)gem([tip[0],tip[1]+.013,tip[2]+.059],[.059,.073,.11],4,part,[0,0,0],root);
    }
    curve([[-.287,.741,.042],[-.483,.873,.123],[-.567,1.026,.236],[-.597,1.108,.357]],.137,.072,skin,5);
    joint([-.597,1.108,.357],[.078,.081,.082],skin,5);
    if(!earth){
      for(let i=0;i<3;i++)ring([0,.259+i*.081,-.044],[.269,.269,.27],2,0,[Math.PI/2,0,0]);
      gem([0,.883,.207],[.097,.171,.04],2);
    }
  },{
    pose:`if(j>0.){
      q-=pivot;
      float curl=${earth?'1.031':small?'.361':'.66'}*(1.-alive)+.096*(1.+sin(t*3.21+j*.53));
      q.yz=spin(curl)*q.yz;
      q+=pivot;
    }
    q.y*=alive;
    ${earth?'q.y-=.066;':'q.y+=.231+.076*sin(t*2.6);'}`,
    surface:earth?'c=mix(tint*.49,hot,.11+.24*hash+.17*lit);':'a=ink==2.?.82:.48+.31*rim;',
    unit:small?.633:earth?1.087:1.032,position:small?[0,.306,0]:[0,0,0],yaw:earth?-.73:-.21
  });
  if(earth){
    embers(x,{count:49,radius:.53,up:2.361,speed:1.11,gravity:5.26});
    ripple(x,{r:1.261,n:17});pool(x,1.06);
  }else{
    circle(x,small?.59:.82,5);
    spirals(x,{top:small?1.21:1.56,r:small?.51:.74,turns:.671,n:5});
  }
}

function reaper(x){
  const {form}=x;
  const behind=x.id==='phantasmal-killer';
  const wraith=form==='shade',undead=form==='undead',reap=form==='reaper';
  effigy(x,'spectral-harbinger',({gem,cut,ball,rod,curve,solid})=>{
    rod([0,.063,0],[0,1.321,0],.176,.291,3);
    for(let i=0;i<11;i++){
      const a=i*tau/11;
      gem(polar(a,.236,.676+.079*Math.sin(i)),[.154,.714,.146],6,1,[.16,-a,.21]);
    }
    cut([0,1.292,0],[.494,.262,.242],3);
    ball([0,1.608,-.08],[.267,.34,.269],3);
    ball([0,1.599,.078],[.213,.252,.168],undead?1:3);
    for(let d of [-1,1]){
      gem([d*.084,1.631,.24],[.067,.023,.033],2,0,[0,0,d*.31]);
      const arm=[d*.334,1.36,0];
      const hand=[d*.529,1.+.142*d,.342];
      curve([arm,[d*.467,1.132,.021],hand],.13,.069,3);
      cut(hand,[.107,.107,.113],1);
      if(!reap)for(let j=0;j<4;j++){
        const dx=hand[0]+.046*(j-1.51);
        rod([dx,hand[1],.38],[dx+d*.046,hand[1]-.136,.623],.028,.004,1);
      }
    }
    if(reap){
      rod([.423,.086,.334],[.643,2.104,.336],.032,.038,4);
      curve([[.621,2.014,.337],[.347,2.113,.331],[-.064,2.068,.316],[-.469,1.911,.324],[-.776,1.576,.376]],.111,.005,5);
      gem([.634,2.131,.343],[.079,.121,.079],2);
    }
    if(undead)for(let i=0;i<5;i++)rod([-.193,1.231-.09*i,.229],[.193,1.231-.09*i,.229],.029,.016,1);
  },{
    pose:`if(j==1.)q.x+=.161*sin(t*2.67-3.*q.y)*(1.-smoothstep(.21,1.16,q.y));
      q.y*=alive;q.y+=(.051+.071*sin(t*2.641))*alive;`,
    surface:'if(ink==3.)c=mix(vec3(.007,.009,.018),hot,.27*rim+.069*hash);if(ink==6.)a*=.61;',
    position:behind?[.41,.063,-.46]:[0,0,0],unit:behind?.961:1.013,yaw:-.217
  });
  gauze(x,{r:wraith?.73:.496,h:1.78,density:.84,wind:-1.16,slope:2.77});
  circle(x,1.091,7,-.341);
  spirals(x,{r:.884,n:6,top:1.87,turns:.47});
}


function titan(x){
  const {k,g,c,form}=x;
  const flame=form==='titan',water=form==='elemental',metal=form==='golem',small=form==='construct';
  const plate=water?6:metal||small?5:3;
  effigy(x,form+'-sentinel',({rod,cut,ball,gem,ring,box})=>{
    const main=small?ball:metal?box:cut;
    main([0,1.034,0],metal?[.78,.65,.473]:[.47,.436,.313],plate);
    if(metal||small){
      rod([0,.526,0],[0,.872,0],.184,.26,4);
      for(let i=0;i<3;i++)ring([0,.626+.057*i,0],[.219,.219,.241],3,0,[Math.PI/2,0,0]);
    }else{
      for(let i=0;i<12;i++){
        const p=polar(i*2.4,.13+.014*i,.07+.061*i);
        cut(p,[.119+i*.009,.136,.164],i%3?plate:0,5);
      }
    }
    const head=small?ball:cut;
    head([0,1.556,0],small?[.386,.339,.343]:[.26,.241,.241],plate);
    if(small){
      ring([0,1.596,.317],[.163,.163,.175],4);
      ball([0,1.596,.343],[.114,.114,.087],2);
      rod([0,1.719,0],[0,2.019,0],.019,.017,4);ball([0,2.027,0],[.057,.057,.057],0);
    }
    for(let d of [-1,1]){
      if(!small)gem([.088*d,1.597,.211],[.083,.034,.057],2,0,[0,0,d*.19]);
      const joint=d>0?1:2,p=[.462*d,1.249,0];
      cut(p,[.261,.266,.317],metal||small?4:plate,joint,[0,0,0],p);
      rod(p,[d*.621,.813,.031],.119,.146,metal||small?3:plate,joint,p);
      cut([d*.661,.876,.086],[.189,.216,.226],plate,joint,[0,0,0],p);
      cut([d*.672,.793,.341],[.191,.186,.23],metal||small?4:0,joint,[0,0,0],p);
      for(let i=0;i<3;i++)cut([(.561+.091*i)*d,.72,.429],[.071,.131,.093],plate,joint,[0,0,0],p);
      if(metal||small){
        rod([d*.147,.642,0],[d*.231,.156,0],.136,.121,5);
        box([d*.232,.119,.039],[.283,.178,.431],4);
      }
      if(flame)for(let i=0;i<4;i++)gem([d*(.29+i*.09),1.521,.061],[.083,.17+.116*Math.cos(i),.077],0,0,[0,0,-d*.226]);
    }
    ring([0,1.11,.311],[.167,.167,.169],4);
    ball([0,1.114,.317],[.112,.112,.074],2);
  },{
    pose:`if(j==1.||j==2.){
        q-=pivot;q.yz=spin(-.346+.31*sin(t*2.7+j))*q.yz;q+=pivot;
      }
      if(j==5.){q.xz=spin(t*1.97)*q.xz;q.y+=.051*sin(t*4.+i);}
      q.y+=smoothstep(.21,1.21,q.y)*.039*cos(2.31*t);
      q.y*=alive;`,
    surface:flame?'if(ink==3.){float v=smoothstep(.583,.67,hash);c=mix(vec3(.127,.046,.047),tint,v);}':water?'c=mix(tint,hot,.18+.38*shine+.31*hash);':'if(ink==3.)c*=.24;',
    opaqueParts:true,unit:small?.529:metal?1.183:1.077,yaw:-.22
  });
  if(water||flame){
    gauze(x,{r:.597,h:1.627,wind:1.39,slope:3.11,density:.63});
    if(flame)plume(k,k.group('igneous-core',[0,.283,0],g),c,.331,1.99,.173,2.17);
    spirals(x,{r:.894,n:7,top:1.734,turns:.63});
  }else ripple(x,{r:small?.72:1.21,n:16,h:.093});
  circle(x,small?.622:1.137,8,.19);
}

function toolsInFlight(x){
  const sprite=x.form==='sprites';
  effigy(x,'enchanted-company',({box,rod,cut,ball,gem,ring})=>{
    const n=sprite?4:5;
    for(let i=0;i<n;i++){
      const p=polar(i*tau/n,.647,.836+.24*Math.sin(i*3.76));
      const at=(a,b,c)=>[p[0]+a,p[1]+b,p[2]+c];
      if(sprite){
        ball(p,[.219,.201,.192],i+4,i,[0,0,0],p);
        for(let d of [-1,1]){
          gem(at(.079*d,.042,.184),[.031,.046,.026],3,i,[0,0,0],p);
          gem(at(.131*d,.166,0),[.064,.139,.067],i+4,i,[0,0,-.527*d],p);
        }
      }else{
        rod(at(0,-.261,0),at(0,.263,0),.032,.031,4,i,p);
        if(i%3===0)box(at(0,.193,0),[.41,.142,.147],5,i,[0,0,0],p);
        else if(i%3===1){
          gem(at(0,.307,0),[.084,.326,.051],7,i,[0,0,0],p);
          box(at(0,.061,0),[.244,.046,.059],4,i,[0,0,0],p);
        }else ring(at(0,.211,0),[.137,.137,.173],4,i,[0,0,0],p);
      }
    }
  },{
    pose:`q-=pivot;
      if(ink<3.5||ink>7.5)q.xy=spin(.39*sin(t*2.71+j))*q.xy;
      q+=pivot;q.y+=.157*sin(t*3.27+j);q.y*=alive;
      q.xz=spin(t*1.131)*q.xz;`,
    surface:sprite?'if(ink>3.)c=vec3(.51)+.44*cos(ink*1.572+vec3(0.,2.09,4.188))+.19*shine;':''
  });
  circle(x,1.011,sprite?4:5,-.444);
  embers(x,{radius:.57,gravity:.73,up:1.33,count:27});
}


function fiend(x){
  const {form}=x;
  const imps=form==='imps',infernal=form==='fiend';
  const n=imps?3:1;
  for(let h=0;h<n;h++){
    effigy(x,'horned-visage',tools=>{
      const {rod,cut,gem,curve,ball}=tools;
      cut([0,.716,0],[.216,.258,.221],3);
      rod([0,.791,0],[0,1.293,0],.152,.38,0);
      cut([0,1.242,0],[.443,.267,.259],0);
      for(let i=0;i<4;i++)gem([0,.86+i*.113,.211+i*.014],[.183,.056,.051],3);
      cut([0,1.627,0],[.233,.223,.203],0);
      cut([0,1.51,.146],[.136,.136,.113],3);
      for(let d of [-1,1]){
        curve([[.127*d,1.72,.013],[.321*d,1.86,0],[.364*d,2.021,-.151],[.244*d,2.134,-.24]],.093,.007,infernal?4:3);
        gem([d*.079,1.649,.179],[.084,.029,.034],2,0,[0,0,d*.376]);
        rod([d*.073,1.469,.229],[d*.077,1.576,.22],.027,.004,7);
        const foot=[.231*d,.106,.067],hand=[.594*d,.777,.304],arm=[d*.401,1.297,0];
        curve([[d*.127,.734,0],[d*.267,.466,.16],[d*.263,.216,-.029],foot],.117,.081,0);
        cut(foot,[.104,.114,.166],3);
        cut(arm,[.161,.17,.176],3);
        curve([arm,[d*.537,.911,.069],hand],.123,.076,0);
        for(let i=0;i<3;i++){
          const a=hand[0]+(i-1)*.063;
          rod([a,.791,.329],[a+d*.024,.657,.461],.033,.003,7);
        }
        for(let i=0;i<3;i++)gem([d*(.283+i*.106),1.421,.061],[.081,.191,.051],3,0,[.361,0,-d*.423]);
        if(!infernal)pinions(tools,[d*.284,1.192,-.19],d,imps?.83:1.086,d>0?1:2,true);
      }
      if(infernal){
        rod([-.594,.036,.312],[-.594,1.824,.312],.027,.037,4);
        for(let i=-1;i<=1;i++)curve([[-.594,1.66,.312],[-.594+i*.186,1.819,.312],[-.594+i*.186,2.151-.15*Math.abs(i),.312]],.043,.004,4);
      }
      const p=[0,.663,-.177];
      curve([p,[.49,.286,-.26],[.889,.41,-.21],[.959,.873,-.147]],.077,.014,0,4,p);
      gem([.959,.935,-.147],[.074,.139,.051],3,4,[0,0,0],p);
    },{
      pose:`if(j>0.){
          q-=pivot;
          if(j==4.)q.xz=spin(.27*sin(t*3.5))*q.xz;
          else q.xy=spin((j==1.?1.:-1.)*.23*sin(4.*t))*q.xy;
          q+=pivot;
        }
        q.y*=alive;`,
      opaqueParts:true,yaw:-.14+(imps?.31*(h-1):0),unit:imps?.462:1.039,position:imps?[(h-1)*.821,.166+.56*(h%2),h%2?-.287:.056]:[0,0,0],
      surface:'if(ink==3.)c*=.23;else if(ink==0.)c=mix(tint*.29,hot,.13+.19*hash+.27*lit);'
    });
  }
  circle(x,1.197,infernal?7:5,-.296);
  embers(x,{up:2.687,gravity:1.716,radius:.54,count:61});
  gauze(x,{r:.619,n:10,h:1.071,wind:-.637,density:.871});
}

function aberration(x){
  effigy(x,'tentacled-eye',({cut,ball,rod,gem,curve})=>{
    ball([0,1.176,0],[.521,.496,.44],0);
    ball([0,1.216,.32],[.317,.289,.17],7);
    ball([0,1.214,.466],[.169,.196,.097],3,1);
    gem([0,1.217,.554],[.039,.13,.031],2,1);
    for(let i=0;i<10;i++){
      const a=tau*i/10;
      const p=polar(a,.32,.886);
      curve([p,polar(a,.593,.632),polar(a+.431,.536,.363),polar(a+.914,.72,.214),polar(a+1.22,.82,.347)],.084,.007,0,2+i,p);
    }
    for(let i=0;i<5;i++){
      const a=(i-2)*.633;
      const tip=[.771*Math.sin(a),1.27+.717*Math.cos(a),.016];
      curve([[.381*Math.sin(a),1.31+.236*Math.cos(a),0],[.667*Math.sin(a),1.377+.413*Math.cos(a),-.035],tip],.079,.041,0);
      ball(tip,[.116,.106,.102],1);
      ball([tip[0],tip[1],tip[2]+.077],[.054,.054,.037],3);
    }
  },{pose:`if(j==1.)q.xz=spin(.186*sin(t*3.49))*q.xz;
      if(j>1.){q-=pivot;q.xz=spin(.323*sin(t*3.4+j+q.y*4.))*q.xz;q+=pivot;}
      q.y+=.061*sin(t*2.718);q.y*=alive;`,surface:'if(ink==3.)c*=.103;',opaqueParts:true,yaw:.071});
  gauze(x,{r:.66,n:7,h:.896,wind:.713,density:.694});circle(x,.983,5,-.34);
}

function servant(x){
  effigy(x,'floating-broom',({rod,ring,gem,box,ball})=>{
    rod([-.297,.417,.19],[.181,1.798,.091],.033,.029,4);
    rod([-.414,.061,.191],[-.291,.43,.19],.193,.094,4);
    for(let i=0;i<11;i++){
      const a=i*tau/11;
      rod([-.291+.079*Math.sin(a),.42,.191+.072*Math.cos(a)],[-.41+.22*Math.sin(a),.059,.189+.19*Math.cos(a)],.024,.016,1);
    }
    rod([.393,1.113,.239],[.393,1.174,.239],.254,.319,5,1);
    rod([.431,1.178,.251],[.431,1.381,.251],.079,.061,4,1);
    ring([.097,1.527,.163],[.093,.094,.086],6,1,[.541,0,.339]);
  },{pose:'if(j==0.)q.xy=spin(.134*sin(t*5.))*q.xy;else q.y+=.046*cos(t*4.);q.y*=alive;'});
  gauze(x,{r:.326,h:1.661,n:6,density:.42,slope:1.87});
  pool(x,.671,.587);
}

export function apparitions(x){
  switch(x.form){
    case 'fiend':case 'demon':case 'imps':fiend(x);break;
    case 'servant':servant(x);break;
    case 'aberration':aberration(x);break;
    case 'sprites':case 'livingTools':toolsInFlight(x);break;
    case 'elemental':case 'titan':case 'construct':case 'golem':titan(x);break;
    case 'fist':case 'spectralHand':hand(x);break;
    case 'shade':case 'undead':case 'reaper':reaper(x);break;
    default:return false;
  }
  return true;
}
