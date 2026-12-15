import { Vector3 } from "three";
import { Carving, noise, spin, tau } from "./city-craft.js";

// Use the first ungraded row south of the board. The old survey and the
// new farmland have different resolutions. Collapse the extra edge samples
// onto the actual end points, including the two narrow seaward triangles.
export function joinPlain(root,p,cols) {
  const g=root.getObjectByName("PeninsulaGround").geometry;
  const pos=g.attributes.position,dx=root.position.x,dz=root.position.z;
  const edge=p[2],vertices=new Map(),keep=[];
  const apron=new Map(),seam=new Map(),normal=g.attributes.normal;
  const key=(x,z)=>Math.floor(x/10)*512+Math.floor(z/10);
  for(let j=0;j<g.index.count;j+=3){
    const a=g.index.getX(j),b=g.index.getX(j+1),c=g.index.getX(j+2);
    if(Math.max(pos.getZ(a),pos.getZ(b),pos.getZ(c))+dz>edge+.001)continue;
    keep.push(a,b,c);
    if(Math.max(pos.getZ(a),pos.getZ(b),pos.getZ(c))+dz<635)continue;
    const v=[a,b,c].map(i=>[pos.getX(i)+dx,pos.getY(i),pos.getZ(i)+dz]);
    for(const [x,y,z] of v)if(Math.abs(z-edge)<.001)vertices.set(x,y);
    const x=v.map(t=>Math.floor(t[0]/10)),z=v.map(t=>Math.floor(t[2]/10));
    for(let i=Math.min(...x);i<=Math.max(...x);i++)for(let k=Math.min(...z);k<=Math.max(...z);k++){
      if(i<13||i>25)continue;
      const id=i*512+k;
      if(!apron.has(id))apron.set(id,[]);
      apron.get(id).push(v);
    }
  }
  // The old apron has independent UV islands and per-face normals. Average
  // the coincident corners once and copy the shared result to the new bank.
  const tmp=new Vector3();
  for(const i of new Set(keep)){
    const z=pos.getZ(i)+dz;
    if(z<650)continue;
    const x=pos.getX(i)+dx,id=x+4096*z;
    if(!seam.has(id))seam.set(id,{ids:[],sum:new Vector3()});
    const entry=seam.get(id);
    entry.ids.push(i);
    entry.sum.add(tmp.fromBufferAttribute(normal,i));
  }
  function weld(n){
    for(let i=0;i<cols;i++){
      const item=seam.get(p[3*i]+4096*edge);
      if(item)item.sum.add(tmp.fromBufferAttribute(n,i));
    }
    for(const item of seam.values())item.sum.normalize();
    for(let i=0;i<cols;i++){
      const item=seam.get(p[3*i]+4096*edge);
      if(item)n.setXYZ(i,item.sum.x,item.sum.y,item.sum.z);
    }
  }
  const row=[...vertices].sort(([a],[b])=>a-b);
  if(row.length<2 || row.length>cols)throw new Error("南侧边界与半岛地形不匹配");
  // Reserve at least one sample per old vertex, even if the coast clips
  // a narrow column to less than a fraction of the new sample spacing.
  for(let i=0,k=0;i<cols;i++){
    if(k+1<row.length && (cols-i<=row.length-1-k || p[3*i]>(row[k][0]+row[k+1][0])*.5))k++;
    p[3*i]=row[k][0];p[3*i+1]=row[k][1];
  }
  // Barycentric sample using exactly the diagonal used by ridge(). Only
  // the roadside orchard calls this, within the first constant-pitch rows.
  function altitude(x,z) {
    if(z<edge){
      for(const [a,b,c] of apron.get(key(x,z))??[]){
        const bx=b[0]-a[0],bz=b[2]-a[2],cx=c[0]-a[0],cz=c[2]-a[2];
        const det=bx*cz-cx*bz;
        if(Math.abs(det)<1e-8)continue;
        const u=((x-a[0])*cz-(z-a[2])*cx)/det,v=((z-a[2])*bx-(x-a[0])*bz)/det;
        if(u>=0 && v>=0 && u+v<=1)return a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]);
      }
      return;
    }
    const index=(z-edge)/(p[cols*3+2]-edge),j=Math.floor(index),f=index-j;
    if(j<0 || z>=1036)return;
    const stride=3*cols;
    const column=k=>(1-f)*p[k]+f*p[k+stride];
    let i=stride*j,r=i+stride-3;
    if(x<column(i) || x>column(r))return;
    while(r-i>3){
      const m=i+3*Math.floor((r-i)/6);
      if(x>column(m))i=m;else r=m;
    }
    const c=i+stride,cross=(1-f)*p[i+3]+f*p[c];
    const k=x<cross?i:c;
    const grade=(p[k+4]-p[k+1])/Math.max(.000001,p[k+3]-p[k]);
    return (1-f)*p[i+4]+f*p[c+1]+(x-cross)*grade;
  }
  return {altitude,edge,weld,install(){
    for(const {ids,sum} of seam.values())for(const i of ids)normal.setXYZ(i,sum.x,sum.y,sum.z);
    normal.needsUpdate=true;
    g.setIndex(keep);
  }};
}

