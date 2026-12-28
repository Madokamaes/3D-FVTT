import * as T from 'three';
import {animate,fade,flare,ground,polar,sparks,spectrum,strokes,tau} from './vfx-traces.js';
import {assembly,journey,relief} from './vfx-forms.js';
import {arcColors,life,list,tones} from './vfx-lit.js';
import {discharge,plume,prisms} from './vfx-matter.js';
import {pressure} from './vfx-rifts.js';

const palette=new Map(Object.entries({fire:spectrum.fire,lightning:spectrum.spark,cold:spectrum.ice,
  acid:spectrum.acid,poison:[0x14ab56,0xa5f868],thunder:[0x3764cd,0xd3edff]}));
export const elementColor=type=>palette.get(type);

export function orbFlight(k,g,bolt=false){
  const type=bolt?'fire':k.event.element,c=elementColor(type)??tones.prism;
  const fire=type==='fire',cold=type==='cold',zap=type==='lightning',sonic=type==='thunder',
    acid=type==='acid',toxic=type==='poison',prism=!palette.has(type);
  const dest=g.position.clone();dest.y+=.89;
  const path=journey(k,dest,bolt?.13:.47,bolt?0:.26),ball=k.group('elemental-heart');
  const size=bolt?.135:.231;
  const heart=relief(k,ball,'orb-core',new T.IcosahedronGeometry(size,cold?0:3),c,{
    motion:`q.xy=spin(t*6.)*q.xy;n.xy=spin(t*6.)*n.xy;
      q*=1.+${fire?'.17':acid||toxic?'.08':'.022'}*sin(34.*q.y+age*21.);`,
    paint:`float b=texture2D(flowTex,shape.xy*1.64+vec2(-age,age*.51)).r;
      float storm=pow(.5+.5*cos(26.*b+age*6.),6.);
      c=${prism?'(.52+.47*cos(vec3(0.,2.1,4.2)+b*9.+5.*t))':'mix(tint,hot,clamp(rim+.65*storm+.24*lit,0.,1.))'};
      a=.65+.29*rim;`});
  animate(k,heart,t=>{
    const u=Math.min(1,Math.max(0,(t-.147)/.565));
    ball.position.fromArray(path(u));ball.scale.setScalar(.06+fade(t,0,.15,.69,.76));
    return fade(t,0,.11,.69,.75);
  });
  flare(k,ball,c,1.13,[0,0,0],t=>fade(t,0,.17,.69,.78));
  if(cold||acid||toxic||fire){
    const body=assembly(put=>{
      for(let i=0;i<18;i++){
        const a=i*2.4,d=(.44+k.rng()*.83)*size,b=size*(.11+.25*k.rng());
        put(cold?new T.OctahedronGeometry(1):new T.IcosahedronGeometry(1,1),polar(a,d,size*(k.rng()-.5)*1.51),
          [b,cold?size*.76:b,b],[a,i,i*3],i);
      }
    });
    life(k,relief(k,ball,'nucleation',body,c,{motion:'q.yz=spin(t*7.+i)*q.yz;q.xz=spin(t*4.)*q.xz;'}),0,.16,.66,.76);
  }
  if(zap)for(let j=0;j<4;j++)discharge(k,ball,c,new T.Vector3(-.37,0,0),new T.Vector3(.37,0,0),.1+j*.137,.073,.24,.23);
  const wakes=list(bolt?7:12,(i,f)=>({
    start:.143+i*.002,span:.566,steps:61,tail:bolt?.31:zap?.48:sonic?.53:.69,
    width:i===0?.16:fire?.093:cold?.024:.05,
    path:u=>{
      const a=tau*f+u*(sonic?48:fire?8:cold?2:toxic?23:17),d=(i?1:0)*Math.sin(u*3.14)*((toxic?.32:cold?.155:.22)+(zap?.17*Math.sin(173*u+i):fire?.09*Math.sin(42*u+i):0));
      return path(u,d*Math.cos(a),d*Math.sin(a)-(acid?.39*(1-u)*Math.abs(Math.sin(4*u+i)):toxic?.17*Math.sin(6*u+i):0));
    }
  }));
  if(prism)arcColors.forEach((color,j)=>strokes(k,k.root,'spectral-strand',color,wakes.slice(j*2,j*2+2)));
  else strokes(k,k.root,'elemental-wake',c,wakes);
  const site=k.group('detonation',[0,.89,0],g);
  flare(k,site,c,1.35,[0,0,0],t=>fade(t,.66,.727,.776,1.14));
  if(fire)plume(k,g,c,bolt?.49:.78,bolt?1.49:2.13,.696,1.04);
  if(cold)prisms(k,g,c,list(19,(i,f)=>({at:polar(tau*f,.47,.04),height:.53+k.rng()*1.11,width:.082,
    start:.71+.117*k.rng(),span:.89,lean:polar(tau*f,.42,0)})));
  if(zap)for(let i=0;i<5;i++)discharge(k,g,c,new T.Vector3(0,1.09,0),new T.Vector3(...polar(i*2.4,1.31,.02)),.71+.05*i,.09,.32,.231);
  if(sonic||prism)for(let j=0;j<3;j++)pressure(k,site,prism?arcColors[j*2]:c,1.51-j*.23,.696+j*.123,.74);
  if(acid||toxic){
    ground(k,g,c,1.19,t=>fade(t,.74,.95,1.31,1.96));
    if(toxic)pressure(k,site,c,1.17,.7,1.21);
    else strokes(k,g,'caustic-splash',c,list(21,(i,f)=>({start:.714+.09*f,span:.41,width:.054,tail:.52,
      path:u=>polar(i*2.4,u*(.64+.6*f),.84*(1-u)+Math.sin(3.14*u)*f)})));
  }
  sparks(k,g,c,{count:bolt?46:71,start:.71,y:.81,span:.82,speed:sonic?3.54:1.87,up:toxic?.61:1.33,
    gravity:toxic?-.41:4.51,width:acid||toxic?.043:.019,trail:cold?.115:.046});
  k.lightAt=(l,t)=>{
    if(t<.715)l.position.copy(ball.position);else l.position.copy(dest);
    l.color.setHex(c[0]);l.distance=4.21;l.intensity=1.76*fade(t,.03,.12,.71,.8)+7*fade(t,.68,.73,.79,1.31);
  };
}

export function contactArc(k,p){
  const c=spectrum.spark,g=k.group('charged-contact',p),end=p.clone();end.y+=.91;
  for(let j=0;j<3;j++)discharge(k,k.root,c,k.source,end,.067+j*.128,.094,.172,.23);
  const paths=list(15,(i,f)=>({start:.27+f*.43,span:.168,tail:1.23,width:.087,steps:42,
    path:u=>polar(i*2.4+u*3.61,.46+.124*Math.sin(u*72+i),.91+(i%2?-.85:.86)*u+.093*Math.cos(68*u))}));
  strokes(k,g,'electric-talons',c,paths);
  pressure(k,k.group('arc-burst',[0,.91,0],g),c,.88,.36,.43);
  flare(k,g,c,1.52,[0,.91,0],t=>fade(t,.23,.39,.43,.83)*(.68+.32*Math.sin(t*95)));
  sparks(k,g,c,{count:57,start:.37,y:.99,speed:1.52,up:1.11,gravity:5.6,span:.69,trail:.109});
}
