import { blendDetail } from "./distance-coverage.js";
import { DynamicDrawUsage, Frustum, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, Sphere, Vector3 } from "three";
import { Carving, noise, tau } from "./city-craft.js";

// Stems, curled blades, outer rays and the seed disc are separate surfaces.
// There are no alpha cards to turn edge-on or shimmer against the paving.
function leaves(c,n,grass) {
  for(let i=0;i<n;i++){
    const a=2.4*i,f=noise(i+62),w=grass?.006+.006*f:.008+.015*f;
    const len=(grass?.062:.044)+noise(i+13)*.092;
    const lift=(grass?.142:.044)+(grass?.143:.092)*noise(i+46);
    c.grid(grass?1:2,grass?3:4,(u,v)=>{
      const lit=(.52+.58*v)*(.72+.41*f)*(u===.5?1.26:1);
      return [(grass?.089:.044)*lit,.142*lit,(grass?.032:.024)*lit];
    },(u,v)=>{
      const b=a+.41*v*(f-.42),r=.013+len*v*(.36+.64*v);
      const k=(2*u-1)*w*(grass ? .83*(1-v*v):Math.sin(v*2.94));
      const y=lift*v*(1-.59*f*v*v)+(u===.5?.004:0);
      return [Math.cos(b)*r-Math.sin(b)*k,y,Math.sin(b)*r+Math.cos(b)*k];
    });
  }
}
function fescue(){
  const c=new Carving();
  leaves(c,11,true);
  for(let i=1;i<3;i++){
    const a=2.4*i,dx=Math.cos(a),dz=Math.sin(a),h=.19+.056*i;
    const stalk=t=>[dx*.085*t*t,t*h,dz*.085*t*t];
    const stem=0x716138;
    c.rod(stem,stalk(0),stalk(.65),.0029,3,.0021);
    c.rod(stem,stalk(.65),stalk(1),.0021,3,.001);
    for(let j=0;j<6;j++){
      const [x,y,z]=stalk(.762+.039*j),r=j%2?.011:-.011;
      c.face(j%2?0x9a7838:0x936b37,[x,y,z],[x+dx*.016-dz*r,y+.016,z+dz*.016+dx*r],
        [x+dx*.024-dz*r,y+.046,z+dz*.024+dx*r]);
    }
  }
  return c.geometry();
}
function bloom(red) {
  const c=new Carving();
  leaves(c,8,false);
  for(let j=0;j<(red?1:2);j++){
    const x=j?-.061:.053,z=j?.014:-.046,h=red?.284:j?.174:.231;
    const base=[x*.76,h*.58,z*.29];
    c.rod(0x596526,[0,0,0],base,.0038,4,.0027);
    c.rod(0x7b8339,base,[x,h,z],.0027,4,.0019);
    const n=red?6:11;
    for(let i=0;i<n;i++){
      const a=i*tau/n+j*.87;
      const p=Math.cos(a),q=Math.sin(a);
      c.grid(red?4:2,3,(u,v)=>red?
        (v<.15?0x451e27:v<.56?0xba281a:i%2?0xe4512b:0xe2472e):
        (v<.15?0xcaa353:i%3?0xfff4cf:0xe2dcca),(u,v)=>{
        const t=2*u-1;
        const r=(red?.008:.006)+v*(red?.037:.026)*(1-.136*t*t);
        const w=t*(red?.025:.0074)*Math.sin(.24+v*1.98);
        const dx=r*p-w*q,dz=r*q+w*p;
        const lift=red?.015*v+.008*(i%2)*v+.008*t*t*v+.002*Math.cos((u+i)*8)*v:
          .005*v-.008*v*v+.003*Math.sin(i*7.1)*v;
        return [x+dx,h+lift-.21*dx+(j?.24:-.17)*dz,z+dz];
      });
    }
    c.lathe(red?0x321d20:0xe39423,x,h,z,[[-.007,.001],[.002,.011],[.007,.008],[.009,0]],9);
    if(red)c.torus(0xd5a136,x,h+.005,z,.011,.0018,15,3);
  }
  return c.geometry();
}

