import * as T from "three";
import {nativeFiniteSpell, bindNativeFiniteVisual} from "./vfx-native-finite.js";
import { createFireballBlast } from "./fireball.js";
import { createSpellVisual, createPersistentSpellVisual, SPELL_PROFILES } from "./spell-fx.js";
import { warmFabMasks } from "./vfx-fab-flipbook.js";
import { strikeMount, arrowFlight } from "./vfx-attachments.js";
import {weaponSpell} from './spell-library.js';
import { fireFlight } from "./vfx-highlights.js";
import { makeVfxKit, retainVfxResources } from "./vfx-kernel.js";
import { persistentVisualKey, sustainSpellVisual } from "./vfx-persistent.js";
import { previewHeadVisible } from "./movement-preview.js";

const palette = {
  fireball: [0xff852f, 0xffdd8a], "fire-bolt": [0xff6a20, 0xffd77e],
  "magic-missile": [0x9868ff, 0xd4c4ff], "ray-of-frost": [0x54c8ee, 0xc4f5ff],
  "guiding-bolt": [0xffcf76, 0xfff4d9], "sacred-flame": [0xeaca8c, 0xfffae0],
  heal: [0x8eb9e0, 0xeee1ab], melee: [0xc6cfdf, 0xffe7b2], ranged: [0xbcb4a0, 0xe4d4b0]
};
const validPoint = p => Array.isArray(p) && p.length === 3 && p.every(n => Number.isFinite(n) && Math.abs(n) < 1e6);
const eviction = list => list.find(e => !e.lifecycleKey) ?? list.find(e => e.visual?.phase === "ending") ?? list[0];
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

