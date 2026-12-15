import * as T from 'three';
import {polar,sheets,strokes,tau} from './vfx-traces.js';
import {assembly,journey,relief} from './vfx-forms.js';
import {circle,current,embers,gauze,life,list,nFor,pool,ripple,seal,shine,spirals,tones} from './vfx-lit.js';
import {effigy,pinions} from './vfx-effigy.js';
import {pactEye} from './vfx-pact.js';
import {divining} from './vfx-divining.js';
import {wave} from './vfx-gesture.js';

function blade(x,smite){
  const {k,g,c}=x;
  const sword=effigy(x,'pact-sword',({box,gem,rod,ring,curve})=>{
    gem([0,.63,0],[.134,.734,.066],5);
    for(let d of [-1,1]){
      rod([.079*d,1.08,.013],[.008*d,-.013,.021],.022,.004,2);
      curve([[.027*d,1.19,0],[.167*d,1.129,0],[.316*d,1.221,0],[.342*d,1.373,0]],.079,.013,4);
      gem([.136*d,1.093,0],[.041,.22,.036],0,0,[0,0,-.176*d]);
    }
    box([0,1.363,0],[.073,.41,.069],3);
    for(let i=0;i<6;i++)ring([0,1.29+i*.054,0],[.051,.052,.049],4,0,[1.47,0,0]);
    gem([0,1.617,0],[.073,.124,.073],1);
    ring([0,1.183,.046],[.124,.124,.127],4);
    gem([0,1.181,.083],[.061,.101,.049],2);
    for(let i=0;i<5;i++)gem([0,.987-.116*i,.063],[.022,.041,.017],2);
  },{opaqueParts:true,unit:smite?1.33:.97,position:smite?[.02,0,.11]:[.527,.144,.254],
    pose:smite?`float u=smoothstep(.044,.403,t);q.y+=1.81*(1.-u);
      q.x-=.51*(1.-u);q.xy=spin(.231*(1.-u))*q.xy;`:
      `q.y+=.071*sin(4.1*t);q.xz=spin(2.671*(1.-alive)+.561*sin(t*2.1))*q.xz;
      alpha=smoothstep(.0,.219,t-(1.-q.y*.48)*.41);`,
    surface:`if(ink==5.)c=mix(vec3(.003,.021,.039),hot,.147+.37*lit+.286*rim+.17*gleam);
      if(ink==2.)c*=1.6;`,hold:smite?.531:1.582,end:smite?.991:2.08
  });
  if(smite){
    const rifts=list(17,(i,f)=>({
      path:u=>polar(f*tau+.064*Math.sin(9.4*u+i),u*(.91+.213*Math.cos(i)),.063+.23*Math.sin(Math.PI*u)),
      width:i%3?.077:.159,span:.231,start:.396+.03*k.rng(),tail:1.38
    }));
    strokes(k,g,'pact-fractures',tones.void,rifts.map(a=>({...a,width:a.width*2})),true);
    strokes(k,g,'pact-fractures-lit',c,rifts);
    shine(x,[.021,.663,.159],1.54,.421);wave(x,{at:.392,r:1.173,span:.42});
    embers(x,{start:.39,count:54,up:2.47,speed:1.53,gravity:4.06,span:.91});
    sword.rotation.z=-.177;
  }else{
    const h=k.group('pact-sigil',[.527,.016,.254],g);
    circle({...x,g:h},.766,5,-.51);spirals({...x,g:h},{r:.69,top:1.52,up:false,n:5,turns:1.71,span:.79,close:.79});
    shine(x,[.491,1.089,.284],1.09,.634);embers({...x,g:h},{up:1.46,y:.56,radius:.182,speed:.49});
  }
}

