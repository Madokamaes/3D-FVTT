import * as T from 'three';
import {animate,fade,flare,ground,layer,polar,sheets,smooth,sparks,spectrum as ink,strokes,tau} from './vfx-traces.js';
import {assembly,journey,relief,sign,turn} from './vfx-forms.js';
import {dome} from './vfx-grace.js';

function prismatic(k,g){
  const end=g.position.clone();end.y+=.83;
  const path=journey(k,end,.59);
  const core=k.group('dancing-spectrum');
  k.updates.push(t=>core.position.fromArray(path(smooth((t-.086)/.765))));
  const globe=relief(k,core,'prism-orb',new T.IcosahedronGeometry(.244,3),ink.arcane,{
    paint:`float hue=atan(n.y,n.x)*2.+t*9.+hash;
      vec3 c1=.51+.49*cos(vec3(.0,2.09,4.18)+hue);
      c=mix(c1,vec3(.82,.92,1.),.25*rim+.74*gleam+.21);
      a=1.;`});
  animate(k,globe,t=>fade(t,.02,.26,.72,.89));
  const opal=[0xff4817,0xffc422,0x7afa36,0x1be9ff,0x5567ff,0xd64dff];
  for(let i=0;i<6;i++){
    const a=tau*i/6,color=[opal[i],opal[i]];
    strokes(k,k.root,'prismatic-stream',color,[{path:u=>{
      const d=.14+.132*Math.sin(u*Math.PI);
      return path(smooth(u),d*Math.sin(a+u*8),d*Math.cos(a+u*8));
    },start:.086,span:.765,width:.095,tail:.42,steps:42}]);
    sparks(k,g,color,{count:14,start:.76,y:.86,span:.68,up:1.61,speed:1.94,gravity:2.64});
  }
  flare(k,core,ink.pearl,0.73,[0,0,.14],t=>fade(t,.04,.29,.72,.89));
  flare(k,g,ink.arcane,1.28,[0,.91,0],t=>fade(t,.68,.84,.93,1.28));
  ground(k,g,ink.arcane,1.34,t=>fade(t,.68,.89,1.02,1.53));
}

function unmake(k,g,counter){
  const color=counter?[0xff2938,0xffb68b]:ink.arcane;
  const end=g.position.clone();end.y+=1.02;
  if(counter){
    const path=journey(k,end,.11);
    const wave=[];
    for(let j=0;j<5;j++)wave.push({path:u=>path(u,.19*Math.sin(j*1.26+u*7),.11*Math.cos(j*1.26+u*7)),
      start:.04+j*.013,span:.327,width:.087,tail:.83});
    strokes(k,k.root,'countercast',ink.arcane,wave);
    sign(k,g,'interruption',color,.686,1.53,`
      d=min(abs(r-.537)-.058,max(abs(p.x-p.y)*.707-.068,r-.55));`,{at:.236,hold:.61,end:.984});
  }
  if(counter){
    // Split the incoming stroke sharply around a single collision point.
    const burst=[];
    for(let i=0;i<28;i++){
      const a=i*2.4,d=.27+.86*k.rng(),z=k.rng()-.5;
      burst.push({path:u=>[Math.cos(a)*d*u,.96+Math.sin(a)*d*u,z*u],
        start:.345+.059*k.rng(),span:.193,tail:.94,width:.044+k.rng()*.083,steps:9});
    }
    strokes(k,g,'counter-shock',color,burst);
    sparks(k,g,color,{start:.38,y:1.04,speed:1.12,up:1.08,gravity:2.32,count:57,span:.86});
  }else{
    // The casting sphere unravels into distinct falling triangular splinters.
    const geo=assembly(put=>{
      const count=k.economy?35:72;
      for(let j=0;j<count;j++){
        const a=j*2.399,b=Math.acos(2*(j+.5)/count-1),s=.69;
        put(new T.OctahedronGeometry(1),polar(a,s*Math.sin(b),.8+s*Math.cos(b)),[.083,.134,.043],
          [Math.PI/2-b,-a+Math.PI/2,j*.73]);
      }
    });
    const m=relief(k,g,'dispersing-fragments',geo,ink.arcane,{
      motion:`float u=max(0.,t-.52-.034*sin(i));
        q-=pivot;
        q.yz=spin(u*5.)*q.yz;
        q+=pivot;
        q.xz*=1.-.67*u;q.xz=spin(2.3*u)*q.xz;
        q.y+=1.3*u+.36*sin(i)*u;
        alpha=smoothstep(.02,.19,t)*(1.-smoothstep(.19,.83,u))*smoothstep(.03,.17,q.y);`,
      paint:'c=mix(tint,hot,rim+.41*gleam);a=.44+.31*rim;'});
    animate(k,m,t=>fade(t,.014,.23,.86,1.5));
    const wind=[];
    for(let j=0;j<4;j++)wind.push({path:u=>polar(tau*j/4-u*5.64,.47+.88*u,.16+1.34*u),
      width:.071,start:.07+j*.043,span:.58,tail:.93,steps:36});
    strokes(k,g,'dispel-vortex',ink.silver,wind);
  }
  const hit=counter?.39:.58;
  flare(k,g,color,1.4,[0,.88,.06],t=>fade(t,hit-.09,hit,hit+.08,hit+.38));
  ground(k,g,color,1.27,t=>fade(t,.06,hit,.62,1.16));
}

