import * as T from 'three';
import {assembly,relief} from './vfx-forms.js';
import {life} from './vfx-lit.js';

// Small spectral sculptures. Encode surface and joint separately in one
// per-piece attribute so a complete figure uses a single draw call.
export function effigy(x,name,build,{pose='',surface='',parent=x.g,c=x.c,at=x.at,unit=1,position=[0,0,0],yaw=0,opaqueParts=false,hold=1.71,end=2.33}={}){
  const {k}=x;
  const geometry=assembly(put=>{
    const axis=new T.Vector3(0,1,0);
    const solid=(geo,p,s,paint=0,j=0,rot=[0,0,0],pivot=p)=>put(geo,p,s,rot,paint+10*j,pivot);
    const ball=(p,s,...rest)=>solid(new T.SphereGeometry(1,k.economy?8:12,k.economy?5:8),p,s,...rest);
    const cut=(p,s,...rest)=>solid(new T.DodecahedronGeometry(1),p,s,...rest);
    const box=(p,s,...rest)=>solid(new T.BoxGeometry(1,1,1),p,s,...rest);
    const gem=(p,s,...rest)=>solid(new T.OctahedronGeometry(1),p,s,...rest);
    const ring=(p,s,...rest)=>solid(new T.TorusGeometry(1,.079,5,30),p,s,...rest);
    const rod=(a,b,r0,r1,paint=0,j=0,pivot=a,sides=8)=>{
      const span=new T.Vector3().fromArray(b).sub(new T.Vector3().fromArray(a));
      const h=span.length();
      if(h<.00001)return;
      const middle=a.map((v,i)=>(v+b[i])*.5);
      const rot=new T.Quaternion().setFromUnitVectors(axis,span.normalize());
      solid(new T.CylinderGeometry(r1,r0,h,sides),middle,[1,1,1],paint,j,rot,pivot);
    };
    const curve=(pts,r0,r1,paint=0,j=0,pivot=pts[0])=>{
      for(let i=1;i<pts.length;i++){
        const rad=f=>r0+(r1-r0)*f/(pts.length-1);
        rod(pts[i-1],pts[i],rad(i-1),rad(i),paint,j,pivot,7);
      }
    };
    build({solid,ball,cut,box,gem,ring,rod,curve});
  });
  const s=relief(k,parent,name,geometry,c,{
    motion:`float j=floor(i/10.),ink=mod(i,10.);
      float alive=smoothstep(.016,.61,t);
      ${pose}
    `,
    paint:`float ink=mod(floor(i+.5),10.);
      float wave=exp(-sq((local.y-2.24*fract(.41*t))*8.));
      vec3 bronze=mix(tint*.49,hot,.074+.39*shine+.109*hash);
      c=ink==0.?bronze:
        ink==1.?mix(tint*.73,hot,.32+.41*lit+.17*rim):
        ink==2.?hot*1.45:
        ink==3.?tint*(.084+.29*shine):
        ink==4.?mix(vec3(.09,.027,.009),vec3(1.,.61,.172),.22+.43*lit+.18*rim):
        ink==5.?mix(vec3(.059,.077,.129),vec3(.84,.91,1.),.19+.57*shine+.21*gleam):
        ink==6.?mix(tint*.127,hot,.13+.28*rim+.19*gleam):
        mix(tint*.51,hot,.56+.27*lit+.19*rim);
      c+=hot*(.048*wave+.046*rim);
      a=(ink==6.?.46+.29*rim:.93)+.05*wave;
      ${surface}
    `
  });
  // Opaque parts of a projected creature must occlude its farther limbs.
  // Keep translucent cloth and free-standing auras out of the depth buffer.
  if(opaqueParts)s.material.depthWrite=true;
  s.scale.setScalar(unit);s.rotation.y=yaw;s.position.fromArray(position);
  life(k,s,at,at+.34,hold,end);
  return s;
}

export function pinions({gem,rod},pivot,d,scale=1,j=d>0?1:2,bat=false){
  const p=(dx,y,z)=>[pivot[0]+d*dx*scale,pivot[1]+y*scale,pivot[2]+z*scale];
  const bend=p(.423,.44,-.21),end=p(.98,.619,-.414);
  rod(pivot,bend,.069*scale,.047*scale,bat?3:4,j,pivot);
  rod(bend,end,.047*scale,.016*scale,bat?3:4,j,pivot);
  for(let h=0;h<2;h++)for(let i=0;i<12;i++){
    const v=i/11;
    const u=.094+.811*v;
    const length=h?.177:(.36-.087*v+.057*Math.sin(v*3.14));
    const center=p(u+.086,.18+.44*v-.094*Math.sin(v*3.14)-length*.59+.174*h,-u*.39+.066*h);
    gem(center,[.092*scale,length*scale,.053*scale],bat?h?0:3:h?1:7,j,[-.11,.18*d,d*(.392+.76*v)],pivot);
  }
}
