import * as T from 'three';
import {animate,fade,ground,polar,smooth,tau} from './vfx-traces.js';
import {relief,tubes} from './vfx-forms.js';
import {effigy} from './vfx-effigy.js';
import {circle,current,embers,gauze,life,orb,ripple,seal,shine,spirals} from './vfx-lit.js';

function iris(x){
  const {c,k,g,form,hue}=x;
  const eye=form==='eye',lens=form==='lens',moon=hue==='dusk',sight=form==='sight';
  if(eye||lens){
    effigy(x,'watchful-eye',({ball,rod,ring,gem})=>{
      if(lens){
        rod([.26,-.33,0],[.69,-.87,0],.056,.089,4);
        ring([0,0,0],[.47,.47,.42],4);
        ball([0,0,0],[.429,.429,.109],6);return;
      }
      ball([0,0,0],[.387,.377,.371],7);
      ball([0,0,.309],[.231,.231,.116],0,1);
      ball([0,0,.398],[.129,.151,.06],3,1);
      ball([-.049,.06,.454],[.034,.037,.021],2,1);
      ring([0,0,0],[.594,.594,.411],hue==='wind'?5:4,2);
      for(let i=0;i<8;i++){
        const a=tau*i/8;
        gem([.633*Math.cos(a),.633*Math.sin(a),0],[.126,.051,.044],1,2,[0,0,a]);
      }
    },{
      pose:`if(j==1.)q.xz=spin(.43*sin(t*2.34))*q.xz;
        if(j==2.)q.xy=spin(t*.71)*q.xy;
        q.y+=.059*sin(3.*t);q*=.08+.92*alive;`,
      surface:'if(ink==3.)c*=.12;',
      opaqueParts:eye,yaw:.18,position:[0,1.197,0]
    });
    if(lens)seal(x,'eye',{head:false,y:1.149});
    circle(x,.88,6);
    spirals(x,{n:4,r:.61,top:1.24,close:.74});
  }else{
    const eyes=tubes(moon?2:4,28,5,(u,i)=>{
      const dir=i%2?-1:1;
      const a=dir*(.071+.986*u);
      const p=polar(1.57+a,.376+(i>1?.164:0),1.251+.071*Math.sin(Math.PI*u));
      return [...p,.023*Math.sin(Math.PI*u)+.002];
    });
    const m=relief(k,g,'keen-sight',eyes,c,{
      motion:'q.xz*=1.47-.47*smoothstep(.0,.48,t);q.y+=.024*sin(4.*t);',paint:'c=mix(tint,hot,.73);'
    });
    m.userData.headOffset=-1.35;
    life(k,m);
    if(moon)gauze(x,{h:.64,bottom:.93,r:.354,density:.69,n:6});
    else if(sight)spirals(x,{n:4,r:.51,base:.73,top:.641,span:.41,close:.53});
    seal(x);
  }
}

function book(x){
  const {k,hue}=x;
  const f=effigy(x,'turning-pages',({box,rod,gem})=>{
    for(const d of [-1,1]){
      box([d*.241,.011,0],[.471,.071,.583],3,d>0?1:2);
      box([d*.241,.057,0],[.443,.056,.551],7,d>0?1:2);
      for(let j=0;j<6;j++)box([d*.241,.091,-.171+j*.062],[j===5?.196:.31,.009,.012],3,d>0?1:2);
    }
    for(let i=0;i<3;i++)box([.212,.092,0],[.424,.011,.51],1,i+3);
    rod([0,.026,-.317],[0,.026,.317],.026,.026,4);
    if(hue==='dusk')gem([.291,.39,0],[.062,.324,.027],4,7,[0,0,-.71]);
  },{
    pose:`float a=.196+(1.-alive)*1.29;
      if(j==1.||j==2.)q.xy=spin(j==1.?a:-a)*q.xy;
      if(j>=3.&&j<6.)q.xy=spin(.23+2.61*smoothstep(.04,.936,fract(t*.55+.33*j)))*q.xy;
      if(j==7.)q.x+=.076*sin(8.*t);
      q.yz=spin(-.626)*q.yz;q.y+=.046*sin(3.1*t);`,
    surface:'if(ink==3.)c*=.39;',position:[.29,.823,.429],yaw:.06,unit:.821,opaqueParts:true
  });
  f.userData.headOffset=-.527;
  seal(x,x.mark,{y:1.721});
  embers(x,{radius:.34,y:1.,up:.891,speed:.24,count:23,gravity:.813});
  shine(x,[.281,.906,.477],.611,.34);
}