function road(z) {
  const t=Math.max(0,Math.min(1,(z-633)/46)),a=t*t*(3-2*t);
  return (176+.16*Math.max(0,z-635))*(1-a)+(175.5433+.24*(z-632)+7.2*Math.sin(.037*(z-632)))*a;
}
const stone=0x998565, wood=0x593728;
export function cultivate(group,plain,trees,ground) {
  const c=new Carving(),height=plain.altitude,homesteads=[];
  const route=(z,offset)=>[road(z)+offset,height(road(z)+offset,z),z];
  const shade=(p,size=1.34)=>ground.stamp(p[0],p[2],size,0,.48);
  // A lane of old cypresses. The openings are wide enough to read as plot
  // entrances, and rows of lower olive trees follow the contour behind.
  for(const s of [-1,1])for(let j=0;j<15;j++){
    const z=693+10.37*j+noise(j+18*s)*2.67;
    if((z>725&&z<735)||(z>775&&z<787)||noise(j+s*33)<.26)continue;
    const [x,y]=route(z,s*(5.61+.76*noise(j+22)));
    trees.push(x,y-.133,z,5.82+noise(j+42*s)*3.49,0);
  }
  for(const [s,from,to] of [[1,691,731],[-1,703,750],[1,742,779],[-1,767,810],[1,795,860]]){
    const off=6.97*s;
    // Low drystone walls carry the line of the road over the brow.
    for(let i=from;i<to;i++){
      const l=route(i,off),r=route(i+1,off);
      shade(l,1.83);
      const h=.57+.162*noise(i);
      const point=(p,t,v)=>[p[0]+.262*t,p[1]+v,p[2]];
      // Recessed rubble core remains visible between uneven courses.
      for(const t of [-.98,.98])c.face(0x564936,point(l,t,-.46),point(r,t,-.46),point(r,t,h),point(l,t,h));
      c.face(0x65573e,point(l,-1,-.46),point(l,1,-.46),point(l,1,h),point(l,-1,h));
      c.face(0x65573e,point(r,-1,-.46),point(r,1,-.46),point(r,1,h),point(r,-1,h));
      for(const t of [-1,1]){
        for(let j=0;j<3;j++){
          const lo=j?h*j/3-.011:-.47,hi=h*(j+1)/3-.012;
          const tone=.48+.37*noise(13*i+j);
          const front=t*(1.04+.19*noise(j-i*5));
          c.face([.247*tone,.189*tone,.114*tone],point(l,front,lo),point(r,front,lo),point(r,front,hi),point(l,front,hi));
        }
      }
      c.face(stone,point(l,-1.24,h),point(r,-1.24,h),point(r,1.24,h),point(l,1.24,h));
      for(let k=0;k<3;k++){
        const a=(k+.5)/3;
        c.box(k===1?0x978665:0xab9874,l[0]+a*(r[0]-l[0]),l[1]+a*(r[1]-l[1])+h+.015,
          i+a,.692+.07*noise(i-k),.131+.06*noise(i+k*7),.335,Math.atan2(r[0]-l[0],1));
      }
    }
    for(const z of [from,to]){
      const [x,y]=route(z,off);
      c.box(stone,x,y+.337,z,.81,1.451,.73);
      c.box(0xb0a280,x,y+1.058,z,.87,.123,.83);
      c.box(0xa18160,x,y+1.211,z,.561,.21,.52);
      if(z===from){
        const [X,Y]=route(z-4.971,off);
        c.box(wood,X,Y+.451,z-4.971,.16,1.68,.176);
        for(const h of [.28,.83]){
          const p=[x,y+h,z],q=[X,Y+h,z-4.971];
          c.rod(wood,p,q,.093,5);
          c.rod(wood,[x,y+h,z],[X,Y+1.11-h,z-4.971],.054,5);
        }
      }
    }
    // Gnarled orchard rows are deliberately staggered at the field ends.
    for(let j=from+3;j<to-3;j+=6.4)for(let k=0;k<5;k++){
      if(noise(j+k)<.16)continue;
      const z=j+1.9*noise(k*27+j),a=s*(12.5+6*k+1.03*noise(j*33+k));
      const [x,y]=route(z,a);
      trees.push(x,y-.103,z,3.11+noise(j+44*k)*1.53,1);
    }
  }
  // Windbreaks stop short of both gates. Different heights leave gaps
  // between shrubs for a view of the lower orchard.
  for(const side of [-1,1])for(let i=0;i<38;i++){
    const z=655+i*3.99+1.6*noise(i*49-side);
    if(Math.sin(z*.22+side)>.41 || (z>684 && z<697) || (z>721 && z<742))continue;
    for(let j=0;j<4;j++){
      const v=z+j*.7;
      const [x,y]=route(v,side*(4.69+1.42*noise(j+i*31)));
      if(Number.isFinite(y))trees.push(x,y-.07,v,1.19+1.73*noise(i+j*43),3);
    }
  }
  // Farmhouses face the road. A lean-to follows the sheltered side.
  for(const [z,d,a] of [[731,-53,.63],[752,63,-.82],[801,-74,1.31],[849,84,-1.03]]){
    const [x,y]=route(z,d),angle=Math.sign(a)*(Math.PI-Math.abs(a));
    const at=(u,h,v)=>{
      const [dx,dz]=spin(u,v,angle);
      return [x+dx,y+h,z+dz];
    };
    homesteads.push(x,y,z,angle,6.51,5.46,5.17,[4,3,1,6][homesteads.length/8]);
    shade([x,y,z],7.51);
    c.box(stone,...at(4.281,-.87,.18),2.54,2.16,5.04,angle);
    c.face(0x82472c,at(3.16,3.817,2.82),at(3.16,3.817,-2.63),
      at(5.85,2.71,-2.63),at(5.85,2.71,2.82));
    for(let j=-1;j<=1;j++){
      c.box(wood,...at(5.39,1.55,j*2.31),.19,2.881,.21,angle);
      c.rod(wood,at(5.39,2.29,j*2.31),at(4.48,3.21,j*2.31),.076,4);
    }
    c.box(wood,...at(5.42,2.75,0),.13,.17,5.26,angle);
    for(let j=0;j<3;j++){
      const b=j*tau/3,xx=x+Math.cos(b)*6.74,zz=z+Math.sin(b)*6.74;
      trees.push(xx,height(xx,zz)-.22,zz,5.78+noise(z+j)*3.51,j%2);
    }
  }
  group.add(c.mesh("South road holdings"));
  return homesteads;
}

