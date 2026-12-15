import * as T from 'three';
import { nativeVfxArea } from './vfx-kernel.js';

// Native lifecycle ownership is supplied by the bridge. This module owns only
// presentation: one authored opening, an independently animated body, and a
// brief release. A sustained body has no fallback timeout and creates no new
// geometry, materials, textures, lights, documents, or recurring audio.
const clamp = v => Math.max(0, Math.min(1, v));

// Only a rigid translation of a previously authorized sustained body can
// reuse local meshes. A different binding, outline or multi-anchor deformation
// takes the normal silent rebuild path.
function translation(before, after) {
  if (before.id !== after.id || before.sceneKey !== after.sceneKey || before.sourceKey !== after.sourceKey
    || before.templateId !== after.templateId || before.templateUuid !== after.templateUuid
    || before.radius !== after.radius || before.spatial !== after.spatial || !after.spatial
    || before.shape?.volume || after.shape?.volume || !!before.shape !== !!after.shape
    || JSON.stringify(before.targetKeys) !== JSON.stringify(after.targetKeys)) return;
  const old = before.templateId ? before.targets : [before.source, ...before.targets];
  const next = after.templateId ? after.targets : [after.source, ...after.targets];
  if (!old.length || next.length !== old.length || !next.every(p => p?.length === 3
    && p.every(n => Number.isFinite(n) && Math.abs(n) < 1e6))) return;
  const delta = new T.Vector3().fromArray(next[0]).sub(new T.Vector3().fromArray(old[0]));
  const shifted = (n, prior, offset) => Math.abs(n - prior - offset) < 1e-7;
  if (next.some((p,i) => !shifted(p[0],old[i][0],delta.x) || !shifted(p[1],old[i][1],delta.y)
    || !shifted(p[2],old[i][2],delta.z))) return;
  if (!after.templateId) return { delta };
  const previous = nativeVfxArea(before), area = nativeVfxArea(after);
  if (!area || !previous || area.points.length !== previous.points.length
    || area.points.some(([x,z],i) => !shifted(x,previous.points[i][0],delta.x)
      || !shifted(z,previous.points[i][1],delta.z))) return;
  return { delta, area };
}
const smooth = v => { const u = clamp(v); return u * u * (3 - 2 * u); };
const transient = /(?:source-(?:casting|turbulence|grains|leaves|unbound|weapon-cue|cut)|travel-(?:core|wake)|incandescent-projectile|weapon-ignition|awakening-front|pressure-wave|impact-wave|foundation-chip|hot-fragments|solid-fragments|forging-sparks|contact-fragments|ballistic-droplets|splinter-barrage)/;
const hovering = /^(?:manifest-mind-apparition|summon-ephemeral-sacred-weapon|guardian-robed-spectral-body|healing-spirit-brief-restorative-echo)$/;
const rotating = /(?:suspended-ink-train|stellar-slipstream|folded-darkness|helix-volume-ribbon|converging-vortex-arm|scrying-lens|condensed-rune-lens)/;

export function persistentVisualKey(event) {
  const lifecycle = event?.lifecycle;
  return lifecycle?.mode === 'persistent' && typeof lifecycle.key === 'string'
    && lifecycle.key.length > 0 && lifecycle.key.length <= 512 ? lifecycle.key : null;
}

function snapshot(root) {
  const state = [];
  const visit = (object, visible = true, oneShot = false) => {
    visible &&= object.visible;
    oneShot ||= object.userData.openingOnly===true || transient.test(object.name);
    const materials = object.material ? (Array.isArray(object.material) ? object.material : [object.material]) : [];
    const node = { object, position: object.position.clone(), quaternion: object.quaternion.clone(),
      scale: object.scale.clone(), visible: object.visible, drawing: visible && !oneShot,
      oneShot, materials: materials.map(material => ({ material, opacity: material.opacity })),
      rotation: object.rotation.clone() };
    if (object.isInstancedMesh) {
      node.instanceArray = object.instanceMatrix.array.slice();
      node.instances = [];
      const matrix = new T.Matrix4();
      for (let i = 0; i < object.count; i++) {
        object.getMatrixAt(i, matrix);
        const position = new T.Vector3(), quaternion = new T.Quaternion(), scale = new T.Vector3();
        matrix.decompose(position, quaternion, scale);
        node.instances.push({ position, quaternion, scale });
      }
    }
    if (object.isPoints) node.particles = object.geometry.attributes.position.array.slice();
    state.push(node);
    for (const child of object.children) visit(child, visible, oneShot);
  };
  visit(root);
  return state;
}