// All distances are board cells, including the metre-based orchard.
export const meadowStart=88,meadowEnd=148;
const span=12;
const bin=(x,z)=>Math.floor(x/span)*2048+Math.floor(z/span);
function scatter(extension,country,cells=new Map()) {
  let seed=22503;
  const random=()=>noise(++seed);
  function add(x,y,z,scale,border=false){
    const k=bin(x,z);
    if(!cells.has(k))cells.set(k,{plants:[],bounds:new Sphere(new Vector3(x,y,z),.8)});
    const cell=cells.get(k);
    cell.bounds.radius=Math.max(cell.bounds.radius,.8+Math.hypot(x-cell.bounds.center.x,y-cell.bounds.center.y,z-cell.bounds.center.z));
    const band=.45*Math.sin(x*1.56+z*.38)+.44*Math.cos(z*2.26-x*.42);
    const flowers=random()<(border ? .30 : y>.03 ? .25 : .10)+.12*band;
    const kind=flowers ? (band>.49 || random()<.18 ? 2:1):0;
    const a=random()*tau;
    cell.plants.push({x,y,z,scale:scale*(.72+.55*random()),kind,c:Math.cos(a),s:Math.sin(a)});
  }
  if(country) {
    country(add);
    return cells;
  }
  // The original planting already excludes paved paths and knows the exact
  // altitudes of the raised beds. Keep the base fixed when the actor passes.
  for(const [i,j,data] of extension){
    const bytes=atob(data);
    for(let k=0;k<bytes.length;k+=5){
      const h=((bytes.charCodeAt(k+2)|(bytes.charCodeAt(k+3)<<8))<<16>>16)/1024;
      const garden=j<0 || h>.03;
      if(random()>(garden?.59:.23))continue;
      add(i*8+(bytes.charCodeAt(k)+.5)/32,h,j*8+(bytes.charCodeAt(k+1)+.5)/32,garden?1.14:.93,garden);
    }
  }
  // The two tower footings and the outer road lie just outside the planting
  // in the survey. Clear the flared corners, the drift of doves and cart ruts.
  for(const side of [-1,1]){
    for(let i=0;i<398;i++){
      const z=618.79+random()*16;
      const lane=172+Math.min(4,.19*(z-614));
      const x=lane+side*(2.42+random()*8.1);
      const fringe=(z<620.73 || Math.abs(x-lane)<3.3);
      if(!fringe && (Math.abs(x-lane)>6.1 || random()<.52))continue;
      if(random()>.61+.32*Math.sin(z*1.82+x*.39)+.21*Math.sin(x-z*.73))continue;
      for(let j=0;j<7;j++){
        const u=x+random()*.49-.245,v=z+random()*.43-.215;
        if(v<618.73 || Math.abs(u-172)<2.18 && v<621)continue;
        add(u-136,-.016,v-556,.81,fringe);
      }
    }
  }
  return cells;
}

function batch(group,source,material,limit,kind){
  const g=new InstancedBufferGeometry();
  for(const k of ["position","normal","color"])g.setAttribute(k,source.attributes[k]);
  g.setIndex(source.index);
  const attr=n=>new InstancedBufferAttribute(new Float32Array(limit*n),n).setUsage(DynamicDrawUsage);
  const root=attr(4),angle=attr(2),coverage=attr(1);
  g.setAttribute("grassRoot",root);g.setAttribute("grassFacing",angle);
  g.setAttribute("detailCoverage",coverage);
  const mesh=new Mesh(g,material);
  mesh.name=["Wild fescue","Oxeye daisies","Field poppies"][kind];
  mesh.userData.fieldGrass=true;
  mesh.frustumCulled=false;
  mesh.receiveShadow=true;
  mesh.raycast=()=>{};
  mesh.visible=false;
  group.add(mesh);
  // A small follow step usually changes only the blend, not the planting.
  // Keep stable slots in GPU memory, including the distant sprigs.
  const slots=[];
  let count=0,first=limit,end=0,fade=false;
  return {
    put(p,weight){
      if(count>=limit)return;
      if(slots[count]!==p){
        slots[count]=p;
        root.setXYZW(count,p.x,p.y,p.z,p.scale);
        angle.setXY(count,p.c,p.s);
        first=Math.min(first,count);
        end=count+1;
      }
      if(coverage.array[count]!==Math.fround(weight)){
        coverage.setX(count,weight);
        fade=true;
      }
      count++;
    },
    finish(){
      g.instanceCount=count;
      mesh.visible=count>0;
      slots.length=count;
      if(first<end)for(const a of [angle,root]){
        a.addUpdateRange(first*a.itemSize,(end-first)*a.itemSize);
        a.needsUpdate=true;
      }
      if(fade){
        coverage.addUpdateRange(0,count);
        coverage.needsUpdate=true;
      }
      first=limit;end=0;fade=false;
      count=0;
    }
  };
}

// Keep a matching stem, head and splayed leaves below petal resolution.
// Shared roots keep the two shapes together in the wind and underfoot.
function sprig(kind){
  const c=new Carving();
  for(let i=0;i<5;i++){
    const a=i*2.4,x=Math.cos(a),z=Math.sin(a);
    c.face(i%2?0x63782c:0x516b25,[.026*z,0,-.026*x],[-.026*z,0,.026*x],
      [.13*x,.13+.114*noise(i),.13*z]);
  }
  if(kind){
    const y=kind===2?.284:.231,x=.053,z=-.046;
    c.face(0x657629,[-.012,0,0],[.012,0,0],[x,y,z]);
    const petal=kind===2?0xe83b20:0xe6d9b1;
    const radius=kind===2?.046:.036;
    for(let j=0;j<5;j++){
      const at=a=>[x+radius*Math.cos(a),y+.018+.014*Math.sin(a),z+radius*Math.sin(a)];
      c.face(petal,[x,y-.006,z],at(tau*j/5),at(tau*(j+1)/5));
    }
  }
  return c.geometry();
}

