import {iris} from './vfx-starlight.js';
import * as T from 'three';
import {animate,fade,flare,ground,layer,polar,sheets,smooth,sparks,spectrum as ink,strokes,tau, surfaceVertex} from './vfx-traces.js';
import {assembly,journey,relief} from './vfx-forms.js';
import {discharge,plume,prisms} from './vfx-matter.js';
import {elementalConeAxis} from './vfx-elemental-spells.js';
import {offensiveRayAxis} from './vfx-offensive-spells.js';

export function axisOf(k,cone=false){
  const axis=cone?elementalConeAxis(k.event):offensiveRayAxis(k.event);
  if(!axis)return;
  const a=cone?axis.origin:axis.a,d=cone?axis.direction:[axis.b[0]-a[0],axis.b[1]-a[1]];
  const g=k.group('oriented-'+k.event.spellId,[a[0],k.area.center.y,a[1]]);
  g.rotation.y=-Math.atan2(d[1],d[0]);
  const l=cone?axis.length:Math.hypot(...d),w=cone?l*Math.tan(axis.angle/2):axis.width/2;
  return {g,l,w};
}

function firestream(k,{g,l,w},cone){
  const n=k.economy?10:21;
  const geo=sheets(n,32,5,(u,v,i)=>{
    const side=i/(n-1)*2-1;
    const a=5.1*i+u*5.7;
    const rad=(v-.5)*(.16+.87*Math.sin(u*2.11));
    const thickness=cone?.24:Math.min(w,.39);
    return [u*l*(1.-.077*Math.sin(i*.59)**2),.79+u*(.11+.19*Math.sin(i*4.2))+.2*Math.sin(a*1.4)*u+rad*Math.sin(a),
      side*w*(cone?.96*u:.68)+rad*Math.cos(a)*.62+thickness*Math.sin(a*.7)*.4];
  });
  const fire=layer(k,g,'advancing-fire-jets',geo,ink.fire,`
    attribute float piece;
    varying vec3 f;
    void main(){
      vec3 q=position;
      q.y+=uv.x*.17*sin(uv.x*13.+piece*3.-age*17.);
      f=vec3(uv,piece);
      gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,`varying vec3 f;
    vec4 paint(){
      float u=f.x,v=f.y;
      float x=u-age*${cone?'2.1':'2.9'};
      float n=texture2D(flowTex,vec2(x*.78+f.z*.155,v*.27-age*.15)).r;
      float y=texture2D(flowTex,vec2(x*1.91,v*.47+f.z*.21+n*.33)).r;
      float heat=n*.68+y*.44-abs(v-.5)*.85-.09*u;
      float a=smoothstep(-.14,.02,-x-.38+n*.44)*(1.-smoothstep(.4,.95,-x-.37-n*.34));
      vec3 c=mix(tint*.57,hot,smoothstep(.24,.81,heat));
      return vec4(c,a*smoothstep(.12,.51,heat)*.89*(1.-smoothstep(.84,.998,u-.068*(n-.5)))*smoothstep(.0,.17,min(v,1.-v)));
    }`,3,true);
  animate(k,fire,t=>fade(t,.06,.23,.63,1.23));
  const paths=[];
  for(let j=0;j<37;j++){
    const y=k.rng()-.4,z=(k.rng()-.5)*w*1.91;
    paths.push({path:u=>[u*l,.79+y*u+.15*Math.sin(6*u+j)*u,z*(cone?u:1.)],
      width:.019+.056*k.rng(),start:.02+.28*k.rng(),span:cone?.49:.33,tail:.38});
  }
  strokes(k,g,'fire-splinters',ink.fire,paths);
  const pool=ground(k,g,ink.fire,1,t=>fade(t,.11,.41,.61,1.49),`vec4 paint(){
    float u=p.x*.5+.5;
    float a=smoothstep(0.,.1,age*2.5-u)*(1.-smoothstep(.56,.96,abs(p.y)));
    return vec4(mix(tint,hot,.23),.4*a*(.72+.28*cos(14.*u)));
  }`);
  pool.scale.set(l*.5,w,1);pool.position.x=l*.5;
  flare(k,g,ink.fire,1.1,[0,.76,0],t=>fade(t,.04,.16,.33,.75));
}

// Broken white crests travel through a real rectangular footprint. The
// curl folds back on itself, with thin sheets of spray above the water.
function tidal(k,{g,l,w}){
  const sea=sheets(3,44,48,(u,v,i)=>{
    const a=u*Math.PI*1.37,z=(2*v-1)*w;
    const x=.43*(1.-Math.cos(a))-.26*Math.sin(a)+u*.79-.051*i;
    return [x,(1-Math.cos(a))*(.77-i*.148)+.05,z];
  });
  const wave=layer(k,g,'breaking-wave',sea,ink.water,`
    attribute float piece;varying vec3 f;
    void main(){
      vec3 q=position;float t=age-.006*piece;
      float u=uv.x,v=uv.y;
      q.y*=(.89+.11*sin(v*7.+age*8.)+.07*cos(v*27.+piece))*smoothstep(.04,.38,t);
      q.x+=(-1.2+${(l+1.41).toFixed(4)}*smoothstep(.065,1.18,t))+.17*sin(7.*v)+.06*sin(18.*v-11.*t)*u;
      f=vec3(uv,piece);
      gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,`varying vec3 f;
    vec4 paint(){
      float n=texture2D(flowTex,f.xy*vec2(1.42,.7)+vec2(-age*.91,f.z*.14)).r;
      float b=texture2D(flowTex,f.xy*vec2(2.74,1.93)+n*.44).r;
      float foam=smoothstep(.56,.94,f.x+(n-.53)*.73)*(1.-.47*f.z);
      float streak=pow(abs(sin(f.y*46.+b*4.+age*6.)),9.);
      vec3 c=mix(tint,hot,.1+.66*n+.28*streak);
      return vec4(mix(c,vec3(.96,1.,1.),foam),(.43+.35*n+.31*foam)*smoothstep(.03,.21,f.x)*(1.-smoothstep(.75,1.05,f.x+n*.16)));
    }`,2,true);
  animate(k,wave,t=>fade(t,.02,.26,.96,1.53));
  const foam=ground(k,g,ink.water,1,t=>fade(t,.15,.53,1.02,1.91),`vec4 paint(){
    float r=age-(p.x+1.)*.41;
    float v=texture2D(flowTex,p*.83+vec2(-age,.0)).r;
    return vec4(mix(tint,hot,v),.61*exp(-sq((r-.29)*3.))*smoothstep(.2,.7,v));
  }`);
  foam.position.x=l*.5;foam.scale.set(l*.5,w,1);
  const drops=[];
  for(let i=0;i<84;i++){
    const z=w*(2*k.rng()-1),x=l*k.rng(),h=.88*k.rng();
    drops.push({path:u=>[x+1.05*u,1.19+u*3.05*h-2.89*u*u,z+.13*u*Math.sin(i)],
      width:.026+.03*k.rng(),steps:13,start:.22+.72*x/l,span:.48,tail:.31});
  }
  strokes(k,g,'sea-spray',ink.water,drops);
}

export function wind(k,{g,l,w}){
  strokes(k,g,'rolling-wind',ink.wind,Array.from({length:17},(_,i)=>({
    path:u=>[u*l,.91+.69*Math.sin(13*u+i*2.4),w*.86*Math.cos(13*u+i*2.4)],
    start:.03+i*.092,span:.74,tail:.32,width:.054,steps:61})));
  const wires=sheets(17,49,4,(u,v,i)=>{
    const a=tau*i/17,r=.26+.55*(i%3)/2;
    return [l*u,.91+.61*Math.sin(a+u*4.2)+.098*Math.cos(u*9+i)+(v-.5)*.084,Math.cos(a+u*4.2)*r*w];
  });
  const stream=layer(k,g,'rushing-crosswind',wires,ink.wind,surfaceVertex,`varying vec3 pos;
  vec4 paint(){
    float streak=fract(pos.x-.95*age+pos.z*.381);
    float a=smoothstep(.57,.86,streak)*(1.-smoothstep(.84,.99,streak));
    return vec4(mix(tint,hot,a),(.036+.72*a)*sin(pos.y*3.14159));
  }`);
  animate(k,stream,t=>fade(t,.04,.41,2.09,2.82));
  const leaves=assembly(put=>{
    for(let j=0;j<(k.economy?13:26);j++)
      put(new T.OctahedronGeometry(1),[0,.29+k.rng()*1.29,(k.rng()-.5)*w*1.58],[.12,.017,.055],[0,0,j],j);
  });
  const swirl=relief(k,g,'wind-tossed-leaves',leaves,[0x5d7c19,0xe0e88d],{motion:`
    float u=fract(t*(.91+.25*sin(i))+.619*i);
    float a=t*11.+i;
    q-=pivot;
    q.xy=spin(a)*q.xy;n.xy=spin(a)*n.xy;
    q+=pivot;
    q.x+=u*${l.toFixed(4)};q.y+=.22*sin(a);
    alpha=smoothstep(.0,.11,u)*(1.-smoothstep(.88,1.,u));
  `});
  animate(k,swirl,t=>fade(t,.02,.52,2.17,2.94));
}

export function directed(k){
  const id=k.event.spellId;
  const axis=axisOf(k,id==='burning-hands');
  if(!axis)return false;
  if(id==='tidal-wave')tidal(k,axis);
  else if(id==='gust-of-wind')wind(k,axis);
  else firestream(k,axis,id==='burning-hands');
  return true;
}

export function flames(k,g,r){
  const id=k.event.spellId;
  if(id==='hellish-rebuke'){
    iris(k,g,new T.Vector3(0,.054,0),new T.Vector3(0,1,0),1.46,[0xd30208,0xffaf28],.01,.22,.75,1.71);
    const horns=[];
    for(let i=0;i<9;i++){
      const a=i*tau/9;
      horns.push({path:u=>polar(a+.33*u,.43+.39*Math.sin(u*Math.PI)-.27*u,.04+1.96*u),
        start:.088+.083*k.rng(),span:.46,tail:.79,width:.146,steps:19});
    }
    strokes(k,g,'infernal-talons',ink.fire,horns);
    plume(k,g,[0xfb1300,0xffda6b],.78,2.55,.11,1.47);
    sparks(k,g,ink.fire,{start:.25,y:.12,radius:.55,speed:1.07,span:1.17,up:3.4,gravity:2.7,count:110});
  }else if(id==='flaming-sphere'){
    const sphere=relief(k,g,'rolling-sun',new T.IcosahedronGeometry(.78*r,4),ink.fire,{
      motion:'q.y+=.81+.052*sin(t*4.4);',paint:`
        float heat=texture2D(flowTex,local.xy*.58+local.zz*.26+vec2(hash*.22,-t*.75)).r;
        c=mix(tint*.68,hot,smoothstep(.25,.74,heat+.17*rim));a=.94;`});
    animate(k,sphere,t=>{sphere.scale.setScalar(smooth(t/.53));return fade(t,.05,.42,2.2,2.88);});
    const hood=k.group('solar-tail',[0,.36,0],g);
    plume(k,hood,ink.fire,r*.96,1.76,.02,2.89);
  }else{
    const logs=assembly(put=>{
      for(let j=0;j<7;j++){
        const a=j*tau/7;
        const v=new T.Vector3(...polar(a,-.58,.48)).normalize();
        put(new T.CylinderGeometry(.046,.071,.74,7),polar(a,.205,.237),[1,1,1],
          new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),v));
      }
    });
    const pyre=relief(k,g,'charred-firewood',logs,[0x331606,0xe5561a],{paint:'c*=.28+.93*hash;'});
    animate(k,pyre,t=>fade(t,.01,.22,2.02,2.82));
    plume(k,g,ink.fire,Math.min(r*.78,.57),1.61,.013,2.79);
  }
  ground(k,g,ink.fire,r*1.37,t=>fade(t,.02,.38,1.28,2.09));
}

