import { AnimationClip, NumberKeyframeTrack, QuaternionKeyframeTrack, VectorKeyframeTrack } from "three";

// Only these verified GLBs have tightly packed float32, linear animation
// samplers in buffer zero. Other versions keep GLTFLoader's general decoder.
const reviewed = new Set([
  "d119d0be5814c5064062f595031e143d59b063535104807a602f30a7cdeabcd2",
  "4946870e41851f6e4dcf4b3f20990a2b5dae39e7ead3e38d9c009aa51f78253b",
  "56f209e0ec2a345b6c6b544b45c1b1a9f1bb747d987936c483082ea2d105efb0",
  "5e969540e8c8c7df5d9b53a61c98a7d075759752446b9d7b9d77e0c2d64a46b6"
]);
const properties = {
  rotation: [QuaternionKeyframeTrack, "quaternion"],
  translation: [VectorKeyframeTrack, "position"],
  weights: [NumberKeyframeTrack, "morphTargetInfluences"]
};

export function lazyParagonAnimations(buffer, digest) {
  if (!reviewed.has(digest)) return null;
  return parser => {
    const { json } = parser;
    const binStart = 28 + new DataView(buffer).getUint32(12, true);
    // Samplers form a contiguous block in these reviewed GLBs. Retain just
    // that block, without copying thousands of arrays or pinning textures.
    const tracks = new Map();
    let start = Infinity, end = 0;
    for (const def of json.animations) for (const { input, output } of def.samplers) {
      for (const index of [input, output]) {
        if (tracks.has(index)) continue;
        const accessor = json.accessors[index], view = json.bufferViews[accessor.bufferView];
        const size = { SCALAR: 1, VEC3: 3, VEC4: 4 }[accessor.type];
        const offset = binStart + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
        const length = accessor.count * size;
        tracks.set(index, { offset, length });
        start = Math.min(start, offset);
        end = Math.max(end, offset + length * 4);
      }
    }
    const data = buffer.slice(start, end);
    buffer = null;
    return animationPlugin(parser, index => {
      const track = tracks.get(index);
      return track.array ??= new Float32Array(data, track.offset - start, track.length);
    });
  };
}

function animationPlugin({ json, associations }, array) {
  const nodes = new Map();
  function materialize(def) {
    const tracks = [];
    for (const { sampler, target } of def.channels) {
      const { input, output } = def.samplers[sampler];
      const node = nodes.get(target.node);
      const [Track, property] = properties[target.path];
      const names = target.path === "weights" ? node.morphs : [node.name];
      for (const name of names) tracks.push(new Track(name + "." + property, array(input), array(output)));
    }
    const clip = new AnimationClip(def.name, -1, tracks);
    Object.assign(clip.userData, def.extras);
    return clip;
  }
  return {
    name: "FVTTParagonAnimations",
    loadAnimation(index) {
      const def = json.animations[index];
      let clip;
      return Promise.resolve({ name: def.name, getClip: () => clip ??= materialize(def) });
    },
    afterRoot(result) {
      result.scene.traverse(node => {
        const index = associations.get(node)?.nodes;
        if (index === undefined) return;
        const parts = node.isGroup ? [node, ...node.children] : [node];
        nodes.set(index, { name: node.name || node.uuid,
          morphs: parts.filter(part => part.morphTargetInfluences).map(part => part.name || part.uuid) });
      });
    }
  };
}
