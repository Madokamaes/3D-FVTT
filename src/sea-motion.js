import { MathUtils } from "three";

// CPU counterpart of livingSeaVertex. Evaluate only vertices of water
// triangles near a hull, then interpolate AFTER horizontal displacement.
// Sampling a continuous sine at the keel would miss the coarse offshore mesh.
const { sin, cos, min, max, exp, sqrt } = Math;
const smooth = (a,b,x) => MathUtils.smoothstep(x,a,b);
const ridge = a => (.5+.5*cos(a))**3;
const A_SCALE=.46/Math.hypot(.093,.041), B_SCALE=.192/Math.hypot(.131,.092), C_SCALE=.114/Math.hypot(.227,.048);

function waterVertex(g, i, origin) {
  const { position:p, uv } = g.attributes;
  const x=p.getX(i), z=p.getZ(i), y=p.getY(i);
  const X=x+origin.x, Z=z+origin.z;
  const dx=x-116, dz=min(0,z+435), radius=sqrt(dx*dx+dz*dz+256);
  const u=MathUtils.clamp(uv.getX(i),0,1), v=MathUtils.clamp(uv.getY(i),0,1);
  const gain=smooth(.024,.47,u)*v;
  const surf=smooth(.08,.64,v)*(1-smooth(.15,.39,u))*smooth(0,.075,u);
  const shelf=16*u+1.6*(1-exp(-8*u)), head=sin(.012*X-.017*Z);
  const a=-.093*radius+.041*z, b=-.131*radius-.092*z, c=-.227*radius+.048*z;
  return {
    frame:-1, x,y,z, restX:x,restZ:z,
    move(frame,phase,storm) {
      if(this.frame===frame) return;
      this.frame=frame;
      const A=a-7*phase, B=b-9*phase, C=c-12*phase;
      const scale=gain*(1+.73*storm);
      const ca=A_SCALE*cos(A), cb=B_SCALE*cos(B), cc=C_SCALE*cos(C);
      const shift=(.093*ca+.131*cb+.227*cc)/radius;
      this.x=x-.66*scale*shift*dx;
      this.z=z+.66*scale*(.041*ca-.092*cb+.048*cc-shift*dz);
      this.y=y+scale*(.46*sin(A)+.192*sin(B)+.114*sin(C));
      if (!surf) return;
      const bend=sin(.047*X+.029*Z+phase)+.63*sin(-.093*X+.036*Z-phase);
      const inlet=sin(.31*X-.24*Z+1.7*bend+phase);
      const l=6*phase+bend+.72*inlet+shelf;
      const m=8*phase+1.4+head-.65*bend-.48*inlet+1.27*shelf;
      const n=5*phase+3.8+.7*bend-head+.33*inlet+.76*shelf;
      const amp=surf*(.54+.43*storm);
      this.y+=amp*(.54*ridge(l)+.29*ridge(m)+.17*ridge(n)-.3125);
      const dir=g.attributes.shoreDirection;
      if(!dir) return;
      const sx=dir.getX(i), sz=dir.getY(i);
      const run=.36*amp*(.54*sin(l)+.29*sin(m)+.17*sin(n))/max(.0001,Math.hypot(sx,sz));
      this.x+=sx*run;
      this.z+=sz*run;
    }
  };
}

function height(frame,phase,storm,shiftX=0,shiftZ=0) {
  let high=-Infinity;
  for (const [a,b,c] of this.faces) {
    a.move(frame,phase,storm); b.move(frame,phase,storm); c.move(frame,phase,storm);
    const bx=b.x-a.x, bz=b.z-a.z, cx=c.x-a.x, cz=c.z-a.z;
    const det=bx*cz-bz*cx;
    if(Math.abs(det)<1e-9) continue;
    const dx=this.x+shiftX-a.x, dz=this.z+shiftZ-a.z;
    const u=(dx*cz-dz*cx)/det, v=(dz*bx-dx*bz)/det;
    if(u < -1e-6 || v < -1e-6 || u+v>1.000001) continue;
    const h=a.y+u*(b.y-a.y)+v*(c.y-a.y);
    if(h<=high) continue;
    high=h;
    if(this.trackMotion) {
      this.surge=this.x-(a.restX+u*(b.restX-a.restX)+v*(c.restX-a.restX));
      this.sway=this.z-(a.restZ+u*(b.restZ-a.restZ)+v*(c.restZ-a.restZ));
    }
  }
  return high;
}

// Invert the usual spatial index: retain no sea grid, only the triangles
// that can reach one of the fixed stations during the largest storm.
export async function bindWaterProbes(geometry, origin, probes, signal) {
  const {index,attributes:{position:p}}=geometry;
  const bins=new Map(), vertices=new Map();
  const cell=x=>Math.floor(x/12);
  for (const point of probes) {
    point.faces=[];
    point.surge=point.sway=0;
    point.height=height;
    const key=cell(point.x)*65536+cell(point.z);
    if(!bins.has(key)) bins.set(key,[]);
    bins.get(key).push(point);
  }
  function vertex(i) {
    if(!vertices.has(i)) vertices.set(i,waterVertex(geometry,i,origin));
    return vertices.get(i);
  }
  const reach=1.8; // Horizontal orbital excursion plus vessel surge.
  let start=performance.now();
  for(let i=0,n=index?.count??p.count;i+2<n;i+=3) {
    if(i%6144===0 && performance.now()-start>4) {
      await new Promise(resolve=>setTimeout(resolve,0));
      signal?.throwIfAborted();
      start=performance.now();
    }
    const a=index?index.getX(i):i, b=index?index.getX(i+1):i+1, c=index?index.getX(i+2):i+2;
    if(p.getY(a)<-3.32) continue;
    const x0=min(p.getX(a),p.getX(b),p.getX(c))-reach, x1=max(p.getX(a),p.getX(b),p.getX(c))+reach;
    const z0=min(p.getZ(a),p.getZ(b),p.getZ(c))-reach, z1=max(p.getZ(a),p.getZ(b),p.getZ(c))+reach;
    let face;
    for(let x=cell(x0);x<=cell(x1);x++) for(let z=cell(z0);z<=cell(z1);z++) {
      const bin=bins.get(x*65536+z);
      if(bin) for(const point of bin) {
        if(point.x<x0 || point.x>x1 || point.z<z0 || point.z>z1) continue;
        point.faces.push(face ??= [vertex(a),vertex(b),vertex(c)]);
      }
    }
  }
}
