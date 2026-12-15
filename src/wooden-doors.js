import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Appearance only. The caller supplies the already-authorized native door state;
// no document lookup, secret-door detection or alternate open/closed state lives here.
export function createWoodenDoor(length, height, open) {
  if (open) {
    const empty = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial());
    empty.userData.sceneShadowCaster = false;
    return empty;
  }
  const gate = length >= 3;
  const wood = new THREE.MeshStandardMaterial({ color: gate ? 0x756047 : 0x8a7050, roughness: .88 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x343531, metalness: .65, roughness: .7 });
  // Small deterministic grain map generated once for this door, disposed with it.
  const width=64, rows=256, pixels=new Uint8Array(width*rows*4);
  for(let y=0;y<rows;y++)for(let x=0;x<width;x++) {
    const grain=Math.sin(x*.87+Math.sin(y*.035)*1.3)*.08+Math.sin(x*2.8+y*.009)*.035;
    const knot=Math.sin(Math.hypot((x-23)*1.3,(y-166)*.22)*1.8)*Math.exp(-((x-23)**2/95+(y-166)**2/950))*.10;
    const value=Math.round(Math.max(0,Math.min(1,.70+grain+knot))*255),i=(y*width+x)*4;
    pixels.set([value,value,value,255],i);
  }
  const map=new THREE.DataTexture(pixels,width,rows);map.colorSpace=THREE.SRGBColorSpace;
  map.wrapS=map.wrapT=THREE.RepeatWrapping;map.magFilter=THREE.LinearFilter;map.minFilter=THREE.LinearMipmapLinearFilter;map.generateMipmaps=true;map.needsUpdate=true;
  wood.map=map;
  const planks=[],fittings=[],count=Math.max(4,Math.ceil(length/.18)),step=length/count,depth=gate?.14:.085;
  const box=(w,h,d,x,y,z,target)=>{const g=new THREE.BoxGeometry(w,h,d);g.translate(x,y,z);target.push(g);};
  for(let i=0;i<count;i++)box(step-.008,height,depth,-length/2+(i+.5)*step,0,0,planks);
  const leaves=gate?2:1,leafWidth=length/leaves;
  for(let leaf=0;leaf<leaves;leaf++) {
    const cx=-length/2+(leaf+.5)*leafWidth;
    for(const yy of [-height*.32,height*.30])for(const side of [-1,1]) {
      box(leafWidth-.035,.07, .018,cx,yy,side*(depth/2+.01),fittings);
      for(const dx of [-leafWidth*.35,leafWidth*.35])box(.025,.025,.026,cx+dx,yy,side*(depth/2+.023),fittings);
    }
    for(const side of [-1,1])box(.035,.16,.055,cx+(leaf===0?1:-1)*leafWidth*.28,-height*.04,side*(depth/2+.045),fittings);
  }
  const mesh=new THREE.Mesh(mergeGeometries(planks),wood),hardware=new THREE.Mesh(mergeGeometries(fittings),iron);
  for(const g of [...planks,...fittings])g.dispose();
  mesh.add(hardware);mesh.userData.sceneShadowCaster=hardware.userData.sceneShadowCaster=true;
  return mesh;
}
