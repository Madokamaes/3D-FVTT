import { DoubleSide, FramebufferTexture, LinearFilter, ShaderMaterial, Vector2, WebGLRenderTarget } from "three";

// The native state also survives reloads. Once a recipient has acquired it,
// removal wins over the caster's longer (possibly multi-target) concentration.
export function syncRefraction(meshes, effects) {
  for (const effect of effects ?? []) {
    if (!effect.group?.userData?.refract || !effect.group.visible || effect.visual?.phase === "ending") continue;
    for (const anchor of effect.group.children) {
      const data = anchor.userData;
      if (!anchor.visible) continue;
      const item = meshes.get(data.wardAnchor);
      if (!item?.group.visible) continue;
      if (item.invisible) data.nativeObserved = true;
      if (!data.nativeObserved) item.spellHaze = true;
    }
  }
  let active = false, changed = false;
  for (const item of meshes.values()) {
    const next = !!(item.group.visible && (item.invisible || item.spellHaze));
    item.spellHaze = false;
    changed ||= !!item.refracting !== next;
    item.refracting = next;
    active ||= next;
  }
  return { active, changed };
}

// Keep the actual skin, pose, morph targets and depth test. No second scene
// render, light response, normal map, tint or emissive outline.
const vertexShader = `
  #include <common>
  #include <morphtarget_pars_vertex>
  #include <skinning_pars_vertex>
  #include <clipping_planes_pars_vertex>
  varying vec2 flow;
  varying float pixelScale;
  varying vec2 portraitUv;
  void main() {
    #include <skinbase_vertex>
    #include <begin_vertex>
    #include <morphtarget_vertex>
    #include <skinning_vertex>
    #include <project_vertex>
    #include <clipping_planes_vertex>
    flow = mvPosition.xy - (modelViewMatrix * vec4(0., 0., 0., 1.)).xy;
    pixelScale = projectionMatrix[1][1] / max(.01, gl_Position.w);
    portraitUv = uv;
  }
`;
const fragmentShader = `
  #include <clipping_planes_pars_fragment>
  uniform sampler2D background;
  uniform vec2 size;
  uniform float clock;
  varying vec2 flow;
  varying float pixelScale;
  varying vec2 portraitUv;
  void main() {
    #include <clipping_planes_fragment>
    vec2 uv = gl_FragCoord.xy / size;
    vec2 p = flow * vec2(6.2, 8.5);
    p.y -= clock * 2.25;
    float eddy = sin(p.x + 0.65 * sin(p.y * .63 + clock)) + .42 * sin(p.x * 2.1 - p.y * .7);
    vec2 bend = vec2(sin(p.y + eddy) + .44 * sin(2.36 * p.y - p.x + clock),
                     .51 * cos(p.x + p.y * .77 + eddy) + .22 * sin(p.y * 1.8));
    float strength = clamp(.017 * pixelScale * size.y, 1.35, 8.);
    #ifdef PORTRAIT
      vec2 local = portraitUv * 2. - 1.;
      strength *= 1. - smoothstep(.38, 1., dot(local, local));
    #endif
    vec3 base = texture2D(background, uv).rgb;
    vec3 bent = texture2D(background, uv + bend * strength / size).rgb;
    // Leave black fog black. Both samples already have the destination's
    // encoding (linear HDR or display RGB), so do not tone-map them again.
    float light = max(base.r, max(base.g, base.b));
    gl_FragColor = vec4(mix(base, bent, smoothstep(.008, .045, light)), 1.);
  }
`;

export class CharacterRefraction {
  constructor() {
    this.uniforms = { background: { value: null }, size: { value: new Vector2() }, clock: { value: 0 } };
    const make = defines => {
      const material = new ShaderMaterial({ vertexShader, fragmentShader, defines, uniforms: this.uniforms,
        transparent: true, depthWrite: false, side: DoubleSide, forceSinglePass: true, clipping: true, toneMapped: false });
      material.onBeforeRender = renderer => this.capture(renderer);
      return material;
    };
    this.body = make({});
    this.portrait = make({ PORTRAIT: 1 });
    this.saved = [];
  }

  // Capture once, at the first refracting surface in the transparent queue.
  // A multisampled HDR framebuffer requires a same-format resolve, not
  // copyTexSubImage2D. Restore Three's draw target before rendering the mesh.
  capture(renderer) {
    const frame = renderer.info.render.frame;
    if (this.frame === frame) return;
    const source = renderer.getRenderTarget(), size = this.uniforms.size.value;
    if (source) size.set(source.width, source.height);
    else renderer.getDrawingBufferSize(size);
    const { x: w, y: h } = size;
    if (source) {
      if (this.screen) { this.screen.dispose(); this.screen = null; }
      this.buffer ??= new WebGLRenderTarget(w, h, { type: source.texture.type, depthBuffer: false });
      this.buffer.setSize(w, h);
      const gl = renderer.getContext(), from = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
      try {
        renderer.setRenderTarget(this.buffer);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from);
        gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      } finally { renderer.setRenderTarget(source); }
      this.uniforms.background.value = this.buffer.texture;
    } else {
      if (this.buffer) { this.buffer.dispose(); this.buffer = null; }
      if (this.screen?.image.width !== w || this.screen.image.height !== h) {
        this.screen?.dispose();
        this.screen = new FramebufferTexture(w, h);
        this.screen.minFilter = this.screen.magFilter = LinearFilter;
      }
      renderer.copyFramebufferToTexture(this.screen);
      this.uniforms.background.value = this.screen;
    }
    this.frame = frame;
  }

  // Swap references only during the synchronous draw. The shared GLB pool,
  // animation, hit testing and asynchronous model replacement retain originals.
  begin(meshes, time) {
    this.uniforms.clock.value = time;
    for (const item of meshes.values()) {
      if (!item.refracting) continue;
      for (const object of [item.base, item.arrow]) {
        if (!object?.visible) continue;
        this.saved.push([object, "visible", true]);
        object.visible = false;
      }
      for (const root of [item.model, item.miniature, item.portrait]) {
        root?.traverseVisible(mesh => {
          if (!mesh.isMesh) return;
          const original = mesh.material, haze = root === item.portrait ? this.portrait : this.body;
          this.saved.push([mesh, "material", original]);
          const replace = m => m?.visible && !(m.transparent && m.opacity === 0) ? haze : m;
          mesh.material = Array.isArray(original) ? original.map(replace) : replace(original);
        });
      }
    }
  }

  restore() {
    for (const [object, key, value] of this.saved) object[key] = value;
    this.saved.length = 0;
  }

  dispose() {
    this.restore();
    this.screen?.dispose();
    this.buffer?.dispose();
    this.body.dispose();
    this.portrait.dispose();
  }
}
