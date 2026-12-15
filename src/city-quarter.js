import { FrontSide, MathUtils, Mesh, MeshBasicMaterial } from "three";
import { rememberWard } from "./city-tide.js";
import { placeStreets } from "./city-streets.js";

const independent = new Set(["Skyport", "Rootless", "Augusti", "Apparition", "Seventh", "Echo", "Armillary"]);
const noPick = () => {};

// A thin moving crest follows each ribbon from the hollow under the
// fountain island up to its rim. The roots and buds remain solid geometry.
function risingSpring(Inlay, time) {
  const water = new Inlay();
  for (let i = 0; i < 5; ++i) {
    const angle = (i - 2) * .198;
    const ribbon = (f, s) => {
      const a = angle + .21 * Math.sin(5*f + i*.13) + .024*s;
      const r = 1.41 + 1.85*f + .94*Math.sin(f*3.4);
      return [5.29 + r*Math.sin(a), -10.44 + 8.15*f, 11.83 + r*Math.cos(a)];
    };
    water.strip(48, ribbon, [.17, 1.67, 2.8], .8, 3.75, .81, i*.134);
    for (let j = 0; j < 8; ++j) {
      const phase = (j + i*.18) / 8;
      water.spark(ribbon(phase, .79), .13, [.61, 2.1, 2.46], phase*3.75 + i*.134, .81);
    }
  }
  const mesh = water.mesh(time);
  mesh.name = "Rising spring";
  mesh.scale.setScalar(1.524);
  mesh.raycast = noPick;
  return mesh;
}

// Static windows remain in shared instance buffers. These few moving
// objects need independent transforms or current-vision-only materials.
export function bindQuarter(frame, library, vision, time, Inlay) {
  const moving = [], streets = [];
  for (const part of library.children) {
    const name = part.name.slice(4);
    if (!independent.has(name)) {
      streets.push(part);
      continue;
    }
    const ghost = name === "Apparition" || name === "Echo";
    for (const at of part.userData.sites) {
      const [x,y,z,yaw,w,h,d] = at;
      const material = ghost ? new MeshBasicMaterial({ name:"Twilight", vertexColors:true,
        transparent:true, depthWrite:false, side:FrontSide, toneMapped:false }) : part.material;
      const mesh = new Mesh(part.geometry, material);
      mesh.name = "Street_" + name;
      mesh.position.set(x,y,z);
      mesh.rotation.y = yaw;
      mesh.scale.set(w,h,d).multiplyScalar(1/1.524);
      mesh.raycast = noPick;
      mesh.userData.sceneShadowReceiver = false;
      mesh.userData.sceneShadowBackdropReceiver = !ghost;
      if (name === "Echo") rememberWard(mesh,time);
      if (ghost) vision.bind(mesh,{currentOnly:true});
      let spring;
      if (name === "Rootless") {
        spring = risingSpring(Inlay,time);
        vision.bind(spring,{currentOnly:true});
        mesh.add(spring);
      }
      mesh.visible = false;
      frame.add(mesh);
      moving.push({mesh,name,at,ghost,spring});
    }
  }
  const draw = placeStreets(frame,{children:streets},frame.parent.cityDetail?.streets);
  return (eye,quality,camera,focus,t,dusk,allowed) => {
    draw(eye,quality,camera);
    for (const {mesh,name,at,ghost,spring} of moving) {
      mesh.visible = true;
      if (ghost) {
        const glow = MathUtils.smoothstep(dusk, name === "Echo" ? .53 : .27, .96);
        if(mesh.tide)mesh.tide.value.y=glow;
        mesh.visible = allowed && (glow > .004 || mesh.tide?.value.x > .004);
        mesh.material.opacity = glow*(name === "Echo" ? .43 : .52);
      } else if (name === "Armillary") {
        mesh.rotation.y = at[3]+t*.23;
      } else if (name === "Rootless" || name === "Skyport") {
        const garden = name === "Rootless";
        mesh.position.y = at[1]+(garden ? .25*Math.sin(t*.29) : .14*Math.sin(t*.41));
        if (spring) spring.visible = allowed;
      }
    }
  };
}