function chained(x){
  const {k,g,c}=x;
  const links=assembly(put=>{
    for(let i=0;i<31;i++){
      const u=i/30,a=tau*u*1.56,r=.67-u*.26;
      put(new T.TorusGeometry(.079,.018,5,15),polar(a,r,.051+u*.831),
        [1.59,.91,1],[.064,-a-1.57,i%2?1.22:.073],i);
    }
  });
  const metal=relief(k,g,'pact-links',links,c,{
    motion:'float u=smoothstep(.016,.291,t-i*.012);q.y*=u;q.xz=spin(t*.537)*q.xz;alpha=u;',
    paint:'c=mix(vec3(.094,.057,.024),vec3(1.,.703,.263),.18+.47*lit+.18*rim+.24*gleam);'
  });
  life(k,metal,.016,.289);
  // The spirit flaps its two wings about the shoulder joints.
  effigy(x,'chain-imp',parts=>{
    const {ball,gem,curve,rod,cut}=parts;
    ball([0,.883,0],[.222,.33,.191],0);
    cut([0,1.318,0],[.323,.279,.296],0);
    for(let d of [-1,1]){
      const joint=d>0?1:2;
      curve([[d*.139,1.51,0],[.267*d,1.631,0],[d*.314,1.816,0]],.091,.004,4);
      gem([d*.297,1.329,0],[.141,.061,.047],7,0,[0,0,.473*d]);
      ball([d*.113,1.369,.237],[.074,.037,.046],2,0,[0,0,.21*d]);
      rod([d*.062,.691,0],[d*.168,.376,.071],.088,.039,1);
      gem([d*.168,.366,.108],[.052,.049,.113],3);
      curve([[d*.171,1.03,0],[d*.307,.866,.103],[d*.193,.818,.27]],.067,.033,1);
      pinions(parts,[d*.178,1.121,-.119],d,.87,joint,true);
    }
    curve([[0,.726,-.133],[.301,.536,-.193],[.497,.466,-.041],[.64,.679,.074]],.052,.017,0);
    gem([.64,.679,.074],[.052,.107,.043],4);
  },{opaqueParts:true,at:.107,yaw:-.247,
    pose:`if(j>0.){q-=pivot;q.xy=spin((j==1.?1.:-1.)*(.47*sin(t*9.)-.37))*q.xy;q+=pivot;}
      q.y+=.144+.093*sin(t*9.-.81);q*=alive;`,
    surface:`if(ink==3.)c=mix(vec3(.016,.026,.034),hot,.063+.174*rim);
      if(ink==0.)c=mix(vec3(.009,.012,.038),tint,.29+.38*lit)+hot*(.061*lit+.174*rim);`
  });
  circle(x,.843,6,.417);shine(x,[0,.946,.184],1.07,.39);
  gauze(x,{r:.614,h:1.51,n:5,density:.237});
}

function pendant(x){
  const {k,g,c}=x;
  const anger=x.id==='rebuke-of-the-talisman',ward=x.id==='protection-of-the-talisman';
  const size=anger?.87:ward?.731:.634;
  const holder=effigy(x,'eldritch-talisman',({rod,ring,gem,ball})=>{
    for(let i=0;i<8;i++){
      const a=i*tau/8;
      const p=d=>[d*Math.cos(a),d*Math.sin(a),0];
      gem(p(.456),[i%2?.086:.159,.057,.046],i%2?1:4,0,[0,0,a]);
      ball(p(.338),[.033,.033,.032],2);
    }
    ring([0,0,0],[.351,.351,.36],4);ring([0,0,0],[.254,.26,.264],1);
    gem([0,0,.071],[.139,.243,.097],2);
    for(let d of [-1,1]){
      rod([.29*d,0,0],[0,.351,0],.029,.016,4);
      rod([.29*d,0,0],[0,-.351,0],.029,.016,4);
      if(!ward&&!anger)rod([.29*d,0,0],[.41*d,.66,-.36],.019,.014,4);
    }
  },{unit:size,position:anger?[0,1.03,.394]:[0,.813,.397],
    pose:'q.xz=spin(2.83*(1.-alive)+.223*sin(3.94*t))*q.xz;q*=smoothstep(.019,.39,t);',
    hold:anger?.509:1.43,end:anger?.873:2.14,opaqueParts:true});
  if(anger){
    holder.rotation.z=.749;
    for(const j of [0,1])wave(x,{r:.847+.227*j,h:.943,at:.324+j*.083,span:.431,tilt:1.09-j*.511});
    ripple(x,{r:1.297,h:.944,n:26,at:.406,span:.339});shine(x,[0,1.03,.427],1.44,.429);
    embers(x,{y:1.13,count:56,up:1.93,speed:2.18,start:.378,gravity:5.67});return;
  }
  if(ward){
    const shell=relief(k,g,'talisman-shield',new T.SphereGeometry(1,38,22),c,{
      motion:'q*=smoothstep(.081,.447,t);',
      paint:`float wire=line(fract(shape.x*9.)-.5,.024)+line(fract(shape.y*8.)-.5,.029);
        c=mix(tint,hot,.51*rim+.31*wire+.093);a=.053+.41*rim+.19*wire;`
    });
    shell.position.y=.863;shell.scale.set(.653,.931,.65);
    life(k,shell,.074,.413,1.29,1.86);
    wave(x,{r:.911,at:.296,span:.44});seal(x,'shield',{size:.191,y:1.436});
  }else{
    pactEye(x,{size:.28,y:1.573});spirals(x,{n:4,r:.517,top:1.06,span:.61,turns:1.27});
  }
  circle(x,.766,8,.41);embers(x,{y:.716,radius:.217,up:1.036,width:.018,count:27});
}