function dispose(root, sharedGeometry) {
  const resources = new Set();
  root.traverse(o => {
    if (o.isInstancedMesh) o.dispose();
    if (o.geometry && o.geometry !== sharedGeometry) resources.add(o.geometry);
    for (const material of [].concat(o.material ?? [])) {
      resources.add(material);
      for (const texture of Object.values(material)) if (texture?.isTexture) resources.add(texture);
    }
  });
  // Shader-uniform textures have explicit owners (e.g. the pooled fireball).
  for (const resource of resources) resource.dispose();
  root.removeFromParent();
}
function material(color, opacity = 1) {
  return new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, toneMapped: false });
}
function ring(parent, color, radius, width = .018) {
  const mesh = new T.Mesh(new T.RingGeometry(Math.max(.001, radius - width), radius + width, 64), material(color));
  mesh.rotation.x = -Math.PI / 2; mesh.position.y = .05; parent.add(mesh); return mesh;
}
function orb(parent, geometry, color, radius) {
  const mesh = new T.Mesh(geometry, material(color));
  mesh.scale.setScalar(radius);
  parent.add(mesh);
  return mesh;
}
function sparks(parent, color, count, seed) {
  const positions = new Float32Array(count * 3), velocities = [];
  let state = seed >>> 0;
  const random = () => ((state = (1664525 * state + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < count; i++) {
    const a = random() * Math.PI * 2, h = random() * 2 - 1, s = .2 + random() * .8;
    velocities.push(new T.Vector3(Math.cos(a) * Math.sqrt(1 - h * h) * s, h * s, Math.sin(a) * Math.sqrt(1 - h * h) * s));
  }
  const geometry = new T.BufferGeometry(); geometry.setAttribute("position", new T.BufferAttribute(positions, 3));
  const shader = new T.ShaderMaterial({
    uniforms: { tint: { value: new T.Color(color) }, opacity: { value: 1 }, size: { value: 7 } },
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false,
    vertexShader: "uniform float size; void main(){vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; gl_PointSize=clamp(size*12./max(1.,-p.z),1.,30.);}",
    fragmentShader: "uniform vec3 tint; uniform float opacity; void main(){float r=length(gl_PointCoord-.5)*2.; if(r>1.)discard; float a=pow(1.-r,2.)*opacity; gl_FragColor=vec4(tint,a);}"
  });
  const mesh = new T.Points(geometry, shader); mesh.frustumCulled = false; parent.add(mesh);
  return { mesh, update(t, radius, healing = false) {
    for (let i = 0; i < count; i++) {
      const v = velocities[i];
      positions[i * 3] = v.x * radius * t;
      positions[i * 3 + 1] = healing ? (t * 1.5 + v.y + 1) % 1.8 : v.y * radius * t + .3 * t;
      positions[i * 3 + 2] = v.z * radius * t;
    }
    geometry.attributes.position.needsUpdate = true;
    shader.uniforms.opacity.value = clamp(1 - t);
  } };
}

// Drawing resources stay bounded. Only explicitly native-controlled bodies may
// persist; this layer never creates or deletes native gameplay state.
export class CombatEffects {
  constructor(scene, { quality = "balanced", maxEffects = 12, onCue = () => {}, onFinished = () => {}, onWithdraw = () => {} } = {}) {
    this.scene = scene; this.quality = quality; this.maxEffects = Math.max(1, Math.min(24, maxEffects));
    this.effects = []; this.disposed = false; this.onCue = onCue; this.onFinished = onFinished; this.onWithdraw = onWithdraw;
    this.vfxResources = retainVfxResources();
    this.headBounds = new T.Box3();
    this.projectileGeometry = new T.SphereGeometry(1, 12, 8);
    // Keep two lights in the scene even at intensity 0: changing the light
    // count otherwise changes every lit material's shader program key.
    this.fireballPool=Array.from({length:2},()=>{
      const blast=createFireballBlast(1,quality==="economy");
      const light=new T.PointLight(0xff7629,0,12,2);scene.add(light);
      return {blast,light,inUse:false};
    });
  }
  async warm(renderer,camera) {
    if(this.disposed||typeof renderer?.compileAsync!=="function")return;
    this.releaseMasks ??= warmFabMasks(renderer, () => !this.disposed);
    const preparation=new T.Scene();for(const slot of this.fireballPool)preparation.add(slot.blast.root.clone(true));
    preparation.traverse(o=>{const texture=o.material?.uniforms?.flow?.value;if(texture)renderer.initTexture?.(texture);});
    try {await renderer.compileAsync(preparation,camera,this.scene);}
    finally {preparation.clear();}
  }
  play(event, focus = null, item = null) {
    if (this.disposed || (!Object.hasOwn(palette, event?.effect ?? "") && !Object.hasOwn(SPELL_PROFILES, event?.effect ?? "")) || !validPoint(event.source)) return false;
    if (!Array.isArray(event.targets) || event.targets.some(p => !validPoint(p))) return false;
    if (event.radius !== undefined && (!Number.isFinite(event.radius) || event.radius <= 0)) return false;
    const lifecycleKey = persistentVisualKey(event);
    if (event.lifecycle?.mode === "persistent" && !lifecycleKey) return false;
    if (lifecycleKey) {
      const existing = this.effects.find(effect => effect.lifecycleKey === lifecycleKey);
      if (existing) return existing.event.id === event.id;
    }
    const mount=(!lifecycleKey||weaponSpell(event.spellId))&&strikeMount(item,event);
    const shot=mount?.ammo&&event.effect==="ranged"&&mount.release!=null;
    if (shot || Object.hasOwn(SPELL_PROFILES, event.effect)) {
      // Quiet worn effects have a separate cost from full area volumes. Both
      // still share maxEffects, so one volley can't evict six active wards.
      const volumes = this.effects.filter(e => e.visual && !e.group.userData.settleAt);
      const create = lifecycleKey ? createPersistentSpellVisual : createSpellVisual;
      const economy=this.quality === "economy" || volumes.length >= 3;
      let flight;
      if(item&&event.spatial&&!event.geometryMasked&&event.effect==="sneak-attack"&&event.targetKeys?.length===1){
        const live=volumes.filter(v=>v.visual.flight?.active&&v.visual.flight.owner===item
          &&v.event.sceneKey===event.sceneKey&&v.event.sourceKey===event.sourceKey
          &&v.event.targetKeys[0]===event.targetKeys[0]&&v.age<v.visual.flight.impact);
        if(live.length===1)flight={ref:live[0].visual.flight,remaining:live[0].visual.flight.impact-live[0].age};
      }
      let impactDelay;
      if(event.templateId && event.spellId==='lightning-arrows' && event.attack){
        const launch=this.effects.find(v=>v.event.id===event.castId && v.event.sourceKey===event.sourceKey
          && v.event.sceneKey===event.sceneKey && v.event.spellId===event.spellId && v.group.userData.arrowImpact!=null);
        if(launch)impactDelay=Math.max(.08,launch.group.userData.arrowImpact-launch.age);
      }
      const visual = shot ? arrowFlight(event,mount,economy)
        : create(event, { focus: lifecycleKey || event.area ? null : focus, economy, mount, flight, impactDelay });
      if (!visual) return false;
      if(flight&&visual.cues.some(c=>c.name==="score-shadow-arrow"))flight.ref.charged=true;
      // Rejected geometry must leave already playing effects intact.
      if (!visual.root.userData.settleAt && volumes.length >= 6) this.remove(eviction(volumes));
      while (this.effects.length >= this.maxEffects) this.remove(eviction(this.effects));
      const effect = { event, group: visual.root, age: 0, duration: visual.duration, visual, lifecycleKey, dispose: () => effect.visual.dispose() };
      const cues = effect.cues = visual.cues.map(c => ({ ...c, played: false }));
      effect.group.name = `vfx-${event.effect}`;
      effect.update = age => {
        effect.visual.update(age);
        for (const cue of cues) if (effect.visual.phase !== "ending" && !cue.played && age >= cue.at) {
          cue.played = true;
          if(!visual.flight?.charged)this.onCue(cue.name, cue.position, effect.event);
        }
      };
      this.scene.add(effect.group); effect.update(0); this.effects.push(effect); return true;
    }
    // Legacy fireball and weapon performances always remain one-shot.
    if (lifecycleKey) return false;
    if(event.effect==="fireball" && event.templateId && (!event.targets.length || event.spatial===false || event.geometryMasked))return false;
    const areas=this.effects.filter(e=>e.event.effect==="fireball"&&e.event.templateId);
    if(event.effect==="fireball"&&event.templateId&&areas.length>=2)this.remove(areas[0]);
    while (this.effects.length >= this.maxEffects) this.remove(eviction(this.effects));
    if(event.effect==="fireball")return this.playFireball(event,focus);
    const group = new T.Group(); group.name = `vfx-${event.effect}`; this.scene.add(group);
    const [color, hot] = palette[event.effect];
    const origin = focus ?? new T.Vector3(...event.source).add(new T.Vector3(0, .8, 0));
    const targets = event.targets.slice(0, 8).map(p => new T.Vector3(...p).add(new T.Vector3(0, .7, 0)));
    const cast = new T.Group(); cast.position.fromArray(event.source); group.add(cast);
    const sigil = ring(cast, color, .34), sigil2 = ring(cast, hot, .43, .006);
    const dust = sparks(cast, hot, this.quality === "economy" ? 12 : 32, hash(event.id));
    dust.mesh.position.y = .65;
    const effect = { event, group, age: 0, duration: targets.length ? 2.2 : 1.1, update: null };
    const updates = [];
    const cues = [];
    const cue = (at, name, position = event.source) => cues.push({ at, name, position, played: false });
    if (event.motion) cue(event.effect === "melee" ? .6 : .12,event.effect==="melee"?"sword":"vfx-wind-cast");
    if (event.effect === "melee") {
      const slash = new T.Mesh(new T.TorusGeometry(.7, .025, 5, 36, Math.PI * .9), material(hot));
      slash.position.copy(origin); slash.rotation.x = Math.PI / 2 - .25;
      if (targets[0]) slash.rotation.z = -Math.atan2(targets[0].z - origin.z, targets[0].x - origin.x);
      group.add(slash);
      effect.duration = 1.45;
      const angle = slash.rotation.z;
      updates.push(t => { slash.visible = t > .55 && t < .95; slash.rotation.z = angle + (t - .55) * 7; slash.material.opacity = clamp(1 - (t - .55) / .4); });
    } else for (const destination of targets) {
      const core = orb(group,this.projectileGeometry,hot,.07);
      const trail = Array.from({length:this.quality==="economy"?5:12},(_,i)=>{
        const dot=orb(group,this.projectileGeometry,color,.075-.04*i/12);
        dot.material.opacity=.55*(1-i/12);return dot;
      });
      updates.push(t=>{
        const u=(t-.18)/.68;
        const move=(m,v)=>{
          m.visible=v>=0&&v<=1&&u<1.2;
          m.position.copy(origin).lerp(destination,clamp(v));
          m.position.y+=Math.sin(Math.PI*clamp(v))*.18;
        };
        move(core,u);trail.forEach((dot,i)=>move(dot,u-(i+1)*.025));
      });
    }
    effect.update = t => {
      const u = clamp(t / effect.duration);
      sigil.material.opacity = Math.max(0, 1 - t / .75); sigil2.material.opacity = sigil.material.opacity * .6;
      const scale = 1 + Math.min(t, .7) * .5; sigil.scale.setScalar(scale); sigil2.scale.setScalar(scale);
      dust.update(u, .6, event.effect === "heal");
      for (const update of updates) update(t);
      for (const c of cues) if (!c.played && t >= c.at) {
        c.played = true; this.onCue(c.name, c.position, event);
      }
    };
    effect.update(0); this.effects.push(effect); return true;
  }
  playFireball(event,focus) {
    const k=makeVfxKit(event,{colors:palette.fireball},{economy:this.quality==="economy",focus});
    fireFlight(k);
    const effect={event,group:k.root,age:0,duration:event.templateId?3.5:1.1,dispose:k.dispose};
    if(event.templateId){
      const radius=Math.min(20,event.radius??1);
      const slot=this.fireballPool.find(s=>!s.inUse);
      slot.inUse=true;effect.slot=slot;
      const {blast,light}=slot;
      blast.setRadius(radius);blast.root.position.fromArray(event.targets[0]);k.root.add(blast.root);
      light.position.copy(blast.root.position);light.position.y+=radius*.5;light.distance=radius*3;
      k.updates.push(t=>{
        blast.root.visible=t>=.86;
        blast.update(Math.max(0,t-.86));
        light.intensity=t>=.86?blast.root.userData.envelope.fire*Math.min(28,radius*5):0;
      });
    }
    effect.update=t=>{
      k.update(t);
      for(const c of k.score)if(!c.played&&t>=c.at){
        c.played=true;this.onCue(c.name,c.position,event);
      }
    };
    this.scene.add(k.root);effect.update(0);this.effects.push(effect);return true;
  }
  relocate(event) {
    const effect = this.effects.find(e => e.event.id === event.id);
    if (!effect?.lifecycleKey || effect.lifecycleKey !== persistentVisualKey(event)
      || effect.event.effect !== event.effect || effect.event.spellId !== event.spellId || effect.event.featureId !== event.featureId
      || effect.event.spellMode !== event.spellMode || effect.event.visualVariant !== event.visualVariant
      || !effect.visual.relocate?.(effect.event,event)) return false;
    for (const cue of effect.cues) cue.played = true;
    effect.event = event;
    return true;
  }
  // Adopt only the already-playing event with this exact ID. New event data
  // cannot relocate it or replay casting; the caller supplies lifecycle proof.
  promote(id, event) {
    if (this.disposed || !id || event?.id !== id) return false;
    const key = persistentVisualKey(event);
    const effect = this.effects.find(e => e.event.id === id);
    if (!key || !effect?.visual) return false;
    if (effect.lifecycleKey) return effect.lifecycleKey === key;
    if (this.effects.some(e => e.lifecycleKey === key)) return false;
    const projected = { ...effect.event, lifecycle: { ...event.lifecycle, phase: 'opening' } };
    const visual = nativeFiniteSpell(projected) || effect.group.userData.librarySpell || effect.group.userData.sourceOnly
      ? bindNativeFiniteVisual(effect.visual, projected, { age: effect.age })
      : sustainSpellVisual(effect.visual, projected, { age: effect.age });
    if (!visual) return false;
    effect.visual = visual; effect.event = projected;
    effect.lifecycleKey = key; effect.duration = visual.duration;
    return true;
  }
  // Normal native expiry gets a brief release; visibility/security teardown
  // requests immediate withdrawal and must never trigger document cleanup.
  end(key, reason = 'native-ended', { immediate = false } = {}) {
    if (typeof key !== 'string' || !key.length) return false;
    // Permission withdrawal can arrive before native confirmation promotes an
    // event. Prefer its exact display ID; never broaden to a cast-ID prefix.
    const effect = (immediate && this.effects.find(e => e.event.id === key))
      || this.effects.find(e => e.lifecycleKey === key);
    if (!effect) return false;
    if (immediate) { this.remove(effect); return true; }
    return effect.visual.end(reason);
  }
  update(dt,camera,viewportHeight=600,meshes) {
    if (!Number.isFinite(dt) || dt < 0) return;
    for (const effect of [...this.effects]) {
      if (!this.effects.includes(effect)) continue;
      if(camera&&effect.slot){
        const point=effect.slot.blast.root.getWorldPosition(new T.Vector3()).applyMatrix4(camera.matrixWorldInverse);
        const pixels=(effect.event.radius??1)*viewportHeight/(Math.tan(camera.fov*Math.PI/360)*Math.max(1,-point.z));
        effect.slot.blast.setDetail(pixels);
      }
      effect.age += dt;
      if (effect.visual?.end) {
        effect.update(effect.age);
        if (effect.visual.finished) this.remove(effect, { finished: true });
      } else if (effect.age >= effect.duration) this.remove(effect, { finished: true });
      else effect.update(effect.age);
      // Follow the visible interpolated token rather than jumping directly to
      // its committed destination during a walk. Never look up a new target.
      if (meshes && (effect.group.userData.settleAt||effect.group.userData.trackHeads)) {
        for (const anchor of effect.group.children) {
          const key=anchor.userData.wardAnchor??anchor.userData.recipientKey;
          if (!key) continue;
          const item=meshes.get(key);
          anchor.visible=!!item?.group?.visible;
          if(!anchor.visible)continue;
          anchor.position.copy(item.group.position).sub(effect.group.position);
          // Reuse the pose's existing local bounds, including board scale and
          // prone rotation. No second skinning pass or private model lookup.
          const pose=item.modelPose??item.portraitPose??item.miniaturePose;
          const mark=anchor.children.some(c=>c.userData.headOffset!=null);
          if(!pose?.root||!pose.bounds||!mark)continue;
          pose.root.updateWorldMatrix(true,false);
          const top=this.headBounds.copy(pose.bounds).applyMatrix4(pose.root.matrixWorld).max.y;
          if(Number.isFinite(top))for(const child of anchor.children){
            if(child.userData.headOffset!=null)child.position.y=top-item.group.position.y+child.userData.headOffset;
          }
        }
      }
      if (effect.group.parent) effect.group.userData.afterPose?.(meshes);
    }
  }
  retain(snapshot) {
    const keys = new Set(snapshot.tokens.map(t => t.key));
    for (const e of [...this.effects]) {
      const event=e.event;
      if (event.sceneKey !== snapshot.key || !keys.has(event.sourceKey)
        || (event.targetKeys ?? []).some(k => !keys.has(k))) { this.remove(e); continue; }
      if (event.spellId==='dimension-door' && event.doorExit) {
        if (!snapshot.vision?.ready || snapshot.vision.withdrawing || !snapshot.tokens.some(t=>t.key===event.sourceKey&&t.owner)
          || (event.doorMasked ? !snapshot.environment?.geometryMasked : !snapshot.environment?.geometryAllowed)) {
          this.remove(e); continue;
        }
        // Revoke the two sites independently. Never reveal a previously unseen
        // endpoint on a later sight refresh or replay the opening.
        for (const [i,gate] of e.group.children.entries()) {
          const p=i?event.doorExit:event.source;
          if (!previewHeadVisible(snapshot,[p[0],p[2]])) gate.visible=false;
        }
        if (!e.group.children.some(g=>g.visible)) this.remove(e);
      } else if (event.spatial && !snapshot.environment?.geometryAllowed) this.remove(e);
    }
  }
  remove(effect, { finished = false } = {}) {
    if (!this.effects.includes(effect)) return;
    if(effect.slot){effect.slot.blast.root.removeFromParent();effect.slot.light.intensity=0;effect.slot.inUse=false;}
    if (effect.dispose) effect.dispose(); else dispose(effect.group, this.projectileGeometry);
    this.effects = this.effects.filter(e => e !== effect);
    if (!finished) this.onWithdraw(effect.event);
    if (finished) {
      try { this.onFinished(effect.event)?.catch?.(() => {}); } catch { /* A display callback must not break the render loop. */ }
    }
  }
  clear() { for (const effect of [...this.effects]) this.remove(effect); }
  dispose() { if(this.disposed)return;this.clear();this.disposed=true;for(const slot of this.fireballPool){
    slot.blast.dispose();dispose(slot.blast.root);slot.light.removeFromParent();slot.light.dispose();}
    this.projectileGeometry.dispose();
    this.releaseMasks?.();
    this.vfxResources.release(); }
}
function hash(value) { let h = 2166136261; for (const c of String(value ?? "fx")) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }
