import {BufferAttribute,BufferGeometry,InstancedMesh,Matrix4} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {inflateScenery} from './city-assets.js';
import streets from './data/city-streets.json' with {type:'json'};
import kit from './data/city-exteriors.json' with {type:'json'};

// Keep the skyline and the street templates usable even if this optional
// packet is unavailable. It uses the same versioned cache as the city.
export function readExteriors(signal){
  return inflateScenery(new URL('../assets/city-exteriors.bin',import.meta.url),kit,signal);
}

export function applyExteriors(library,buffer){
  if(!library || !buffer || buffer.byteLength!==kit.raw)return;
  let offset=0;
  function take(Type,n){
    const v=new Type(buffer,offset,n);
    offset=(offset+v.byteLength+3)&~3;
    return v;
  }
  for(const [name,[n,count,site]] of Object.entries(kit.parts)){
    const roof=site!==null,g=new BufferGeometry();
    function attribute(name,Type,size){
      g.setAttribute(name,new BufferAttribute(take(Type,n*size),size,Type!==Float32Array));
    }
    attribute('position',Float32Array,3);
    attribute('normal',roof?Int16Array:Float32Array,3);
    attribute('uv',roof?Uint16Array:Float32Array,2);
    attribute('color',roof?Uint8Array:Float32Array,roof?4:3);
    if(roof)attribute('_skylight',Uint8Array,4);
    // Retain the compressed-delta source for any subsequent scene binding.
    const indices=take(Uint16Array,count).slice();
    for(let j=1;j<count;j++)indices[j]+=indices[j-1];
    g.setIndex(new BufferAttribute(indices,1));
    if(roof){
      const part=library.getObjectByName(name);
      if(kit.streets===streets.sha256 && part?.userData.sites?.[site])part.fittedRoof={g,site};
    }else (library.basilica??={})[name]=g;
  }
}

// Bronze trim and the bronze door fittings share the same draw. The stone
// relief has a different shadow role from the main shell and stays separate.
export function mountCarvings(mesh,part){
  if(part)mesh.geometry=mergeGeometries([mesh.geometry,part]);
  return mesh;
}

export function silkRoof(mesh,part){
  const f=part.fittedRoof;
  if(!f)return;
  const roof=new InstancedMesh(f.g,mesh.material,1),matrix=new Matrix4();
  mesh.getMatrixAt(f.site,matrix);
  roof.setMatrixAt(0,matrix);
  roof.name=mesh.name;
  roof.userData={...mesh.userData};
  roof.raycast=mesh.raycast;
  mesh.parent.add(roof);
  return {mesh:roof,id:f.site};
}