function flies(x){
  const {k,g,c}=x;
  const swarm=assembly(put=>list(nFor(k,58),(i,f)=>{
    const p=polar(f*tau,.389+.29*k.rng(),.179+1.34*k.rng());
    const size=.029+.038*k.rng();
    put(new T.OctahedronGeometry(1),p,[size*.67,size*.59,size],[0,0,0],3*i);
    for(const d of [-1,1]){
      const w=[p[0]+d*size*.657,p[1]+size*.115,p[2]-.39*size];
      put(new T.OctahedronGeometry(1),w,[size*.814,size*.089,size*.599],[0,-.461*d,.211*d],3*i+(d>0?1:2),p);
    }
  }));
  const m=relief(k,g,'cloak-of-flies',swarm,c,{
    motion:`float j=floor(i/3.),r=mod(i,3.);
      if(r>0.){q-=pivot;q.xy=spin((r==1.?1.:-1.)*.88*sin(51.*t+5.*j))*q.xy;q+=pivot;}
      q.xz=spin(1.97*t+.37*sin(j+7.71*t))*q.xz*(1.+.13*sin(3.*j+14.*t));
      q.y+=.11*sin(j*7.193+t*11.61);
      q.y*=smoothstep(.03,.67,t);`,
    paint:`float wing=step(.5,mod(i,3.));
      c=mix(vec3(.003,.009,.004),mix(vec3(.129,.147,.037),hot,.093+.39*rim+.12*lit),wing);
      a=.981-.354*wing;`
  });
  life(k,m,.063,.413);m.material.depthWrite=true;
  gauze(x,{density:.21,n:6,h:1.41,r:.561,wind:1.18});
  pool(x,.931);spirals(x,{n:5,r:.63,turns:1.71,top:1.43,span:.731,width:.059});
}

function sight(x,shared){
  const {k,g,c}=x;
  pactEye(x,{size:shared?.337:.49,y:1.573});
  if(shared&&x.key!==k.event.sourceKey){
    if(!x.i){
      const source=k.group('second-sight',k.event.source);
      source.userData.wardAnchor=k.event.sourceKey;
      pactEye({...x,g:source},{at:.047,size:.313,y:1.597});
      circle({...x,g:source},.744,2);
    }
    current(x,{bend:.427,thickness:.063,side:.173,r:.069,period:.814,count:2});
    current(x,{bend:-.083,thickness:.057,side:-.174,r:.07,c:tones.pearl,period:.671,count:2,reverse:true});
    circle(x,.744,2);
  }else{
    const lens=sheets(1,40,12,(u,v)=>polar((u-.5)*2.04+Math.PI/2,.13+1.047*v,.037));
    life(k,relief(k,g,'spectral-scan',lens,c,{
      motion:'q.xz=spin(-.97+1.937*smoothstep(.03,1.49,t)+.23*sin(t*4.))*q.xz;',
      paint:`float scan=line(fract(shape.y*3.-age*1.916)-.51,.036);
        c=mix(tint,hot,.19+.47*scan);
        a=(.213+.27*scan+.397*line(shape.y-.96,.019))*sin(3.14159*shape.x);`,
      normal:false
    }));
    wave(x,{h:1.14,tilt:-.367,span:.741,r:.913});circle(x,.86,4);
    gauze(x,{r:.467,n:4,h:1.31,density:.22,wind:-.81});
  }
}

