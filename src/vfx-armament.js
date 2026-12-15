import * as T from 'three';
import {followBlade} from './vfx-attachments.js';
import {layer,polar,strokes,tau} from './vfx-traces.js';
import {arcColors,circle,embers,life,list,pool,ripple,seal,shine,spirals,tones} from './vfx-lit.js';
import {assembly,journey,relief,tubes} from './vfx-forms.js';
import {discharge,plume,prisms} from './vfx-matter.js';

export function lightEdge(x){
  const {k,mount,g,c,hue,form}=x;
  const shaft=layer(k,g,'lit-equipment',new T.CylinderGeometry(.029,.072,1,9,15,true),c,`
    varying vec2 f;
    void main(){
      f=uv;
      vec3 q=position;
      q.xz*=1.22+.29*sin(31.*uv.y-11.*age+6.28*uv.x);
      gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,`varying vec2 f;
    vec4 paint(){
      float n=texture2D(flowTex,vec2(.47*f.x,f.y-.83*age)).r;
      float wave=exp(-sq(16.*(f.y-fract(.78*age))));
      float line=pow(max(0.,cos(14.*f.y+6.28*f.x-5.*age)),6.);
      vec3 body=${hue==='prism'?'vec3(.51)+.47*cos(age*2.53+f.y*5.+vec3(0.,2.1,4.2))':'tint'};
      return vec4(mix(body,hot,.74*wave+line*.31),(.27+.68*wave+.57*line+.26*n)*smoothstep(.03,.17,f.y));
    }`,4);
  life(k,shaft,.01,.29,1.74,2.39);
  const base=new T.Vector3(),tip=new T.Vector3(),up=new T.Vector3(0,1,0),direction=new T.Vector3();
  // This runs after token interpolation and after a sustained pose restore.
  // Unaudited or newly hidden equipment cannot retain an old attachment.
  k.root.userData.afterPose=()=>{
    if(!g.visible||!mount.sample(base,tip)){shaft.visible=false;return;}
    g.worldToLocal(base);g.worldToLocal(tip);
    direction.subVectors(tip,base);
    const len=direction.length();
    shaft.visible=len>.06&&shaft.material.opacity>.006;
    shaft.position.lerpVectors(base,tip,.55);
    shaft.scale.y=.89*len;
    shaft.quaternion.setFromUnitVectors(up,direction.normalize());
    shaft.updateMatrixWorld(true);
  };
  if(form==='edge'||form==='quiver')followBlade(k,mount,c,1.09);
}

function cleave(x){
  const {k,g,c,hue,mount,i,at,form,area}=x;
  if(mount&&!i)followBlade(k,mount,c,1.08);
  if(x.releaseOnly)return;
  const vertical=['fire','sun','spark'].includes(hue);
  const time=at+.24+(form==='steel'?i*.027:0);
  const dir=i%2?-1:1;
  const arc=u=>{
    const a=(u-.5)*2.81;
    return [dir*Math.sin(a)*1.08,vertical?1.71-1.54*u:.46+u*.82+.23*Math.cos(a),.76*Math.cos(a)-.18];
  };
  const fan=list(4,j=>({
    start:time+j*.011,span:.206,tail:1.62,width:j?.026:.279,
    path:u=>{const [a,b,d]=arc(u);return [a,b+.032*j,d-j*.043];}
  }));
  strokes(k,g,'edge-shadow',c,[{...fan[0],width:.246}],true);
  strokes(k,g,'contact-slash',c,fan);
  shine(x,[0,.86,.25],1.29,time+.133);
  embers(x,{y:.82,count:73,start:time+.089,speed:2.87,up:1.18,gravity:3.62,span:.74,width:.023});
  if(hue==='fire'||hue==='viridian'){
    plume(k,g,c,.57,1.67,time+.13,1.34);
    if(hue==='viridian')spirals(x,{r:.65,n:4,top:1.78,start:time+.11});
  }else if(hue==='spark'){
    discharge(k,g,c,new T.Vector3(-.78,1.84,0),new T.Vector3(.31,.06,0),time+.07,.096,.39);
    ripple(x,{r:1.76,n:24,at:time+.14});
  }else if(hue==='blood'||hue==='dusk'){
    spirals(x,{r:.71,up:false,start:time+.15,n:8,turns:-.47,top:1.69});
    ripple(x,{at:time+.18,n:13,c:tones.dusk,r:1.36});
  }else if(hue==='sun'){
    const sun=list(19,(_,f)=>({path:u=>[u*Math.cos(tau*f)*1.36,.99+u*Math.sin(tau*f)*1.24,.27],
      width:.082,span:.34,start:time+.124,tail:1.38}));
    strokes(k,g,'flash-of-light',c,sun);
  }else if(form==='steel'){
    const p=g.position.clone();p.y+=.8;
    const path=journey(k,p,.36,(i%2?-1:1)*.39);
    strokes(k,k.root,'steel-wind',c,[{path:u=>path(u),width:.18,tail:.39,span:.31,start:time-.31}]);
  }else circle({...x,at:time},.94,4);
  if(!area&&x.mark!=='-')seal(x,x.mark,{at:time+.21});
  pool({...x,at:time},1.04);
}

function sentries(x){
  const {k,c,g,form,r}=x,shoot=form==='quiver',num=shoot?6:4;
  const geo=assembly(put=>{
    for(let i=0;i<num;i++){
      const a=i*tau/num,rad=r*(shoot?.53:.68),p=polar(a,rad,0);
      const at=y=>[p[0],y,p[2]];
      put(new T.CylinderGeometry(.014,.014,.83,6),at(.49),[1,1,1],[0,0,0],i,p);
      put(new T.ConeGeometry(.073,.19,4),at(.12),[1,1,1],[Math.PI,0,0],i,p);
      for(let j=0;j<3;j++)put(new T.OctahedronGeometry(1),at(.92),[.086,.16,.013],[0,j*Math.PI/3,0],i,p);
    }
  });
  const m=relief(k,g,'hovering-quiver',geo,c,{
    motion:`float u=smoothstep(.03,.52,t-.05*i);
      q.y+=2.34*(1.-u)+.074*sin(t*3.+i);
      ${shoot?'q.xz=spin(t*.76)*q.xz;':''}
      alpha=u;`,paint:'c=mix(tint,hot,shine+.24);'
  });
  life(k,m);
  circle(x,r,num,.15);
  embers(x,{radius:r*.67,start:.45,up:1.81});
}

export function armament(x){
  const {k,g,c,r,form,hue,at,mount}=x;
  if(form==='cleave'||form==='steel')cleave(x);
  else if(form==='edge'||form==='zephyr'||form==='quiver'){
    if(mount)lightEdge(x);
    if(form==='quiver')sentries(x);
    else{
      if(!mount){
        const sword=assembly(put=>{
          put(new T.OctahedronGeometry(1),[0,.165,0],[.11,.52,.05]);
          put(new T.BoxGeometry(.43,.057,.074),[0,-.18,0],[1,1,1]);
          put(new T.CylinderGeometry(.031,.045,.29,7),[0,-.32,0],[1,1,1]);
        });
        const blade=relief(k,g,'blade-apparition',sword,c,{motion:'q.xy=spin(-.52+.13*sin(3.*t))*q.xy;q+=vec3(.52,.96,.09);'});
        life(k,blade);
      }
      if(hue==='prism')arcColors.forEach((tone,i)=>spirals(x,{c:tone,n:1,turns:1+i*.066,start:.04+.036*i,r:.64,span:.88}));
      else spirals(x,{n:hue==='sun'?13:5,r:.67,turns:form==='zephyr'?.73:.28,close:.35,top:form==='zephyr'?.81:1.67});
      seal(x,x.mark,{y:1.83});embers(x,{up:2.36});pool(x);
    }
  }else if(form==='sentries')sentries(x);
  else if(form==='thorns'){
    const shards=list(k.economy?16:38,(i,f)=>{
      const a=f*tau,d=r*(.13+.78*k.rng());
      return {at:polar(a,d,.06),height:.79,width:.087,start:.13+.34*k.rng(),span:.49,lean:[-.51,0,.32]};
    });
    prisms(k,g,c,shards,true);
    const briar=tubes(17,9,5,(u,i)=>[...polar(i*2.4+u*.06,r*(.22+.69*(i%5)/5)+u*.21,.43*u),.068*(1.-u)]);
    life(k,relief(k,g,'impact-thorns',briar,c,{motion:'q.y*=smoothstep(.39,.77,t);'}),.36,.68);
    pool(x,r);
  }else if(form==='bindStrike'){
    const geo=tubes(4,47,6,(u,i)=>[...polar(i*1.57+u*5.18,.49*(1-.23*u),.017+u*1.32),.033*(1-u*.77)]);
    life(k,relief(k,g,'winding-briar',geo,c,{motion:'alpha=smoothstep(.0,.17,t-uv.x*.57);'}));
    seal(x);spirals(x,{n:4,r:.56,turns:.83,close:.23});pool(x);
  }else return false;
  return true;
}
