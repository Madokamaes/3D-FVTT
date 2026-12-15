import * as T from 'three';
import {layer,polar,sheets,tau} from './vfx-traces.js';
import {assembly,relief} from './vfx-forms.js';
import {effigy} from './vfx-effigy.js';
import {gauze,life,pool,seal,shine} from './vfx-lit.js';

function scene(x){
  const {k,g,c,r,form,hue}=x;
  const garden=form==='landscape',major=hue==='arcane',small=hue==='silver';
  effigy(x,'painted-illusion',({rod,ball,box,gem,cut,ring})=>{
    if(garden){
      ball([0,.006,0],[.867,.103,.852],0);
      for(let i=0;i<9;i++){
        const a=i*2.399;
        const p=polar(a,i===0?.081:.34+k.rng()*.381,.021);
        const y=i===0?.911:.41+k.rng()*.43;
        rod(p,[p[0],y,p[2]],.048,.021,4,i);
        for(let j=0;j<3;j++){
          const at=y*(.34+.196*j);
          rod([p[0],at,p[2]],[p[0],at+y*.511,p[2]],y*(.273-j*.056),.002,j===2?1:0,i);
        }
      }
    }else if(small){
      box([0,.223,0],[.614,.386,.451],0);
      for(let d of [-1,1]){
        box([.236*d,.246,-.008],[.05,.459,.489],4);
        box([0,.289,.236*d],[.644,.049,.048],4);
      }
      gem([0,.262,.271],[.066,.081,.021],2);
    }else{
      const count=major?5:1;
      for(let i=0;i<count;i++){
        const [a,,b]=polar(i*tau/4+.786,i?.55:0,0);
        const h=i?.792:1.026,w=i?.127:.237;
        rod([a,.031,b],[a,h,b],w,w*.84,1,i);
        rod([a,h,b],[a,h+.421,b],w*1.35,.006,3,i);
        for(let j=0;j<6;j++){
          const angle=j*tau/6;
          const p=[a+Math.cos(angle)*w*.901,h*.77,b+Math.sin(angle)*w*.901];
          box(p,[.047,.114,.041],2,i,[0,-angle,0]);
        }
        ring([a,h,b],[w,w,w],2,i,[Math.PI/2,0,0]);
        if(i)box([a,.241,0],[.129,.46,.812],6,i);
      }
    }
  },{
    pose:`q.y*=smoothstep(.0,.714,t-.021*j);
      q.x+=.009*sin(33.*q.y+3.*t);`,
    surface:`float lineMask=pow(max(0.,sin(82.*local.y-3.117*t)),5.);
      float shimmer=exp(-sq(21.*(local.y-fract(.38*t)*1.61)));
      a*=.37+.23*rim+.137*hash+.23*shimmer;
      c=mix(c,hot,.29*lineMask+.39*shimmer);`,
    unit:r*(small?.871:major?.754:.869),yaw:.36
  });
  pool(x,r,.84);
  if(!small)gauze(x,{r:r*.701,open:.141,n:10,h:1.16,wind:.43,density:.477});
  seal(x,x.mark,{y:small?1.127:1.916,head:false,size:.28});
}

function enclosure(x){
  const {k,g,c,form,r}=x;
  const alarm=form==='alarm';
  const points=k.area?k.area.points.map(([a,b])=>[a-g.position.x,b-g.position.z]):[[-r,-r],[r,-r],[r,r],[-r,r]];
  const n=points.length;
  const bars=assembly(put=>{
    for(let i=0;i<n;i++){
      const [a,b]=points[i],[d,e]=points[(i+1)%n];
      const rot=[0,-Math.atan2(e-b,d-a),0];
      const len=Math.hypot(d-a,e-b);
      for(const y of alarm?[.046,.187]:[.041,1.766]){
        put(new T.BoxGeometry(len,.029,.026),[(a+d)*.5,y,(b+e)*.5],[1,1,1],rot,i);
      }
      if(n<=12||i%4===0){
        const h=alarm?.279:1.78;
        put(new T.BoxGeometry(.038,h,.038),[a,h/2,b],[1,1,1],[0,0,0],i);
        put(new T.OctahedronGeometry(.086),[a,h,b],[1,1.51,1],[0,0,0],i);
      }
    }
  });
  life(k,relief(k,g,'sealed-edge',bars,c,{
    motion:'q.y*=smoothstep(.0,.54,t);',
    paint:'c=mix(tint,hot,.47+.26*cos(t*3.+i));a=.74;'
  }));
  if(!alarm){
    const walls=sheets(n,3,9,(u,v,i)=>{
      const [a,b]=points[i],[d,e]=points[(i+1)%n];
      return [a+u*(d-a),v*1.76,b+u*(e-b)];
    });
    const m=layer(k,g,'frosted-boundary',walls,c,`
      varying vec2 f;
      void main(){
        f=uv;
        vec3 q=position;
        q.y*=smoothstep(.0,.54,age);
        gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
      }`,`
      varying vec2 f;
      vec4 paint(){
        float bands=.5+.5*cos(f.x*49.+f.y*28.+age*2.2);
        float mask=pow(abs(f.y*2.-1.),3.);
        float frost=texture2D(flowTex,f*.71+age*.031).r;
        return vec4(mix(tint,hot,.21+.39*frost),.061+.131*mask+.124*frost+.076*pow(bands,8.));
      }`,2,true);
    life(k,m);
  }else{
    effigy(x,'alarm-bell',({rod,ring,ball})=>{
      rod([0,.019,0],[0,.431,0],.254,.119,4);
      ring([0,.033,0],[.269,.269,.317],2,0,[Math.PI/2,0,0]);
      ball([0,-.043,0],[.074,.093,.074],4);
      ring([0,.501,0],[.086,.086,.074],4);
    },{position:[0,.881,0],pose:'q.y-=.51;q.xy=spin(.519*sin(13.*t)*exp(-1.13*t))*q.xy;q.y+=.51;'});
    shine(x,[0,.879,.029],1.2,.26);
  }
  if(!alarm)seal(x,x.mark,{y:1.051,size:.416,head:false});
}

export function fables(x){
  switch(x.form){
    case 'chamber':case 'alarm':enclosure(x);break;
    case 'mirage':case 'landscape':scene(x);break;
    default:return false;
  }
  return true;
}
