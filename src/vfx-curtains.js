import * as T from 'three';
import {layer,polar,sheets,tau} from './vfx-traces.js';
import {assembly,relief} from './vfx-forms.js';
import {life,nFor} from './vfx-lit.js';
import {axisOf} from './vfx-weather.js';


export function curtain(x){
  if(x.form!=='curtain')return false;
  const {k,g,c,r,hue}=x;
  const sun=hue==='sun',sand=hue==='earth';
  const axis=k.area&&axisOf(k);
  const parent=axis?.g??g,span=axis?.l??tau*r*.814,w=Math.min(.284,axis?.w??.182);
  const point=(u,y,z)=>axis?[span*u,y,z]:polar(tau*u,r*.814+z,y);
  const surface=sheets(2,k.economy?42:83,15,(u,v,i)=>point(u,.024+v*(sun?2.429:sand?1.812:2.161),w*(i===1?-.74:.74)));
  const m=layer(k,parent,'rising-curtain',surface,c,`
    varying vec2 f;
    void main(){
      vec3 q=position;
      q.y*=smoothstep(.023,.484,age-.29*uv.x);
      q.y+=uv.y*${sun?'.031':sand?'.119':'.22'}*(sin(22.*uv.x-4.2*age)+.51*cos(51.*uv.x+age*3.));
      q.z+=${sun?'0.':'.035'}*sin(uv.y*5.+uv.x*12.+age*3.);
      f=uv;
      gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,`
    varying vec2 f;
    vec4 paint(){
      vec2 u=f*vec2(${Math.min(12,span*.31).toFixed(3)},.66);
      float a=texture2D(flowTex,u+vec2(${sand?'-.46*age,-.19*age':'.06*age,.48*age'})).r;
      float b=texture2D(flowTex,u*1.71+vec2(.26*a,.19*age)).r;
      float top=exp(-sq((f.y-.959)*26.));
      float dust=smoothstep(.51,.87,a*b+.16*a);
      float rays=pow(max(0.,cos(17.*u.x+.63*sin(3.*age))),11.);
      float caustic=pow(max(0.,cos(16.*a+14.*b)),9.);
      ${sun?`vec3 col=mix(tint,hot,.37+.42*rays+.21*top);
        float opacity=.26+.34*rays+.28*a+.34*top;`:
        sand?`vec3 col=mix(tint,hot,.067+.49*a+.27*dust);
        float opacity=.48+.21*b+.26*dust;`:
        `vec3 col=mix(tint,hot,.12+.24*b+.46*caustic+.49*top);
        float opacity=.31+.22*a+.19*caustic+.39*top;`}
      return vec4(col,opacity*.72*(1.-smoothstep(.947,.999,f.y))*(1.-.31*smoothstep(.93,1.6,age)));
    }`,2,true);
  life(k,m);
  const flecks=assembly(put=>{
    for(let i=0;i<nFor(k,87);i++){
      const p=point(k.rng(),.036,w*(1.79*k.rng()-.89));
      const h=sun?.134:sand?.042:.068;
      put(new T.OctahedronGeometry(1),p,[.019,h,.019],[0,0,sand?.93:.091],i);
    }
  });
  life(k,relief(k,parent,'rising-grains',flecks,c,{
    motion:`float h=fract(.719*t+i*.372);
      q.y+=${sun?'h*2.41':sand?'h*1.96':'(1.-h)*2.31'};
      ${sand?'q.x+=.336*h;':''}
      q.y*=smoothstep(.07,.62,t);alpha=sin(h*3.14159);`,
    paint:'c=mix(tint,hot,.72);a=.86;'
  }));
  return true;
}