// Clumps follow both wheel ruts on the real triangle height. Only a short
// stretch is seen near ground level, so keep gravel in one compact mesh.
export function plantRoad(group,plain,board,offset,contact) {
  if(!board?.updateVerge?.attachRoad)return;
  const gravel=new Carving();
  let n=6814;
  const rand=()=>noise(++n);
  function sow(add){
    // Extend the meadow from the shoulders into the olive groves. Scatter
    // separate drifts with a feathered edge instead of two ribbons of flowers.
    for(const side of [-1,1])for(let i=0;i<6900;i++){
      const z=635+rand()*218;
      const width=12+Math.min(53,(z-642)*1.31);
      const lateral=2.43+rand()**1.32*width;
      const x=road(z)+side*lateral;
      if(Math.abs(lateral-7)<.61 || lateral>38 && rand()<(lateral-38)/30)continue;
      if((side<0 && Math.abs(z-731)<6 && Math.abs(lateral-53)<7) ||
        (side>0 && Math.abs(z-752)<6 && Math.abs(lateral-63)<7))continue;
      if(Math.sin(z*1.58+x*.24)+Math.cos(x*1.53-z*.295)<-.41)continue;
      for(let j=0;j<6;j++){
        const u=x+rand()*.86-.43,v=z+rand()*1.12-.56,y=plain.altitude(u,v);
        if(!Number.isFinite(y) || y<-2.23)continue;
        add(u-offset.x,y-.014,v-offset.z,.94+rand()*.63,lateral<4.4);
      }
    }
    for(let i=0;i<407;i++){
      const z=637+rand()*102;
      const x=road(z)+(rand()<.5?1:-1)*(1.44+rand()*1.07);
      if(Math.sin(z*1.1+x*.18)<-.26)continue;
      for(let j=0;j<3;j++){
        const u=x+rand()*.39,v=z+rand()*.58,y=plain.altitude(u,v);
        if(!Number.isFinite(y))continue;
        const r=.018+rand()**2*.089,h=r*(.28+.41*rand());
        const a=rand()*tau,dye=.114+rand()*.153;
        const point=k=>[u+Math.cos(a+k*tau/5)*r,y-.023,v+Math.sin(a+k*tau/5)*r*.65];
        const top=[u+r*.216,y+h,v];
        for(let k=0;k<5;k++)gravel.face([dye,dye*.82,dye*.59],point(k+1),point(k),top);
      }
    }
    // Pick the near banks directly on the same triangles as the renderer.
    // The contact field marks farmyards, quay houses and retaining walls.
    const {data,width}=contact.image;
    for(const chain of group.children)for(const tile of chain.children){
      if(!tile.heightGrid)continue;
      const {attributes:{position,normal,uv},index,drawRange}=tile.geometry;
      for(let j=0;j<drawRange.count;j+=3){
        const a=index.getX(j),x=position.getX(a),z=position.getZ(a);
        if(x< -103 || x>420 || z< -109 || z>790 || position.getY(a)<.27 ||
          normal.getY(a)<.89 || uv.getY(a)>.38)continue;
        if(chain.name==="Thrace" && Math.abs(x-road(z))<51)continue;
        const b=index.getX(j+1),c=index.getX(j+2);
        const bx=position.getX(b)-x,bz=position.getZ(b)-z,cx=position.getX(c)-x,cz=position.getZ(c)-z;
        const area=.5*Math.abs(bx*cz-bz*cx);
        if(rand()>.13*area || Math.sin(.29*x+.57*z)+Math.cos(.38*z-.41*x)<-.26)continue;
        const y=position.getY(a);
        for(let k=0;k<6;k++){
          let u=rand(),v=rand();
          if(u+v>1){u=1-u;v=1-v;}
          const px=x+bx*u+cx*v,pz=z+bz*u+cz*v;
          const py=y+(position.getY(b)-y)*u+(position.getY(c)-y)*v;
          if(py<.18 || data[2*(Math.floor(px+672)+width*Math.floor(pz+384))+1]>12)continue;
          add(px-offset.x,py-.019,pz-offset.z,1.04+rand()*.41);
        }
      }
    }
  }
  const detach=board.updateVerge.attachRoad(sow);
  const mesh=gravel.mesh("Wheel track shingle");
  mesh.material.addEventListener("dispose",detach);
  group.add(mesh);
}