function step(k,g){
  // Only the public point of departure is known. The token and actual
  // destination remain owned by the native teleport action.
  const vapour=sheets(14,32,6,(u,v,i)=>polar(i*2.4+u*4.41,.23+.61*v,.04+u*(1.43+.57*Math.cos(i))));
  const m=layer(k,g,'misty-departure',vapour,ink.silver,`
    attribute float piece;varying vec3 f;
    ${turn}
    void main(){
      vec3 q=position;
      q.xz=spin(-age*4.+piece*.02)*q.xz*(.8+.36*sin(age*5.));
      q.y*=.29+smoothstep(.07,.62,age);
      f=vec3(uv,piece);
      gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,`varying vec3 f;vec4 paint(){
      float n=texture2D(flowTex,vec2(f.x-age*.89,f.y*.56+f.z*.12)).r;
      return vec4(mix(tint,hot,n),n*.71*sin(3.14159*f.y)*(1.-smoothstep(.51,1.,f.x)));
    }`,2,true);
  animate(k,m,t=>fade(t,.021,.34,.61,1.34));
  const paths=[];
  for(let i=0;i<22;i++){
    const a=2.4*i,h=.86+k.rng();
    paths.push({path:u=>polar(a+1.91*u,.74*(1-u),.01+h*u),
      width:.064,start:.069+i*.009,span:.356,tail:.84});
  }
  strokes(k,g,'vanishing-contrails',ink.silver,paths);
  flare(k,g,ink.arcane,1.39,[0,.73,0],t=>fade(t,.17,.43,.47,.72));
  sparks(k,g,ink.silver,{start:.37,y:.31,radius:.22,speed:.63,up:2.27,gravity:.25,span:1.14});
}

// Paired feather fans. A traveling rotation from shoulder to tip drives
// the downstroke; individual primaries flex with a small phase delay.
function flight(k,g){
  const count=k.economy?10:17;
  const geo=sheets(count*4,17,6,(u,v,i)=>{
    const j=i%count,s=(Math.floor(i/count)%2)?1:-1;
    const f=j/(count-1),inner=i>=2*count,rad=inner?.71:1;
    const blade=(v-.5)*Math.sin(u*Math.PI)**.63*(inner?.174:.227);
    const a=.27+1.1*f;
    const len=rad*(1.52-.69*f);
    return [s*(.087+u*len+.21*rad*Math.sin(Math.PI*u)+blade*Math.sin(a)),
      .93+rad*(.82-f*1.41)*u+.36*rad*Math.sin(u*3.36)*(1-.31*f)+blade*Math.cos(a)*1.44,
      -.19-.41*u-.39*f*u+.12*Math.sin(3.14*u)+.12*inner];
  });
  const m=layer(k,g,'winged-flight',geo,ink.silver,`
    attribute float piece;varying vec3 f;
    ${turn}
    void main(){
      vec3 q=position;
      float s=sign(q.x),t=age-uv.x*.127;
      float a=.14+.25*cos(t*4.2)-.57*(1.-smoothstep(.02,.42,t));
      q.xy=vec2(0.,.87)+spin(s*a)*(q.xy-vec2(0.,.87));
      q.z+=.23*sin(t*4.2)*uv.x;
      q.y+=.09*cos(age*4.2-.2);
      f=vec3(uv,piece);
      gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,`varying vec3 f;
    vec4 paint(){
      float x=abs(f.y-.5)*2.;
      float shaft=exp(-sq(x*12.));
      float vane=pow(.5+.5*cos(137.*(f.x-x*.063)),3.);
      float edge=exp(-sq((x-.94)*14.));
      float s=clamp(f.x*.52+shaft*.62+edge*.43+.13*vane,0.,1.);
      return vec4(mix(tint*.52,hot,s),(.47+.27*s+.21*vane)*(1.-smoothstep(.83,1.,x)*.66));
    }`,3,true);
  animate(k,m,t=>fade(t,.014,.39,2.01,2.77));
  sparks(k,g,ink.silver,{count:46,start:.32,radius:.83,span:1.47,y:1.31,up:-.38,speed:.56,gravity:.93});
  ground(k,g,ink.silver,1.14,t=>fade(t,.014,.55,1.41,2.66));
}

function daggers(k,g,r){
  const n=k.economy?6:11;
  const blades=assembly(put=>{
    for(let i=0;i<n;i++){
      put(new T.OctahedronGeometry(1),[0,.174,0],[.074,.33,.026],[0,0,0],i);
      put(new T.BoxGeometry(1,1,1),[0,-.069,0],[.262,.041,.046],[0,0,0],i);
      put(new T.CylinderGeometry(.026,.023,.176,6),[0,-.175,0],[1,1,1],[0,0,0],i);
      put(new T.OctahedronGeometry(.044),[0,-.29,0],[1,1,1],[0,0,0],i);
    }
  });
  const m=relief(k,g,'whirling-knives',blades,ink.silver,{
    motion:`float a=i*2.39996+t*(2.3+.39*sin(i));
      q.xy=spin(-1.23+.37*cos(i*3.3+t*2.29))*q.xy;
      n.xy=spin(-1.23+.37*cos(i*3.3+t*2.29))*n.xy;
      q*=min(.83,${r.toFixed(3)}*.96);
      q.z+=${r.toFixed(3)}*(.56+.067*cos(i));
      q.y+=.84+.59*sin(i*3.64+t*2.);
      q.xz=spin(a)*q.xz;n.xz=spin(a)*n.xz;`,
    paint:'c=mix(tint*.29,hot,.16+.77*shine);c+=vec3(.36,.58,.78)*gleam;a=.96;'});
  animate(k,m,t=>fade(t,.03,.54,1.98,2.78));
  const slash=sheets(n,16,1,(u,v,i)=>polar((u-1.)*.89,r*.63,.063*(v-.5)));
  const trail=layer(k,g,'revolving-cuts',slash,ink.silver,`
    attribute float piece;varying vec2 f;
    ${turn}
    void main(){
      float a=piece*2.39996+age*(2.3+.39*sin(piece));
      vec3 q=position;
      q.xz=spin(a+1.57)*q.xz;
      q.y+=.84+.59*sin(piece*3.64+age*2.);
      f=uv;gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,'varying vec2 f;vec4 paint(){return vec4(hot,.48*sq(f.x));}');
  animate(k,trail,t=>fade(t,.13,.51,1.84,2.59));
  ground(k,g,ink.wind,r,t=>fade(t,.03,.39,1.88,2.66));
}

function weapon(k,g){
  const hammer=assembly(put=>{
    put(new T.BoxGeometry(1,1,1),[0,.45,0],[.65,.27,.246]);
    for(const s of [-1,1]){
      put(new T.CylinderGeometry(.218,.17,.126,6),[s*.34,.45,0],[1,1,1],[0,0,-s*Math.PI/2]);
      put(new T.OctahedronGeometry(.113),[0,.45,.114*s],[1,1,.53]);
    }
    put(new T.CylinderGeometry(.057,.04,.86,10),[0,-.081,0],[1,1,1]);
    for(let i=0;i<5;i++)put(new T.TorusGeometry(.053,.013,5,12),[0,-.36+i*.142,0],[1,1,1],[Math.PI/2,0,0]);
    put(new T.OctahedronGeometry(.094),[0,-.526,0],[1,1.22,1]);
  });
  const m=relief(k,g,'spirit-hammer',hammer,ink.gold,{
    motion:'q.y+=.08*cos(t*3.6);',paint:'c=mix(tint*.48,hot,.13+.83*shine+.23*rim);a=.79+.2*rim;'});
  animate(k,m,t=>{
    const lift=smooth(t/.43),strike=smooth((t-.43)/.24)-smooth((t-.68)/.44);
    m.rotation.z=.78*lift-1.88*strike;m.rotation.y=-.29;
    m.position.set(-.75+.49*strike,.93+.69*lift-.72*strike,.18);
    m.scale.setScalar(.32+.76*lift);
    return fade(t,.067,.44,2.2,2.92);
  });
  const path=u=>[-1.09+u*1.34,1.99+.16*Math.sin(Math.PI*u)-.91*u*u,.18];
  strokes(k,g,'divine-swing',ink.gold,[{path,start:.408,span:.26,width:.226,tail:.85}]);
  sparks(k,g,ink.gold,{count:74,start:.61,y:1.03,span:.93,speed:1.32,up:1.79,gravity:3.72});
  flare(k,g,ink.gold,1.16,[0,1.,.1],t=>fade(t,.55,.66,.73,1.07));
  ground(k,g,ink.gold,1.2,t=>fade(t,.31,.67,.83,1.48));
}

export function arcana(k,{g,r}){
  const id=k.event.spellId;
  if(id==='fly')flight(k,g);
  else if(id==='spiritual-weapon')weapon(k,g);
  else if(id==='cloud-of-daggers')daggers(k,g,r);
  else if(id==='leomunds-tiny-hut')dome(k,g,r,true);
  else if(id==='misty-step')step(k,g);
  else if(id==='chromatic-orb')prismatic(k,g);
  else unmake(k,g,id==='counterspell');
}