function scan(x){
  const {k,g,r,c,form,hue}=x;
  const locate=form==='compass',focus=form==='precision',n=hue==='arcane'?6:4;
  // Rotating sweeps are cosmetic. No hidden token or scene lookup.
  ground(k,g,c,r,t=>fade(t,.041,.32,1.92,2.32),`
    vec4 paint(){
      float d=length(p),a=atan(p.x,p.y);
      float q=fract((a+age*${locate?'1.93':'2.84'})*.159155);
      float arc=exp(-q*9.);
      float wave=fract(d*.32-age*.39);
      float band=pow(wave,23.);
      float pip=pow(max(0.,cos(a*32.)),33.)*smoothstep(.72,.81,d);
      float alpha=(.26*arc+.73*pow(arc,14.)+.71*band+.49*pip)*(1.-smoothstep(.89,.99,d));
      return vec4(mix(tint,hot,.118+.46*arc+.34*band),alpha);
    }`);
  circle(x,r,n,.13,.72);
  if(locate){
    effigy(x,'seeking-compass',({gem,ring})=>{
      ring([0,.116,0],[.693,.693,.183],4,0,[Math.PI/2,0,0]);
      for(let d of [-1,1])gem([d*.424,.143,0],[.419,.046,.116],d>0?2:3);
    },{pose:'q.xz=spin(t*1.93)*q.xz;'});
  }else if(focus)spirals(x,{r:.579,n:4,top:1.36,close:.87});
  else ripple(x,{r,n:14,h:.081});
  seal(x,x.mark,{size:x.area?.317:.221,y:x.area?1.74:1.67});
}

function dispatch(x){
  const {k,hue,at}=x;
  if(x.focus||x.area){seal(x);circle(x);return;}
  const line=current(x,{bend:.61,r:.036,count:2,thickness:.049,period:1.09});
  if(hue!=='wind'){
    const m=effigy(x,'sealed-letter',({box,rod,ball})=>{
      box([0,0,0],[.416,.266,.029],7);
      for(let d of [-1,1])rod([d*.197,.126,.021],[0,-.023,.021],.01,.01,3);
      ball([0,-.022,.032],[.038,.038,.013],4);
    },{parent:k.root,pose:'q.xy=spin(.19*sin(t*8.))*q.xy;'});
    animate(k,m,t=>{
      m.position.fromArray(line(smooth((t-at)/.79)));
      return fade(t,at,at+.17,at+.73,at+.96);
    });
  }
  seal(x,x.mark,{at:at+.606});
  shine(x,[0,1.25,.181],.845,at+.673);
}

export function divining(x){
  const {k,g,c,form,hue,r}=x;
  switch(form){
    case 'sight':case 'lens':case 'eye':iris(x);break;
    case 'codex':book(x);break;
    case 'scan':case 'compass':case 'precision':scan(x);break;
    case 'send':dispatch(x);break;
    case 'oracle':if(hue==='death')return false;
    case 'omen':{
      const omen=form==='omen';
      effigy(x,'oracular-stars',({gem,ring,ball})=>{
        for(let i=0;i<7;i++){
          const a=tau*i/7,p=polar(a,.561,1.726);
          gem(p,[.071,.156,.061],i%2?1:4,i+1);
        }
        ring([0,1.726,0],[.59,.59,.136],omen?4:1,0,[1.57,0,0]);
      },{pose:'q.y*=alive;q.xz=spin(.617*t)*q.xz;q.y+=.107*q.x*sin(t*2.1);'});
      if(omen)orb(x,[0,1.679,0],.169,c,.184,'mist');
      else{
        gauze(x,{r:.541,n:5,h:2.213,slope:.47,wind:.29});
        spirals(x,{n:8,r:.81,top:2.21,up:false,close:.79,turns:.12});
      }
      circle(x,r,7,.44);
      seal(x,x.mark,{y:2.047});break;
    }
    case 'mirror':{
      const m=ground(k,g,c,.539,t=>fade(t,.018,.41,1.72,2.31),`
        vec4 paint(){
          float r=length(p);
          float n=texture2D(flowTex,vec2(p.x*.4,p.y*.47-age*.06)).r;
          float wave=.49+.41*sin(r*33.-age*5.+n*2.);
          float rim=exp(-sq(32.*(r-.88)));
          return vec4(mix(tint,hot,wave*.43+.19*rim),(.4+n*.29+.55*rim)*(1.-smoothstep(.91,.99,r)));
        }`);
      m.position.set(0,.91,.531);m.rotation.x=-.16;
      m.material.blending=T.NormalBlending;
      seal(x,'eye',{y:1.532});circle(x,r,6);break;
    }
    default:return false;
  }
  return true;
}