export function winter(k,g,p,r){
  const knife=k.event.spellId==='ice-knife',at=knife?.635:.28;
  if(knife&&!k.area){
    const end=p.clone();end.y+=.82;
    const path=journey(k,end,.27),aim=new T.Vector3().subVectors(end,k.source).normalize();
    const core=k.group('frost-dagger');
    core.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),aim);
    k.updates.push(t=>core.position.fromArray(path(smooth((t-.058)/.67))));
    const ice=relief(k,core,'carved-ice',new T.OctahedronGeometry(1),ink.ice,{paint:'c+=hot*(.15+shine*.51);'});
    ice.scale.set(.15,.57,.105);
    animate(k,ice,t=>fade(t,.014,.14,.63,.742));
    strokes(k,k.root,'ice-shavings',ink.ice,[0,1,2].map((j)=>({path:u=>path(smooth(u),.086*(j-1),.072*Math.cos(j+u*9)),span:.67,width:.112,start:.058,tail:.44})));
  }
  const pieces=[];
  for(let j=0;j<29;j++){
    const a=j*2.4,b=k.rng();
    pieces.push({at:polar(a,knife?.19:.34,.02),lean:polar(a,knife?r*b:.19*b,0),height:.26+b*(knife?.73:1.03),
      start:at+.15*k.rng(),width:.051+.087*k.rng(),span:1.26});
  }
  prisms(k,g,ink.ice,pieces);
  ground(k,g,ink.ice,r*1.2,t=>fade(t,at-.15,at+.1,at+.46,at+1.2));
  flare(k,g,ink.ice,.95,[0,.61,0],t=>fade(t,at-.06,at+.04,at+.13,at+.61));
  sparks(k,g,ink.ice,{start:at,span:.85,speed:1.65,up:1.38,y:.64,gravity:2.2});
}