function scripture(x,gift){
  const {k,g,c}=x;
  if(gift){
    divining({...x,form:'codex',hue:'dusk'});
    seal(x,'wings',{size:.364,y:1.548});
    const feathers=assembly(put=>{
      for(const d of [-1,1])for(let j=0;j<10;j++){
        const p=[d*(.34+.061*j),1.214-.041*j,-.034-.024*j];
        put(new T.OctahedronGeometry(1),p,[.071,.324+.016*j,.047],[-.091,0,-d*(.453+j*.036)],j);
      }
    });
    life(k,relief(k,g,'protectors-quills',feathers,c,{
      motion:'float u=smoothstep(.17,.61,t-i*.021);q.x*=u;alpha=u;',
      paint:'c=mix(tint,hot,.31+.28*lit+.33*rim+.11*hash);a=.694;'
    }),.16,.673,1.296,1.94);
    circle(x,.873,7);wave(x,{at:.431,r:1.11,c:tones.sun});
    return;
  }
  const local=x.focus||x.key===k.event.sourceKey;
  if(!x.i){
    const source=k.group('book-of-shadows',k.event.source);
    source.userData.wardAnchor=k.event.sourceKey;
    divining({...x,form:'codex',g:source,hue:'dusk'});
  }
  if(local){seal(x,'envelope',{size:.377,y:.736,head:false});return;}
  const end=g.position.clone();end.y+=1.173;
  const path=journey(k,end,.63,-.231);
  const letter=effigy(x,'sealed-message',({box,rod,gem})=>{
    box([0,0,0],[.516,.329,.036],7);
    for(const d of [-1,1])rod([0,-.034,.027],[d*.247,.159,.027],.013,.013,3);
    gem([0,-.021,.047],[.047,.047,.026],4);
  },{parent:k.root,at:.134,hold:.867,end:1.293,opaqueParts:true});
  k.updates.push(t=>{
    const u=Math.max(0,Math.min(1,(t-.21)/.869));
    letter.position.fromArray(path(u));
    letter.rotation.set(-.26,.264*Math.sin(u*tau),.273*Math.sin(t*8.));
  });
  strokes(k,k.root,'written-in-air',c,list(4,i=>({
    path:u=>path(u,.071*Math.sin(u*15+i),.147*Math.cos(u*15+i)),
    start:.211+.037*i,span:.831,width:.063,tail:.723
  })));
  seal(x,'envelope',{size:.277,y:1.471,at:1.});shine(x,[0,1.212,0],1.11,1.103);
}

export function invocations(x){
  switch(x.id){
    case 'pact-of-the-blade':case 'eldritch-smite':blade(x,x.id==='eldritch-smite');break;
    case 'pact-of-the-chain':chained(x);break;
    case 'pact-of-the-talisman':case 'rebuke-of-the-talisman':case 'protection-of-the-talisman':pendant(x);break;
    case 'cloak-of-flies':flies(x);break;
    case 'ghostly-gaze':case 'gaze-of-two-minds':sight(x,x.id==='gaze-of-two-minds');break;
    case 'far-scribe':case 'gift-of-the-protectors':scripture(x,x.id==='gift-of-the-protectors');break;
    default:return false;
  }
  return true;
}
