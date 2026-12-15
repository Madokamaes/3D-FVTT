import { HalfFloatType, Matrix4, NoBlending, ShaderMaterial, Vector2, WebGLRenderTarget } from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

// Centred, short sequence. Camera matrices used by picking, shadows and FVTT
// stay unjittered outside the scene draw.
const offsets = [[-.125, -.375], [.125, .375], [.375, -.125], [-.375, .125]];
const fragmentShader = `
  uniform highp sampler2D sceneColor, history, sceneDepth, lastDepth;
  uniform mat4 previousFromCurrent;
  uniform vec2 texel;
  uniform bool reuse;
  varying vec2 vUv;
  // Five bilinear samples approximate a cubic reconstruction. The negative
  // lobes recover fine roof lines; the neighbourhood clamp below bounds them.
  vec3 readHistory(vec2 uv) {
    vec2 p = uv / texel - .5;
    vec2 f = fract(p), base = (floor(p) + .5) * texel;
    vec2 a = -.5 * f * (1.-f) * (1.-f);
    vec2 b = -.5 * f * f * (1.-f);
    vec2 m = 1. - a - b;
    vec2 mid = base + (.5*f + 2.*f*f - 1.5*f*f*f) / m * texel;
    vec3 v = texture2D(history, mid).rgb * m.x*m.y;
    v += texture2D(history, vec2(base.x-texel.x,mid.y)).rgb * a.x*m.y;
    v += texture2D(history, vec2(base.x+2.*texel.x,mid.y)).rgb * b.x*m.y;
    v += texture2D(history, vec2(mid.x,base.y-texel.y)).rgb * m.x*a.y;
    v += texture2D(history, vec2(mid.x,base.y+2.*texel.y)).rgb * m.x*b.y;
    return max(vec3(0.), v / (1.-(a.x+b.x)*(a.y+b.y)));
  }
  void main() {
    vec4 now = texture2D(sceneColor, vUv);
    gl_FragColor = now;
    float d = texture2D(sceneDepth, vUv).r;
    if (!reuse || d >= 1. || d <= 0.) return;
    // The history is stored on a fixed pixel grid. Use unjittered transforms
    // so stationary subpixel samples accumulate without a bilinear blur.
    vec4 clip = previousFromCurrent * vec4(vec3(vUv, d)*2.-1., 1.);
    if (clip.w <= 0.) return;
    vec3 prev = .5 + .5 * clip.xyz / clip.w;
    vec2 edge = min(prev.xy, 1.-prev.xy);
    if (any(lessThan(edge, .5*texel)) || prev.z <= 0. || prev.z >= 1.) return;
    float speed = length((prev.xy-vUv)/texel);
    if (speed >= 48.) return;
    float oldDepth = texture2D(lastDepth, prev.xy).r;
    // Perspective depth precision falls with distance. Allow a small slope
    // tolerance but reject disocclusions and samples from the sky.
    float tolerance = max(4.e-7, .012 * (1.-prev.z));
    if (oldDepth >= 1. || abs(oldDepth-prev.z) > tolerance) return;
    vec3 old = readHistory(prev.xy);
    if (any(isnan(old)) || any(isinf(old))) return;
    vec2 x = vec2(texel.x, 0.), y = vec2(0., texel.y);
    vec3 a = texture2D(sceneColor, vUv-x).rgb, b = texture2D(sceneColor, vUv+x).rgb;
    vec3 c = texture2D(sceneColor, vUv-y).rgb, e = texture2D(sceneColor, vUv+y).rgb;
    vec3 lo = min(now.rgb, min(min(a,b),min(c,e)));
    vec3 hi = max(now.rgb, max(max(a,b),max(c,e)));
    // Clip history towards this sample along its colour vector. This avoids
    // retaining an obsolete hue on silhouettes, moving leaves and highlights.
    vec3 delta = old - now.rgb;
    vec3 reach = mix(now.rgb-lo, hi-now.rgb, step(vec3(0.), delta));
    vec3 ratio = (reach + .0003) / max(abs(delta), vec3(.00001));
    float keep = min(1., min(ratio.r, min(ratio.g, ratio.b)));
    float change = abs(dot(delta, vec3(.2126,.7152,.0722))) /
      (.025 + dot(old+now.rgb, vec3(.2126,.7152,.0722)));
    float weight = mix(.77, .44, smoothstep(.65, 14., speed))
      * (1.-smoothstep(22.,48.,speed)) * (1.-smoothstep(.34,.86,change));
    vec3 blend = now.rgb + weight * keep * delta;
    // Compensate for reconstruction softness only where history contributes.
    vec3 detail = now.rgb - .25*(a+b+c+e);
    gl_FragColor.rgb = clamp(blend + detail * (.12 * weight * keep), lo, hi);
  }`;