export function arc(k,g,p){
  const to=p.clone();to.y+=.79;
  const axis=to.clone().sub(k.source).normalize();
  iris(k,k.root,k.source,axis,.49,ink.spark,.01,.15,1.27,2.25);
  iris(k,k.root,to,axis,.68,ink.spark,.17,.31,1.42,2.28);
  discharge(k,k.root,ink.spark,k.source,to,.094,.18,.52,.22);
  const path=journey(k,to);
  const geometry=sheets(5,k.economy?36:79,1,(u,v,i)=>path(u,(i-2)*.087*Math.sin(u*Math.PI),(v-.5)*.073));
  const m=layer(k,k.root,'witch-lightning',geometry,ink.spark,`
    attribute float piece;varying vec3 f;
    void main(){
      vec3 p=position;
      float j=piece*1.73+floor(age*19.)*.81;
      float h=sin(uv.x*3.14159);
      p.y+=(.13*sin(uv.x*83.+j)+.067*sin(uv.x*167.+j)+.22*sin(uv.x*9.+j))*h;
      p.z+=h*(.24*cos(uv.x*12.+j)+.064*sin(uv.x*91.+j));
      f=vec3(uv,piece);
      gl_Position=projectTrace(modelViewMatrix*vec4(p,1.));
    }`,`varying vec3 f;vec4 paint(){
      float s=abs(f.y-.5)*2.,flow=pow(.5+.5*cos(f.x*15.-age*17.+f.z),3.);
      return vec4(mix(hot,tint,s)*1.54,(1.-s*s)*(.71*flow+.28));}`,4);
  animate(k,m,t=>fade(t,.14,.29,1.75,2.52));
  for(const p of [k.source,to])flare(k,k.root,ink.spark,.8,p.toArray(),t=>fade(t,.01,.18,1.72,2.32));
  ground(k,g,ink.spark,.85,t=>fade(t,.03,.27,1.55,2.52));
}
