import { Float32BufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector2, Vector3 } from "three";

const counts = { economy: 220, balanced: 550, high: 900 };
const unit = value => Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;

function createRain() {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute([-1,-1,0, 1,-1,0, -1,1,0, 1,1,0], 3));
  geometry.setIndex([0,1,2, 2,1,3]);
  const material = new ShaderMaterial({
    name: "Wind-driven rain", transparent: true, depthWrite: false,
    uniforms: { fallTime: { value: 0 }, advection: { value: new Vector2() }, uHdrOutput: { value: 0 },
      shelter: { value: null }, shelterSpan: { value: new Vector3(72,76.5,16) }, hasShelter: { value: false },
      wind: { value: new Vector2() }, intensity: { value: 0 }, lightDirection: { value: new Vector3(.6,.7,-.3) } },
    vertexShader: `
      uniform float fallTime, intensity;
      uniform highp sampler3D shelter;
      uniform bool hasShelter;
      uniform vec3 shelterSpan;
      uniform vec2 wind, advection;
      uniform vec3 lightDirection;
      varying float alpha, glint;
      varying vec2 streak;
      float seed(float id) {
        id = fract(id*.1031); id *= id+33.33; return fract(2.0*id*id);
      }
      void main() {
        float id = float(gl_InstanceID)+1.0;
        vec3 box = vec3(36.0,24.0,36.0);
        vec3 initial = vec3(seed(id),seed(id+113.0),seed(id+269.0))*box;
        float speed = mix(7.5,11.5,seed(id+57.0));
        vec3 drift = vec3(advection.x, -fallTime*speed, advection.y);
        vec3 offset = mod(initial + drift - cameraPosition + .5*box, box) - .5*box;
        vec3 eye = normalize(-offset + vec3(.0001));
        vec3 axis = normalize(vec3(wind.x,-speed,wind.y));
        vec3 side = cross(axis,eye);
        side *= inversesqrt(max(.0001,dot(side,side)));
        float distanceToEye = length(offset);
        vec3 border = abs(offset)/(.5*box);
        float fade = (1.0-smoothstep(.74,1.0,max(max(border.x,border.y),border.z)))
          * smoothstep(.45,1.8,distanceToEye);
        glint = pow(max(0.0,dot(eye,normalize(lightDirection+vec3(.0001)))),3.0);
        alpha = fade * intensity * mix(.23,.46,seed(id+89.0));
        streak = position.xy;
        vec3 point = cameraPosition + offset + side * position.x * (.007+.00056*distanceToEye)
          + axis * position.y * mix(.11,.24,seed(id+21.0));
        vec3 uvw = point.xzy / shelterSpan;
        if (hasShelter && all(greaterThanEqual(uvw,vec3(0))) && all(lessThan(uvw,vec3(1))))
          alpha *= smoothstep(.23,.84,textureLod(shelter,uvw,0.).g);
        gl_Position = projectionMatrix * viewMatrix * vec4(point,1.0);
      }`,
    fragmentShader: `
      uniform float uHdrOutput;
      varying float alpha, glint;
      varying vec2 streak;
      void main() {
        float profile = (1.0-smoothstep(.12,1.0,abs(streak.x))) * (1.0-streak.y*streak.y);
        gl_FragColor = vec4(mix(vec3(.39,.47,.54),vec3(.73,.80,.86),glint), alpha*profile);
        if (uHdrOutput < .5) {
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      }`
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = "FVTT local rain";
  mesh.visible = mesh.frustumCulled = false;
  mesh.raycast = () => {};
  return mesh;
}

export class WeatherEffectsController {
  constructor({ scene, quality = "balanced", random = Math.random } = {}) {
    this.rain = createRain();
    this.random = random;
    this.setQuality(quality);
    // The normal/depth override pass does not understand procedural positions.
    this.rain.onBeforeRender = (_renderer, drawingScene) => {
      this.rain.geometry.instanceCount = drawingScene.overrideMaterial ? 0 : counts[this.quality];
    };
    this.lightning = { flash: 0, direction: new Vector3(), skyBoost: 0, lightBoost: 0 };
    this.resetLightning();
    scene?.add(this.rain);
  }

  setQuality(quality) {
    if (this.disposed) return;
    this.quality = Object.hasOwn(counts, quality) ? quality : "balanced";
    this.rain.geometry.instanceCount = counts[this.quality];
  }

  setShelter(texture) {
    const u = this.rain.material.uniforms;
    u.shelter.value = texture;
    u.shelterSpan.value.fromArray(texture?.userData?.span ?? [72,76.5,16]);
    u.hasShelter.value = !!texture;
  }

  resetLightning() {
    this.cooldown = null;
    this.pulseAge = Infinity;
    this.lightning.flash = this.lightning.skyBoost = this.lightning.lightBoost = 0;
    this.lightning.direction.set(0,0,0);
  }

  updateLightning(dt, storminess) {
    if (this.cooldown === null) this.cooldown = 5 + 8*unit(this.random());
    this.cooldown -= dt;
    this.pulseAge += dt;
    if (this.cooldown <= 0) {
      this.pulseAge = -this.cooldown;
      this.cooldown = 5 + 8*unit(this.random());
      const azimuth = unit(this.random()) * Math.PI * 2;
      this.lightning.direction.set(Math.cos(azimuth), .26 + .45*unit(this.random()), Math.sin(azimuth)).normalize();
    }
    const age = this.pulseAge;
    const echo = age >= .12 ? .39*Math.exp(-33*(age-.12)) : 0;
    const flash = age < .48 ? Math.min(.48, .46*storminess*(Math.exp(-40*age) + echo)) : 0;
    this.lightning.flash = flash;
    this.lightning.skyBoost = flash * .76;
    this.lightning.lightBoost = flash * .48;
  }

  // deltaSeconds is active simulation time. Wind is horizontal world units
  // per second (XZ). Camera position comes from Three's per-draw uniforms.
  update({ deltaSeconds = 0, restricted = true, weather, rainIntensity, storminess,
    wind, sunDirection, hdrOutput = 0 } = {}) {
    if (this.disposed) return;
    const rainy = weather === "rain" || weather === "storm";
    const intensity = unit(rainIntensity ?? (rainy ? 1 : 0));
    const storm = unit(storminess ?? (weather === "storm" ? 1 : 0));
    const dt = Number.isFinite(deltaSeconds) ? Math.max(0,deltaSeconds) : 0;
    const visible = restricted === false && (!weather || rainy) && intensity > 0;
    this.rain.visible = visible;
    const u = this.rain.material.uniforms;
    u.uHdrOutput.value = Number(hdrOutput === true || hdrOutput === 1);
    u.intensity.value = visible ? intensity : 0;
    if (visible) {
      const gust = storm * (.74 + .26*Math.sin(u.fallTime.value*1.7));
      u.wind.value.set(wind?.x ?? wind?.[0] ?? 1.25+2.1*gust, wind?.z ?? wind?.y ?? wind?.[1] ?? .63+gust);
      u.advection.value.addScaledVector(u.wind.value, dt);
      u.advection.value.set(u.advection.value.x % 36, u.advection.value.y % 36);
      u.fallTime.value += dt;
      if (sunDirection?.isVector3) u.lightDirection.value.copy(sunDirection);
      else if (sunDirection) u.lightDirection.value.fromArray(sunDirection);
    }
    if (restricted === false && storm > .5 && (!weather || weather === "storm")) this.updateLightning(dt,storm);
    else this.resetLightning();
  }

  getLightningState() { return this.lightning; }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.setShelter(null);
    this.resetLightning();
    this.rain.visible = false;
    this.rain.removeFromParent();
    this.rain.onBeforeRender = () => {};
    this.rain.geometry.dispose();
    this.rain.material.dispose();
    this.rain = null;
  }
}
