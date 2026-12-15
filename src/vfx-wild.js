import * as T from 'three';
import {polar,tau} from './vfx-traces.js';
import {assembly,relief,tubes} from './vfx-forms.js';
import {circle,embers,life,nFor,pool,seal} from './vfx-lit.js';

function fountain(x){
  const {k,g,r,c}=x;
  const jets=tubes(9,37,6,(u,i)=>{
    const v=i?u:.026;
    return [...polar(tau*i/8+.41*u,.673*r*v,.047+(i?4.67*u*(1.-u):1.737*u)),.039+.046*(1.-u)];
  });
  life(k,relief(k,g,'water-jets',jets,c,{
    motion:'q.xz=spin(t*.49)*q.xz;q.y*=smoothstep(.016,.68,t);alpha=smoothstep(.0,.217,t-uv.x*.496);',
    paint:'float w=.5+.5*cos(32.*shape.x-16.*t);c=mix(tint,hot,.28+.42*w+.31*rim);a=.61+.21*w;'
  }));
  const beads=assembly(put=>{
    for(let i=0;i<nFor(k,68);i++){
      const a=tau*(i%8)/8;
      const p=polar(a,r*(.569+.193*k.rng()),.093);
      put(new T.IcosahedronGeometry(.022+.039*k.rng(),0),p,[1,1.63,1],[0,0,0],i);
    }
  });
  life(k,relief(k,g,'dancing-spray',beads,c,{
    motion:'float h=fract(i*.641+t*1.21);q.xz=spin(t*.49+.41)*q.xz;q.y+=h*(1.-h)*1.61;alpha=sin(h*3.14159);',
    paint:'c=mix(tint,hot,.51+.29*lit);'
  }),.42,.836);
  pool(x,r,.81);circle(x,r*.87,8,.314,.417);
}

function writing(x){
  const {k,g,c}=x;
  const curves=assembly(put=>{
    for(let i=0;i<112;i++){
      const u=i/111;
      const px=1.973*(u-.5)+.121*Math.cos(21.6*u),h=.119*Math.sin(u*21.6)+.042*Math.cos(9.*u);
      const center=[px,1.851+h+.167*u,.037*Math.cos(11.*u)];
      put(new T.IcosahedronGeometry(.033+.034*k.rng(),1),center,[1.07,.981,.896],[0,0,0],i);
    }
  });
  life(k,relief(k,g,'skywriting',curves,c,{
    motion:'q-=pivot;q*=smoothstep(.0,.132,t-.009*i);q+=pivot;q.y+=.023*cos(t*2.6+i*.132);',
    paint:'c=mix(tint,hot,.42+.41*hash+.19*lit);a=.166+.14*rim;'
  }));
  seal(x,'feather',{y:1.569,size:.189});
  embers(x,{count:22,y:1.41,radius:.51,speed:.216,up:1.23,gravity:.74});
}

export function wild(x){
  if(x.form==='fountain')fountain(x);
  else if(x.form==='cloudScript')writing(x);
  else return false;
  return true;
}