export function plantVerges(group,extension,base,env) {
  const cells=scatter(extension);
  const mat=base.clone(),blades=base.onBeforeCompile,key=base.customProgramCacheKey();
  mat.name="Flowering verge";
  mat.onBeforeCompile=function(shader,renderer){
    blades.call(this,shader,renderer);
    blendDetail(shader);
  };
  mat.customProgramCacheKey=()=>key+"/verge";
  mat.defines={...base.defines,CITY_BLOSSOM:1};
  const limits=[1040,244,184];
  const batches=[fescue(),bloom(false),bloom(true)].map((g,k)=>batch(group,g,mat,limits[k],k));
  const light=limits.map((_,k)=>batch(group,sprig(k),mat,k?14000:65000,k));
  const eye=new Vector3(),last=new Vector3(0,-999,0);
  const clip=new Matrix4(),frustum=new Frustum(),lastDirection=new Vector3(),look=new Vector3();
  let projectionX,projectionY;
  let quality;
  const near=[];
  let roadside;
  const update=(camera,lens)=>{
    if(!camera)return;
    const projection=lens?.projectionMatrix.elements;
    if(lens)lens.getWorldDirection(look);
    if(quality===env.quality && last.distanceToSquared(camera)<.075 &&
      projection?.[0]===projectionX && projection?.[5]===projectionY &&
      (!lens || lastDirection.dot(look)>.99997))return;
    quality=env.quality;
    lastDirection.copy(look);
    projectionX=projection?.[0];
    projectionY=projection?.[5];
    last.copy(camera);
    group.worldToLocal(eye.copy(camera));
    if(lens)frustum.setFromProjectionMatrix(clip.multiplyMatrices(lens.projectionMatrix,lens.matrixWorldInverse).multiply(group.matrixWorld));
    const radius=quality==="economy"?9:quality==="balanced"?14:18;
    const reach=Math.ceil(meadowEnd/span);
    near.length=0;
    for(let i=-reach;i<=reach;i++)for(let j=-reach;j<=reach;j++){
      const id=bin(eye.x+span*i,eye.z+span*j);
      gather(cells.get(id));
      if(roadside)gather(roadside.get(id));
    }
    function gather(bucket){
      if(!bucket || eye.distanceToSquared(bucket.bounds.center)>(meadowEnd+bucket.bounds.radius)**2
        || lens && !frustum.intersectsSphere(bucket.bounds))return;
      for(const p of bucket.plants){
        const d2=(eye.x-p.x)**2+(eye.y-p.y)**2+(eye.z-p.z)**2;
        if(d2>meadowEnd*meadowEnd)continue;
        if(d2<radius*radius){
          p.distance=d2;near.push(p);
        }else light[p.kind].put(p,-1);
      }
    }
    if(near.length>limits[2]*.66)near.sort((a,b)=>a.distance-b.distance);
    const ranks=[0,0,0];
    for(const p of near){
      const k=p.kind;
      const t=Math.max(Math.sqrt(p.distance)/radius,ranks[k]++/limits[k]);
      const f=Math.max(0,Math.min(1,(1-t)*3));
      const weight=f*f*(3-2*f);
      if(weight>0)batches[k].put(p,weight);
      if(weight<1)light[k].put(p,weight-1);
    }
    for(const b of batches)b.finish();
    for(const b of light)b.finish();
  };
  update.addCourts=seeds=>{
    scatter(null,add=>{
      for(let j=0;j<seeds.length;j+=4){
        const x=seeds[j]+.5-136,z=seeds[j+1]+.5-556,y=seeds[j+2]/1024;
        const dx=((seeds[j+3]&255)-128)/256,dz=((seeds[j+3]>>>8&255)-128)/256;
        for(let i=0;i<7;i++){
          const u=.84*(noise(37*j+i)-.5),v=.84*(noise(61*j-i)-.5);
          add(x+u,y+dx*u+dz*v-.014,z+v,.91+.33*noise(j+i),true);
        }
      }
    },cells);
    last.y=-999;
  };
  // The ridge is streamed independently. The same draws serve its
  // verge. No board reference needs to retain an unloaded terrain mesh.
  update.attachRoad=populate=>{
    const next=roadside=scatter(null,populate);
    last.y=-999;
    return ()=>{if(roadside===next){roadside=null;last.y=-999;}};
  };
  return update;
}
