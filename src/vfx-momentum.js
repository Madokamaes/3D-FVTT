import * as T from 'three';
import {fade,ground,layer,polar,sheets,strokes,tau} from './vfx-traces.js';
import {assembly,relief,sign,tubes} from './vfx-forms.js';
import {circle,embers,gauze,life,list,nFor,pool,ripple,shine,spirals,tones} from './vfx-lit.js';
import {leaves,wave} from './vfx-gesture.js';
import {healingPlus} from './vfx-restoration.js';

function surge(x){
  const {k,g,c}=x;
  const jets=list(nFor(k,31),(i,f)=>{
    const a=tau*f,r=.38+k.rng()*.536,h=.67+k.rng()*1.36;
    return {path:u=>polar(a+.617*(1-u)**2,r*(1.-u*.47),.05+h*u),start:.063+k.rng()*.311,span:.277,
      tail:1.14,width:i%3?.041:.134};
  });
  strokes(k,g,'second-impulse',c,jets);
  for(const [j,start] of [.04,.271].entries()){
    ripple(x,{n:19,h:.079,r:1.283,at:start+.117,span:.286});
    wave(x,{at:start,span:.47,r:1.321,edge:.064,c:j?tones.sun:c});
  }
  const chevrons=sheets(8,14,2,(u,v,i)=>{
    const a=(i%4)*Math.PI/2,h=.357*Math.sin(Math.PI*u);
    return polar(a+(u-.5)*1.26,.674,.13+.267*Math.floor(i/4)+h+.114*v);
  });
  life(k,relief(k,g,'ascending-chevrons',chevrons,c,{
    motion:`float qTime=clamp((t-.094-.113*floor(i/4.))/.771,0.,1.);
      q.y+=1.74*qTime*qTime;alpha=smoothstep(0.,.106,qTime)*(1.-smoothstep(.537,1.,qTime));`,
    paint:'c=mix(tint,hot,.39+.47*shape.y);a=.89;',normal:false
  }),.04,.187,.63,1.13);
  embers(x,{up:2.81,count:66,y:.11,radius:.571,speed:.43,start:.21,gravity:1.41,span:.86});
  shine(x,[0,.947,.246],1.07,.441);pool(x,1.46);
  sign(k,g,'twin-chevron',c,.34,1.77,`
    d=min(seg(vec2(q.x,p.y),vec2(.0,.496),vec2(.58,.032)),
      seg(vec2(q.x,p.y),vec2(.0,.026),vec2(.58,-.439)))-.077;`,{at:.187,hold:.817,end:1.193});
}

function guard(x,intercept){
  const {k,g,c}=x;
  const n=intercept?1:3;
  const shields=sheets(n,26,18,(u,v,i)=>{
    const a=i*tau/n;
    const half=.483*Math.pow(Math.min(1,v*1.817),.71),l=(2*u-1)*half;
    const h=.283+.989*v+.149*Math.abs(Math.cos(u*Math.PI))*Math.pow(v,7);
    const z=.639+.19*(1-4*l*l);
    return [l*Math.cos(a)+z*Math.sin(a),h,z*Math.cos(a)-l*Math.sin(a)];
  });
  const m=relief(k,g,'aegis-panels',shields,c,{
    motion:`float rise=smoothstep(.023,.313,t-.066*i);
      q.y*=rise;alpha=rise;
      q.xz=spin(${intercept?'-.81*(1.-rise)-.378':'.62*t+.3'})*q.xz;
      q.xz*=.41+.59*rise;`,
    paint:`vec2 p=shape.xy-.5;
      float edge=max(abs(p.x),abs(p.y));
      float band=line(edge-.461,.024)+.71*line(edge-.381,.006);
      float diamond=line(abs(p.x)*1.28+abs(p.y)-.221,.021);
      float emboss=line(p.x,.013)+.74*line(p.y+.174,.009);
      float flash=exp(-sq((shape.x-2.23*t+.421)*6.));
      c=mix(tint*.69,hot,min(1.,.19*lit+.47*shine+.77*band+.44*diamond+.36*flash));
      a=.139+.21*rim+.77*band+.76*diamond+.39*emboss+.137*hash+.31*flash;`
  });
  life(k,m,.024,.223,intercept?.65:1.29,intercept?1.111:1.97);
  if(!intercept){
    circle(x,.979,6);spirals(x,{r:.687,turns:.42,n:6,top:1.13});
    return;
  }
  // Break a short diagonal stroke at the shield and send its two fragments
  // back out. No attack source or second attack is fabricated.
  strokes(k,g,'stopped-stroke',tones.fire,[{path:u=>[1.43-1.16*u,1.829-.93*u,.87],
    start:.019,span:.289,tail:.61,width:.154}]);
  strokes(k,g,'deflected-sparks',tones.sun,list(17,(i,f)=>({
    path:u=>[.27+u*(.32+.63*Math.cos(f*3.231)),.89+u*.919*Math.sin(6.25*f)-.176*u*u,.827+.83*u*f],
    start:.308+.033*k.rng(),span:.257,tail:1.41,width:.067
  })));
  shine(x,[.27,.899,.879],1.376,.313,tones.sun);wave(x,{r:.949,h:.84,tilt:1.16,at:.278});
}

