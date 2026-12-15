import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Vector3 } from "three";

// OrbitControls clamps spherical phi at each pole. Integrate the signed
// angle before its normal pan/zoom update, keeping screen right continuous
// across the pole. All input paths (including touch) use these same deltas.
export class TerrainOrbitControls extends OrbitControls {
  zoomDuringOrbit(event) {
    if (!this.boardOrbit || !this.enabled || !this.enableZoom || this.state !== 0
      || !Number.isFinite(event.deltaY) || !event.deltaY) return false;
    event.preventDefault();
    this._handleMouseWheel(this._customWheelEvent(event));
    return true;
  }

  _rotateUp(angle) {
    if (this.boardOrbit) return super._rotateUp(angle);
    this.pitchInput = (this.pitchInput ?? 0) + angle;
  }
  _rotateLeft(angle) { super._rotateLeft(this.object.up.y * angle); }

  resetOrientation() {
    this.pitchInput = 0;
    this.object.up.set(0, 1, 0);
    this._sphericalDelta.set(0, 0, 0);
  }

  update(dt) {
    if (this.boardOrbit) {
      const changed = super.update(dt);
      if ((this._spherical.phi <= this.minPolarAngle && this._sphericalDelta.phi < 0)
        || (this._spherical.phi >= this.maxPolarAngle && this._sphericalDelta.phi > 0)) this._sphericalDelta.phi = 0;
      return changed;
    }
    if (this.pitchInput) {
      const { position, up } = this.object;
      const offset = this.pitchOffset ??= new Vector3();
      offset.subVectors(position, this.target);
      const step = this.pitchInput * (this.enableDamping ? this.dampingFactor : 1);
      this.pitchInput -= step;
      if (Math.abs(this.pitchInput) < 1e-9) this.pitchInput = 0;
      const phi = up.y * Math.atan2(Math.hypot(offset.x, offset.z), offset.y) - step;
      const theta = Math.atan2(offset.x, offset.z) + (up.y < 0 ? Math.PI : 0);
      const sin = Math.sin(phi);
      up.y = sin < 0 ? -1 : 1;
      const radius = offset.length(), horizontal = radius * up.y * Math.max(Math.abs(sin), 1e-6);
      position.set(horizontal * Math.sin(theta), radius * Math.cos(phi), horizontal * Math.cos(theta)).add(this.target);
    }
    return super.update(dt);
  }
}

const surfaces = new WeakMap();
const cell = v => Math.floor(v / 16);
const terrain = /^(PeninsulaGround|LandVerge|Grassland|Library ground transition atlas|City apron grass|terrain|landscape|ground)(?:[._ ]|$)/i;

// The panorama disables raycasts. Index the final, graded triangles after
// placement, excluding architecture, foliage and hidden replacement banks.
function indexGround(root) {
  const bins = new Map(), broad = [], ridges = [];
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  root.traverse(node => {
    if (node.heightGrid && node.visible && node.parent.parent.visible) {
      // Survey tiles are already in board coordinates. Index groups of
      // 12x12 cells, without allocating a JS array for every triangle.
      const {w,h}=node.heightGrid,p=node.geometry.attributes.position.array;
      for(let j=0;j<h-1;j+=12)for(let i=0;i<w-1;i+=12){
        const im=Math.min(i+12,w-1),jm=Math.min(j+12,h-1);
        let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity,top=0;
        for(let v=j;v<=jm;v++)for(let u=i;u<=im;u++){
          const k=3*(v*w+u);
          x0=Math.min(x0,p[k]);x1=Math.max(x1,p[k]);
          z0=Math.min(z0,p[k+2]);z1=Math.max(z1,p[k+2]);
          top=Math.max(top,p[k+1]);
        }
        if(top>0)ridges.push({p,w,i,j,im,jm,x0,x1,z0,z1,top});
      }
      return;
    }
    if (!node.isMesh || node.isInstancedMesh || !node.visible ||
        !(terrain.test(node.material?.name) || terrain.test(node.name) || /^City_Quays_/.test(node.name)
          || /^City_Hill(?:Oracles|Gardens)_(?:58|76|80)$/.test(node.name))) return;
    node.updateWorldMatrix(true, false);
    const { index, attributes: {position} } = node.geometry;
    const read = (p,i) => p.fromBufferAttribute(position,index ? index.getX(i) : i).applyMatrix4(node.matrixWorld);
    for (let i=0, n=index?.count ?? position.count; i+2<n; i+=3) {
      read(a,i); read(b,i+1); read(c,i+2);
      const top = Math.max(a.y,b.y,c.y);
      if (!(top > 0) || !Number.isFinite(top)) continue;
      const x0=cell(Math.min(a.x,b.x,c.x)), x1=cell(Math.max(a.x,b.x,c.x));
      const z0=cell(Math.min(a.z,b.z,c.z)), z1=cell(Math.max(a.z,b.z,c.z));
      const tri = [a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z,top];
      // A single very large imported ground plane must not allocate a
      // bucket for every cell across the whole scene.
      if(![x0,x1,z0,z1].every(Number.isSafeInteger)) continue;
      if((x1-x0+1)*(z1-z0+1)>256) { broad.push(tri); continue; }
      for(let x=x0;x<=x1;x++) for(let z=z0;z<=z1;z++) {
        const key=x*65536+z;
        if(!bins.has(key)) bins.set(key,[]);
        bins.get(key).push(tri);
      }
    }
  });
  const surface={bins,broad,ridges,face:new Float32Array(9)};
  surfaces.set(root,surface);
  return surface;
}