// Only public, stable scenes reach this pass. The depth pair is owned by the
// composer; the history targets never retain a depth attachment of their own.
export class TemporalResolve {
  constructor() {
    const target = () => new WebGLRenderTarget(1,1,{ type: HalfFloatType, depthBuffer:false });
    this.front = target();
    this.back = target();
    this.projection = new Matrix4();
    this.inverse = new Matrix4();
    this.current = new Matrix4();
    this.previous = new Matrix4();
    this.uniforms = {
      sceneColor:{ value:null }, sceneDepth:{ value:null }, history:{ value:null }, lastDepth:{ value:null },
      previousFromCurrent:{ value:new Matrix4() }, texel:{ value:new Vector2() }, reuse:{ value:false }
    };
    this.quad = new FullScreenQuad(new ShaderMaterial({
      name:"FVTT Temporal Resolve", uniforms:this.uniforms, depthTest:false, depthWrite:false,
      blending:NoBlending, toneMapped:false,
      vertexShader:`varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
      fragmentShader
    }));
    this.reset();
  }

  reset() {
    this.index = 0;
    this.valid = false;
    this.lastColor = null;
    const u = this.uniforms;
    u.reuse.value = false;
    u.sceneColor.value = u.sceneDepth.value = u.lastDepth.value = u.history.value = null;
  }

  begin(camera, width, height, depth) {
    const u = this.uniforms;
    this.front.setSize(width,height);
    this.back.setSize(width,height);
    u.texel.value.set(1/width,1/height);
    camera.updateMatrixWorld();
    this.projection.copy(camera.projectionMatrix);
    this.inverse.copy(camera.projectionMatrixInverse);
    this.current.multiplyMatrices(this.projection,camera.matrixWorldInverse);
    u.previousFromCurrent.value.multiplyMatrices(this.previous,camera.matrixWorld).multiply(this.inverse);
    u.reuse.value = this.valid && !!depth;
    u.lastDepth.value = u.reuse.value ? depth : null;
    // No subpixel motion at rest: text, foliage and fine trim must settle.
    this.moving = u.reuse.value && !this.current.equals(this.previous);
    if (this.moving) {
      const [x,y] = offsets[this.index++ % offsets.length];
      const p = camera.projectionMatrix;
      // MSAA already integrates edge coverage. Keep the added displacement
      // below 0.14 physical pixels, especially along unresolved wire-like trim.
      p.elements[8] += .72*x/width;
      p.elements[9] += .72*y/height;
      camera.projectionMatrixInverse.copy(p).invert();
    }
  }

  restore(camera) {
    camera.projectionMatrix.copy(this.projection);
    camera.projectionMatrixInverse.copy(this.inverse);
  }

  resolve(renderer, readBuffer) {
    const u = this.uniforms;
    this.previous.copy(this.current);
    this.valid = true;
    // The composer alternates its two scene targets. At rest use the intact
    // current colour as the next seed, with no fullscreen draw or feedback.
    if (!this.moving) {
      this.lastColor = readBuffer.texture;
      return readBuffer;
    }
    u.sceneColor.value = readBuffer.texture;
    u.sceneDepth.value = readBuffer.depthTexture;
    u.history.value = this.lastColor;
    renderer.setRenderTarget(this.back);
    this.quad.render(renderer);
    const swap = this.front;
    this.front = this.back;
    this.back = swap;
    this.lastColor = this.front.texture;
    return this.front;
  }

  dispose() {
    this.reset();
    this.front.dispose();
    this.back.dispose();
    this.quad.material.dispose();
    this.quad.dispose();
  }
}