function restore(node) {
  const { object } = node;
  object.position.copy(node.position); object.quaternion.copy(node.quaternion); object.scale.copy(node.scale);
  object.visible = node.visible;
}

// Adopt an already-created visual, including during a late native confirmation.
// A failed adoption does not dispose it, mutate its identity, or play anything.
export function sustainSpellVisual(visual, event, { age = 0 } = {}) {
  const key = persistentVisualKey(event);
  if (!key || !visual || !Number.isFinite(age) || age < 0 || visual.end) return null;
  // A source cue must never become a guessed summoned body or invented area.
  if ((!visual.root.userData.librarySpell && ['manifest-mind', 'summon', 'rope-trick'].includes(event.effect)
      && (!event.targets?.length || (!event.templateId && !event.targetKeys?.length)))
      || (event.effect === 'spirit-guardians' && !event.templateId)) return null;

  const bodyAt = visual.root.userData.settleAt ?? Math.min(1.35, Math.max(.55, visual.duration * .44));
  visual.update(bodyAt);
  const body = snapshot(visual.root);
  const hasBody = visual.root.userData.refract || body.some(n => n.drawing && n.object.geometry && n.materials.some(m => m.opacity > .015));
  visual.update(age);
  if (!hasBody) return null;

  const resumed = event.lifecycle.phase === 'sustain';
  const openingDuration = resumed ? 0 : bodyAt;
  const endingDuration = .48;
  const dummy = new T.Object3D();
  let lastAge = age, endAt = null, endState = null, disposed = false, finished = false;
  const root = visual.root;
  root.userData.lifecycle = 'persistent'; root.userData.lifecycleKey = key;

  function drawBody(time, alpha = 1, state = body, ending = 0, releasing = false) {
    const shaderAge = (releasing ? endAt + (resumed ? bodyAt : 0) : bodyAt) + time;
    for (const [index, node] of state.entries()) {
      const { object } = node;
      restore(node);
      if (node.oneShot && time >= .28 && !releasing) {
        object.visible = false;
        // A frame may step past the last sample of the fade. Don't retain
        // that frame's opacity when capturing a later release.
        for (const {material} of node.materials) {
          material.opacity = 0;
          if (material.uniforms?.opacity) material.uniforms.opacity.value = 0;
        }
        continue;
      }
      if (!node.drawing || node.oneShot) {
        if (node.instanceArray) { object.instanceMatrix.array.set(node.instanceArray); object.instanceMatrix.needsUpdate = true; }
        if (node.particles) { object.geometry.attributes.position.array.set(node.particles); object.geometry.attributes.position.needsUpdate = true; }
      }
      // Transient casting and ballistic debris fade once at the transition;
      // they are never restarted by the sustained clock.
      const transientAlpha = node.oneShot ? 1 - smooth(time / .28) : 1;
      const flow = 1 + .04 * (Math.cos(time * 1.3 + index * .41) - Math.cos(index * .41));
      for (const { material, opacity } of node.materials) {
        material.opacity = clamp(opacity * alpha * transientAlpha * flow);
        if (material.uniforms?.opacity) material.uniforms.opacity.value = material.opacity;
        if (material.uniforms?.age) material.uniforms.age.value = shaderAge;
      }
      if (node.oneShot && transientAlpha === 0) object.visible = false;
      if (node.drawing && !node.oneShot) {
        if (!releasing && object.name === 'manifest-page-hinge') {
          const count = object.parent.children.filter(c => c.name === 'manifest-page-hinge').length;
          const u = ((shaderAge * .7 + (object.userData.page ?? 0) / count) % 1);
          object.rotation.z = -.23 - smooth(u) * 2.75;
        } else if (!releasing && object.name === 'manifest-mind-apparition') {
          object.position.y += (Math.sin(shaderAge * 2) - Math.sin(bodyAt * 2)) * .11;
          object.rotation.y = -.42 + Math.sin(shaderAge) * .24;
        } else if (hovering.test(object.name)) {
          object.position.y += .09 * (Math.sin(time * 1.6 + index) - Math.sin(index));
          object.rotation.y += time * .18;
        } else if (rotating.test(object.name)) object.rotation.y += time * .28;
        if (node.instances) {
          const style = node.materials[0]?.material.userData.vfxStyle;
          const solidWall = object.name === 'wall-rising-solid-slabs';
          for (let i = 0; i < node.instances.length; i++) {
            const base = node.instances[i], wave = Math.sin(time * 1.2 + i * 1.7) - Math.sin(i * 1.7);
            dummy.position.copy(base.position); dummy.quaternion.copy(base.quaternion); dummy.scale.copy(base.scale);
            if (!solidWall) {
              if (['smoke', 'mist', 'void', 'flame', 'vaporSheet'].includes(style)) {
                dummy.scale.multiplyScalar(1 + wave * .045);
                dummy.position.y += wave * .035;
              } else {
                dummy.position.y += wave * .045;
                dummy.rotateY(time * .17);
              }
            }
            // Walls stay anchored to their native footprint; the shader keeps
            // flowing while release lowers their columns into that same base.
            if (ending && /wall-(?:rising-solid-slabs|thick-fire-columns)/.test(object.name)) {
              dummy.scale.y *= 1 - ending * .32;
              dummy.position.y *= 1 - ending * .32;
            }
            dummy.updateMatrix(); object.setMatrixAt(i, dummy.matrix);
          }
          object.instanceMatrix.needsUpdate = true;
        }
        if (node.particles) {
          const positions = object.geometry.attributes.position;
          for (let i = 0; i < positions.count; i++) {
            const p = i * 3, phase = i * 2.39996;
            positions.array[p] = node.particles[p] + .035 * (Math.sin(time * .7 + phase) - Math.sin(phase));
            positions.array[p + 1] = node.particles[p + 1] + .11 * (Math.sin(time * 1.1 + phase) - Math.sin(phase));
            positions.array[p + 2] = node.particles[p + 2] + .035 * (Math.cos(time * .7 + phase) - Math.cos(phase));
          }
          positions.needsUpdate = true;
        }
        if (ending && hovering.test(object.name)) object.position.y += ending * .18;
      }
    }
    root.updateMatrixWorld(true);
  }

  const persistent = {
    root, duration: Infinity, cues: resumed ? [] : visual.cues,
    openingDuration, endingDuration,
    get phase() { return root.userData.phase; },
    get finished() { return finished; },
    relocate(before, after) {
      if (disposed || endAt !== null) return false;
      // No world-space geometry to translate. Keep per-recipient state even
      // when the caster and several recipients walk in different directions.
      if (root.userData.refract) return before.sceneKey === after.sceneKey && before.sourceKey === after.sourceKey
        && before.selfTarget === after.selfTarget && after.spatial === true && !after.geometryMasked
        && JSON.stringify(before.targetKeys) === JSON.stringify(after.targetKeys);
      if (root.userData.phase !== 'sustain') return false;
      const shifted = translation(before, after);
      if (!shifted) return false;
      if (shifted.area) {
        const clips = new Set();
        for (const node of body) for (const { material } of node.materials) {
          const uniforms = material.uniforms;
          if (uniforms?.clipCount?.value > 0) clips.add(uniforms.clipPoints.value);
        }
        for (const points of clips) shifted.area.points.forEach(([x,z], i) => points[i].set(x,z));
      }
      body[0].position.add(shifted.delta);
      root.position.copy(body[0].position);
      root.updateMatrixWorld(true);
      return true;
    },
    update(nextAge) {
      if (disposed || !Number.isFinite(nextAge) || nextAge < 0) return;
      lastAge = nextAge;
      if (endAt !== null) {
        const release = smooth((nextAge - endAt) / endingDuration);
        root.userData.phase = 'ending';
        drawBody(Math.max(0, nextAge - endAt), 1 - release, endState, release, true);
        finished = nextAge - endAt >= endingDuration;
        if (finished) root.visible = false;
      } else if (nextAge < openingDuration) {
        root.userData.phase = 'opening'; visual.update(nextAge);
      } else {
        root.userData.phase = 'sustain'; drawBody(nextAge - openingDuration);
      }
    },
    end(reason = 'native-ended') {
      if (disposed || endAt !== null) return false;
      // Capture the actual current pose, so an early cancellation never jumps
      // ahead to a fully formed apparition before fading it out.
      endAt = lastAge; endState = snapshot(root); root.userData.phase = 'ending';
      root.userData.endReason = reason; return true;
    },
    dispose() { if (disposed) return; disposed = true; visual.dispose(); }
  };
  persistent.update(age);
  return persistent;
}