// Maximum height in a disk around the optical centre. On each edge clip
// the segment to the circle, then check the uphill extremum inside the face.
function peak(t,x,z,r,high) {
  for(let i=0;i<9;i+=3) {
    const j=(i+3)%9, ax=t[i]-x, az=t[i+2]-z, dx=t[j]-t[i], dz=t[j+2]-t[i+2];
    const len=dx*dx+dz*dz, dot=ax*dx+az*dz, dist=ax*ax+az*az-r*r;
    if(dist<=0) high=Math.max(high,t[i+1]);
    const disc=dot*dot-len*dist;
    if(len<1e-14 || disc<0) continue;
    const dy=t[j+1]-t[i+1];
    const u=(-dot+Math.sign(dy || 1)*Math.sqrt(disc))/len;
    if(u>=0 && u<=1) high=Math.max(high,t[i+1]+u*dy);
  }
  const bx=t[3]-t[0], bz=t[5]-t[2], cx=t[6]-t[0], cz=t[8]-t[2], det=bx*cz-bz*cx;
  if(Math.abs(det)<1e-10) return high;
  const by=t[4]-t[1], cy=t[7]-t[1];
  const gx=(by*cz-cy*bz)/det, gz=(cy*bx-by*cx)/det;
  const k=r/Math.max(1e-10,Math.sqrt(gx*gx+gz*gz));
  const px=x-t[0]+gx*k, pz=z-t[2]+gz*k;
  const u=(px*cz-pz*cx)/det, v=(pz*bx-px*bz)/det;
  return u>=0 && v>=0 && u+v<=1 ? Math.max(high,t[1]+u*by+v*cy) : high;
}

export function groundUnderCamera(root, {x,z}, radius) {
  if (!root?.traverse) return 0;
  const {bins,broad,ridges,face} = surfaces.get(root) ?? indexGround(root);
  let high=0;
  for(const t of ridges){
    if(t.top<=high || x+radius<t.x0 || x-radius>t.x1 || z+radius<t.z0 || z-radius>t.z1)continue;
    const {w,p}=t;
    for(let j=t.j;j<t.jm;j++)for(let i=t.i;i<t.im;i++){
      const a=3*(j*w+i),b=a+3,c=a+3*w,d=c+3;
      if(x+radius<Math.min(p[a],p[b],p[c],p[d]) || x-radius>Math.max(p[a],p[b],p[c],p[d]) ||
        z+radius<Math.min(p[a+2],p[b+2],p[c+2],p[d+2]) || z-radius>Math.max(p[a+2],p[b+2],p[c+2],p[d+2]))continue;
      for(let k=0;k<3;k++){
        face[k]=p[a+k];face[k+3]=p[b+k];face[k+6]=p[c+k];
      }
      high=peak(face,x,z,radius,high);
      for(let k=0;k<3;k++)face[k]=p[d+k];
      high=peak(face,x,z,radius,high);
    }
  }
  for(const tri of broad) if(tri[9]>high) high=peak(tri,x,z,radius,high);
  for(let i=cell(x-radius);i<=cell(x+radius);i++) for(let j=cell(z-radius);j<=cell(z+radius);j++) {
    const list=bins.get(i*65536+j);
    if(list) for (const tri of list) if(tri[9]>high) high=peak(tri,x,z,radius,high);
  }
  return high;
}
