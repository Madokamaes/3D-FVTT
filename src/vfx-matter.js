import * as T from 'three';
import {animate,layer,sheets,fade,polar,tau,strokes} from './vfx-traces.js';

// Cut-glass prisms. The six planes of each piece have individual normals,
// a bright bevel and a soft, dark interior. Travel is done on the GPU.
export function prisms(k,g,colors,pieces,fall=false){
  const items=k.economy?pieces.filter((_,i)=>i%2===0):pieces;
  if(!items.length)return;
  const geo=sheets(items.length*6,3,1,(u,v,i)=>{
    const {height:h,width:w}=items[Math.floor(i/6)],a=(i%6+v)*tau/6;
    return polar(a,[0,1,.8,.02][Math.round(u*3)]*w,u*h);
  });
  const anchors=[],dirs=[],clocks=[];
  for(const p of items)for(let j=0;j<48;j++){
    anchors.push(...p.at);dirs.push(...p.lean);
    clocks.push(p.start,p.span,p.height);
  }
  geo.setAttribute('anchor',new T.Float32BufferAttribute(anchors,3));
  geo.setAttribute('lean',new T.Float32BufferAttribute(dirs,3));
  geo.setAttribute('clock',new T.Float32BufferAttribute(clocks,3));
  const m=layer(k,g,fall?'shards-of-hail':'crystalline-spires',geo,colors,
    `attribute vec3 anchor,lean;attribute vec3 clock;attribute float piece;
    varying vec4 pos;
    void main(){
      float f=clamp((age-clock.x)/clock.y,0.,1.);
      float open=smoothstep(0.,.29,f);
      vec3 q=position;
      ${fall?`q.y+=clock.z*(1.-f)*3.8;
        q+=lean*(1.-f);open=smoothstep(0.,.1,f);`:`q+=lean*uv.x;
        q*=open;q.y*=1.-.73*smoothstep(.63,1.,f);`}
      pos=vec4(uv,piece,open*(1.-smoothstep(${fall?'.81':'.58'},1.,f)));
      gl_Position=projectTrace(modelViewMatrix*vec4(q+anchor,1.));
    }`,
    `varying vec4 pos;
    vec4 paint(){
      float glint=pow(.5+.5*sin(2.1*pos.z+1.65*age),4.);
      float edge=line(abs(pos.y-.5)-.49,.006)+.6*line(pos.x-.6667,.006);
      float s=clamp(.08+.48*glint+.65*edge+.26*pos.x,0.,1.);
      return vec4(mix(tint*.45,hot,s)*(1.+edge),pos.w*(.67+.33*s));
    }`,2,true);
  const start=Math.min(...items.map(p=>p.start)),end=Math.max(...items.map(p=>p.start+p.span));
  return animate(k,m,t=>t>=start&&t<end?1:0);
}

// Nested, curling flame sheets. Each tongue is curved in three dimensions
// around the column so the plume retains a silhouette seen from above.
export function plume(k,g,colors,r,h,start,span,down=false){
  const n=k.economy?11:21;
  const seed=Array.from({length:n},(_,i)=>[i*2.4,.36+.54*k.rng(),.62+.38*k.rng()]);
  const geometry=sheets(n,16,4,(u,v,i)=>{
    const [a,d,l]=seed[i],z=down?1-u:u;
    const radius=(.13+Math.pow(1-z,.68)*d)*r;
    return polar(a+(v-.5)*1.39+z*1.12,radius,.05+z*l*h);
  });
  const m=layer(k,g,'living-fire',geometry,colors,
    `attribute float piece;varying vec3 pos;uniform float at;
     void main(){
       float t=max(0.,age-at),u=uv.x;
       vec3 q=position;
       float twist=.26*sin(t*8.+piece+u*4.)+t*.89;
       q.xz=mat2(cos(twist),-sin(twist),sin(twist),cos(twist))*q.xz;
       q.xz*=.89+.17*sin(11.*u-13.*t+piece);
       pos=vec3(uv,piece);
       gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
     }`,
    `varying vec3 pos;uniform float at;
     vec4 paint(){
       float t=age-at;
       vec2 p=pos.yx;
       float r=abs(p.x-.5)*2.;
       float n=texture2D(flowTex,p*vec2(.27,.68)+vec2(pos.z*.47,-t*.81)).r;
       float f=texture2D(flowTex,p*vec2(.33,1.27)+vec2(n*.23,-t*1.31)).r;
       float fire=n*.49+f*.51;
       float tip=${down?'1.-p.y':'p.y'};
       float edge=fire*.91+.13-r*r*.39-tip*.33;
       float a=smoothstep(.095,.52,edge)*smoothstep(-.05,.22,t*2.47-p.y+.16*fire);
       float heat=smoothstep(.24,.62,edge+n*.08);
       vec3 dark=tint*vec3(.79,.16,.08);
       vec3 flame=mix(mix(dark,tint,heat),hot,sq(heat));
       return vec4(flame*(.94+.34*heat),a*(.39+.33*heat)*(1.-smoothstep(.73,1.,tip)));
     }`,2,true);
  m.material.uniforms.at={value:start};
  animate(k,m,t=>fade(t,start,start+.24*span,start+.56*span,start+span));
  return m;
}

// One branched discharge with fresh forks for the short return strokes.
export function discharge(k,g,colors,from,to,start,width,spread,span=.14){
  const paths=[],r=k.rng;
  function branch(a,b,delta,at,w,main){
    const n=main?24:7,poly=[a];
    for(let i=1;i<n;i++){
      const u=i/n,p=a.clone().lerp(b,u),s=delta*Math.sin(u*Math.PI)**.48;
      p.x+=(r()-.5)*s;p.y+=(r()-.5)*s*1.41;p.z+=(r()-.5)*s;
      poly.push(p);
    }
    poly.push(b);
    const path=u=>{
      const j=Math.min(n-1,Math.floor(u*n));
      return poly[j].clone().lerp(poly[j+1],u*n-j).toArray();
    };
    paths.push({path,start:at,width:w,span,tail:main?2.07:1.39,taper:.17,steps:n});
    if(main)for(let j=0;j<(k.economy?3:7);j++){
      const i=3+j*3,s=poly[i],e=s.clone().lerp(b,.26);
      e.y+=(r()-.41)*spread*2.25;e.z+=(r()-.5)*spread*2.04;
      branch(s,e,spread*.46,at+span*i/n,w*.38,false);
    }
  }
  for(let i=0;i<3;i++)branch(from,to,spread,start+i*.105,width*(i===1?.71:1),true);
  strokes(k,g,'forked-aftercurrent',colors,paths);
}
