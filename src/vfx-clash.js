import * as T from 'three';
import {animate,fade,polar,strokes,tau} from './vfx-traces.js';
import {assembly,journey,relief} from './vfx-forms.js';
import {circle,embers,gauze,life,list,ripple,seal,shine,spirals,tones} from './vfx-lit.js';
import {discharge} from './vfx-matter.js';

function blast(x){
  const {k,g,r,c,form}=x;
  const door=form==='thunderDoor';
  const geometry=assembly(put=>{
    for(let i=0;i<4;i++)put(new T.TorusGeometry(1,.029,6,64),[0,0,0],[1,1,1],[Math.PI/2,0,0],i);
  });
  const m=relief(k,g,'sonic-pressure',geometry,c,{
    motion:`float d=clamp((t-.081*i-.121)*1.941,0.,1.);
      q.xz*=(.042+.92*d)*${r.toFixed(4)};q.y+=.83+(i-1.51)*.346*d;
      q.y+=.048*sin(17.*d+18.*q.z);
      alpha=sin(d*3.14159);`,
    paint:'c=mix(tint,hot,.76);a=.76;'
  });
  life(k,m,.034,.16,.921,1.);
  if(door){
    for(let i=0;i<3;i++){
      const start=new T.Vector3((i-1)*.611,3.91,-.31);
      discharge(k,g,c,start,new T.Vector3(.029,.021,.021),.071+.057*i,.137,.74,.21);
    }
    gauze(x,{r:.691,n:8,h:2.94,slope:3.1,density:.84});
    spirals(x,{n:10,r:.94,top:2.44,turns:.61,close:.83});
  }
  ripple(x,{n:27,h:.51,r,span:.38,at:.217});
  shine(x,[0,.919,0],1.7,.337);
  embers(x,{y:.261,speed:r*1.67,up:1.71,count:73,gravity:5.,span:.612});
}

function swords(x){
  const {k,g,c,r}=x;
  const num=k.economy?8:12;
  const ring=assembly(put=>{
    for(let i=0;i<num;i++){
      const a=tau*i/num;
      const face=[0,-a,-Math.PI/2];
      put(new T.OctahedronGeometry(1),polar(a,.481,0),[.098,.621,.051],face,i);
      put(new T.BoxGeometry(.437,.053,.079),polar(a,.121,0),[1,1,1],face,i);
      put(new T.CylinderGeometry(.032,.038,.291,7),polar(a,-.029,0),[1,1,1],face,i);
    }
  });
  const m=relief(k,g,'circle-of-swords',ring,c,{
    motion:`float u=smoothstep(0.,.61,t-.043*sin(i*3.4));
      float d=smoothstep(.399,.979,t-.019*cos(i));
      float theta=i*6.2831853/${num}.;
      q*=.27+.73*u;
      q.xz+=vec2(cos(theta),sin(theta))*(.49+${(r*.51).toFixed(3)}*d);
      q.xz=spin(t*1.22)*q.xz;
      q.y+=.12+.79*u+.144*cos(2.*i);
      alpha=1.-smoothstep(.35,1.,d);`,
    paint:'c=mix(tint,hot,.41+.47*shine);'
  });
  life(k,m,.01,.291,.84,1.157);
  ripple(x,{n:num,r,at:.47,h:.89,span:.39});
  circle(x,r,12,.66);
  shine(x,[0,.78,0],1.36,.49);
}

function flight(x){
  const {k,g,c,form}=x;
  const rock=form==='stoneShot',pull=form==='pull';
  const target=g.position.clone().add(new T.Vector3(0,.91,0));
  if(pull){
    const line=journey(k,target,.06,.03);
    discharge(k,k.root,c,k.source,target,.047,.071,.37,.176);
    strokes(k,k.root,'returning-lightning',tones.silver,list(5,(i,f)=>({
      path:u=>line(1.-u,.133*Math.sin(f*tau+u*11.),.167*Math.cos(f*tau+u*11.)),
      width:.089,start:.284+i*.023,span:.371,tail:.753
    })));
    shine(x,[0,.862,.151],1.17,.271);
    seal(x,x.mark,{at:.241});
  }else{
    const wakes=[];
    for(let j=0;j<(rock?1:3);j++){
      const path=journey(k,target,rock?.557:.296+j*.413,rock?.041:(j-1)*.763);
      const shape=rock?new T.DodecahedronGeometry(.178):new T.IcosahedronGeometry(.115,1);
      const core=relief(k,k.root,'moving-'+form,shape,c,{
        motion:'q.xy=spin(11.*t)*q.xy;q.yz=spin(6.*t)*q.yz;',
        paint:rock?'c=mix(tint*.6,hot,.29*lit+.221*hash);':'c=mix(tint,hot,.47+.48*shine);'
      });
      const start=.046+j*.119,span=.477;
      animate(k,core,t=>{
        const u=Math.max(0,Math.min(1,(t-start)/span));
        core.position.fromArray(path(u));
        return fade(t,start,start+.077,start+span,start+span+.086);
      });
      for(let i=0;i<4;i++)wakes.push({
        path:u=>path(u,.064*Math.cos(11.*u+i*1.57),.069*Math.sin(11.*u+i*1.57)),
        width:rock?.064:.094,span,start,tail:rock?.39:.72
      });
      shine(x,[0,.87,.231],rock?1.03:.74,start+span);
    }
    strokes(k,k.root,'missile-tails',c,wakes);
  }
  embers(x,{count:53,y:.86,start:pull?.26:.536,speed:1.862,radius:.071,gravity:4.77,span:.712,up:1.78});
}

export function clash(x){
  switch(x.form){
    case 'clap':case 'thunderDoor':blast(x);break;
    case 'swords':swords(x);break;
    case 'missiles':case 'stoneShot':case 'pull':flight(x);break;
    default:return false;
  }
  return true;
}