function fury(x,reckless){
  const {k,g,c}=x;
  if(reckless){
    for(const d of [-1,1]){
      const cuts=list(3,(i)=>({
        path:u=>[d*(.893-1.816*u)+.093*i,1.934-1.637*u,.241+.351*Math.sin(Math.PI*u)],
        start:.113+.061*d+.031*i,span:.319,tail:1.47,width:.171-i*.049
      }));
      strokes(k,g,'reckless-black',tones.void,cuts.map(v=>({...v,width:v.width*1.73})),true);
      strokes(k,g,'reckless-red',c,cuts);
    }
    ripple(x,{at:.421,r:1.366,n:21});wave(x,{r:1.279,at:.361,span:.367});
    embers(x,{y:.291,up:1.731,radius:.31,count:56,speed:1.68,start:.414,gravity:3.11});
    pool(x,1.16);return;
  }
  const count=nFor(k,21);
  const plumes=sheets(count,15,6,(u,v,j)=>{
    const a=tau*j/count+(v-.5)*.713*(1-u**2);
    return polar(a,.49+.114*Math.sin(3.71*j)+u*u*.21,.041+u*(1.04+.391*Math.cos(j*1.31)));
  });
  const fire=layer(k,g,'seething-rage',plumes,c,`
    attribute float piece;varying vec3 f;
    void main(){
      vec3 q=position;float rise=smoothstep(.01,.193,age-.213*uv.x);
      float burst=exp(-pow(abs(age-.364)*4.,2.));
      q.xz*=.91+.27*burst+.136*uv.x*sin(8.*age+piece+uv.x*6.);
      q.y*=rise*(.874+.771*burst+.279*sin(piece+age*7.));
      gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));f=vec3(uv,piece);
    }`,`varying vec3 f;vec4 paint(){
      float noise=texture2D(flowTex,vec2(f.y*.48+f.z*.63,f.x*.81-age*.93)).r;
      float a=smoothstep(.097,.46,noise-.63*f.x+.19);
      float rise=sin(3.14159*f.y);
      return vec4(mix(tint,hot,.487*noise*(1.-f.x)),a*rise*(1.-f.x)*(.417+.475*exp(-sq((age-.36)*3.))));
    }`,3);
  life(k,fire,.033,.297,1.84,2.37);
  spirals(x,{start:.166,span:.387,base:.13,r:.83,top:1.671,n:7,turns:.106,width:.121,close:.43,c:tones.fire});
  const cracks=list(18,(i,f)=>({
    path:u=>polar(f*tau+.09*Math.sin(21*u+4.13*i),.17+u*(.973+.207*Math.cos(i)),.039),
    width:i%2?.053:.143,start:.206+k.rng()*.077,span:.243,tail:2.4
  }));
  strokes(k,g,'rage-cracks',tones.fire,cracks);
  ground(k,g,c,1.13,t=>fade(t,.011,.26,1.837,2.277),`vec4 paint(){
    float d=length(p),r=d+.044*sin(atan(p.x,p.y)*13.+age*.7);
    float pulse=.58+.41*pow(max(0.,sin(age*6.3)),3.);
    return vec4(mix(tint,hot,.13*pulse),(exp(-sq((r-.64)*13.))*.581+.497*(1.-d))*pulse);
  }`);
  wave(x,{at:.176,r:1.43,span:.469,edge:.083,c:tones.fire});
  embers(x,{y:.113,radius:.427,start:.197,count:83,up:2.73,gravity:1.47,speed:.684,span:1.21});
  sign(k,g,'rage-glyph',tones.fire,.343,1.741,`
    vec2 a=vec2(q.x,p.y);
    d=min(seg(a,vec2(.19,.09),vec2(.47,.496)),seg(a,vec2(.47,.496),vec2(.516,-.243)))-.046;
    d=min(d,seg(a,vec2(.143,-.044),vec2(.476,-.281))-.061);
    d=min(d,seg(a,vec2(.084,-.131),vec2(.217,-.571))-.046);`,{at:.226});
}

function evade(x){
  const {k,g,c}=x;
  const echoes=assembly(put=>{
    for(let j=0;j<3;j++){
      const part=(p,s,a=0)=>put(new T.SphereGeometry(1,9,6),p,s,[0,0,a],j);
      part([0,1.247,0],[.13,.171,.14]);part([0,.897,0],[.203,.307,.154]);
      for(const d of [-1,1]){
        part([d*.231,.893,0],[.066,.281,.074],d*.264);
        part([d*.123,.392,0],[.083,.374,.093],d*.13);
      }
    }
  });
  life(k,relief(k,g,'sidestep-afterimage',echoes,c,{
    motion:`float u=clamp((t-i*.069)/.63,0.,1.);
      q.x-=(.13+.86*smoothstep(.0,.83,u))*(.31+.56*q.y);
      q.y-=.11*u;alpha=sin(3.14159*u);`,
    paint:'c=mix(tint,hot,.39+.43*rim);a=.088+.37*rim+.071*hash;'
  }),.01,.146,.59,.86);
  const trails=list(16,(i,f)=>({
    path:u=>[-1.429+u*2.227,.23+f*.958+.16*u,.19+.064*Math.sin(u*5.7+i)],
    start:.109+.137*f,span:.24,tail:.873,width:i%3?.037:.094
  }));
  strokes(k,g,'sidestep-wind',c,trails);
  strokes(k,g,'near-miss',tones.blood,[{path:u=>[.19+u*.93,1.883-u*1.41,.083],
    start:.16,span:.223,width:.134,tail:1.71}]);
  wave(x,{r:.837,span:.576});leaves(x,{n:11,r:.949,h:1.17,s:.069,hold:.43,end:.89,wind:2.7});
}

function tireless(x){
  const {k,g,c}=x;
  const trail=assembly(put=>{
    for(let i=0;i<12;i++){
      const a=i*tau/12,r=.763+(i%2?.091:0.);
      put(new T.SphereGeometry(1,9,5),polar(a,r,.046),[.063,.019,.126],[0,-a,.0],i);
      put(new T.CylinderGeometry(.049,.043,.032,8),polar(a-.224,r,.046),[1,1,1],[0,-a,0],i);
    }
  });
  life(k,relief(k,g,'restored-stride',trail,c,{
    motion:'alpha=smoothstep(.0,.179,t-.047*i);',
    paint:'c=mix(tint,hot,.577+.32*lit);'
  }),.027,.39,1.21,1.813);
  healingPlus(k,g,.313);spirals(x,{n:4,r:.684,top:1.183,turns:.491,span:.743,c:tones.healing});
  wave(x,{at:.301,r:1.147,span:.597});leaves(x,{r:.758,n:29,h:1.463,c:tones.leaf});pool(x,1.014);
}

function camouflage(x,veil){
  const {k,g,c}=x;
  if(veil){
    // A moving cutout reads as camouflage. Only native visibility can hide
    // the board's actual actor, selection circle or carried equipment.
    const geo=sheets(nFor(k,39),7,4,(u,v,j)=>{
      const a=2.4*j+.58*u+.547*(v-.5)*Math.sin(Math.PI*u);
      return polar(a,.433+.076*Math.sin(u*4.+j),.047+u*.399+(j%9)*.129);
    });
    life(k,relief(k,g,'veiled-in-leaves',geo,c,{
      motion:`float t0=fract(i*.509+.36*t);
        q.xz=spin(.749*t+.114*sin(i+3.12*t))*q.xz;
        q.y+=.224*t0;alpha=sin(t0*3.14159);`,
      paint:`float cut=smoothstep(.52,.68,hash);
        c=mix(tint,hot,.32+.61*rim);a=.128+.54*cut+.193*rim;`
    }));
    spirals(x,{r:.914,n:5,up:false,turns:1.02,span:.61,close:.61});
    leaves(x,{n:57,h:1.727,r:.794,wind:1.487});gauze(x,{n:5,r:.54,h:1.57,wind:1.43,density:.31});
  }else{
    const cloak=sheets(36,13,6,(u,v,i)=>{
      const a=i*2.4+(v-.5)*.677;
      const radius=(.441-.206*u)*(.92+.16*Math.cos(a*6.));
      return polar(a,radius,.028+u*(.833+.473*Math.sin(i*24.72)));
    });
    life(k,relief(k,g,'underbrush-mantle',cloak,c,{
      motion:'float f=smoothstep(.04,.613,t-.231*uv.x);q.y*=f;q.xz*=1.33-.33*f;alpha=f;',
      paint:`float patches=step(.506,hash);
        c=mix(vec3(.163,.113,.064),vec3(.27,.41,.111),patches)+.071*lit+.21*rim;
        a=(.29+.446*patches+.107*rim)*(1.-smoothstep(.73,1.,shape.x));`
    }));
    const stalk=tubes(23,12,4,(u,i)=>[...polar(tau*i/23+.12*u,.62-.297*u,.03+u*(.537+.24*Math.cos(i))),.023*(1.-.917*u)]);
    life(k,relief(k,g,'concealing-rushes',stalk,tones.leaf,{motion:'q.y*=smoothstep(.027,.573,t);'}));
    leaves(x,{n:34,r:.674,h:.918,s:.131,wind:.136,c:tones.earth});
    embers(x,{count:46,radius:.503,up:1.479,gravity:3.71,width:.036,span:.844});
  }
  pool(x,.926);
}

export function momentum(x){
  switch(x.id){
    case 'action-surge':surge(x);break;
    case 'interception':case 'protection':guard(x,x.id==='interception');break;
    case 'rage':case 'reckless-attack':fury(x,x.id==='reckless-attack');break;
    case 'uncanny-dodge':evade(x);break;
    case 'tireless':tireless(x);break;
    case 'hide-in-plain-sight':case 'natures-veil':camouflage(x,x.id==='natures-veil');break;
    default:return false;
  }
  return true;
}
