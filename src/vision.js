// Read the current client's native vision and exploration. No polygons, LOS
// rules, document writes, exploration accumulation, or sockets of our own.
const F = "fvtt-browser-3d";
const numeric = (v, fallback) => Number.isFinite(v) ? v : fallback;
export const blockedVision = (reason = "等待原生视野初始化") => ({ mode: "blocked", ready: false, reason });

export function visionPolicy({ game, canvas, gmVisionPreview = false }) {
  if (!canvas?.ready || !canvas.scene || !game?.user || game.socket?.connected === false) return blockedVision();
  const gm = game.user.isGM === true;
  if (canvas.scene.tokenVision === false) return { mode: "off", ready: true, canPreview: false };
  if (gm && !gmVisionPreview) return { mode: "full", ready: true, canPreview: canvas.scene.tokenVision === true };
  if (canvas.scene.tokenVision !== true || canvas.visibility?.initialized !== true
    || typeof canvas.visibility.testVisibility !== "function") return blockedVision();
  return { mode: "masked", ready: true, canPreview: gm, preview: gm,
    exploration: canvas.scene.fog?.exploration === true && !gm && typeof canvas.fog?.isPointExplored === "function" };
}

function hasSources(canvas) {
  const sources = canvas.effects?.visionSources;
  return typeof sources?.some === "function" && sources.some(s => s.active === true && !s.isPreview);
}

// The native public test has a GM fallback when there is no source. Reject
// that fallback for the GM's character-view preview. Never pass object: this
// would invoke token-only detection modes and mutate its detectionFilter.
export function nativeTerrainVisible(canvas, point) {
  return hasSources(canvas) && canvas.visibility.testVisibility(point, { tolerance: 0, object: null }) === true;
}

function* sampleVision(ctx, { maxSide = 64 } = {}) {
  const policy = visionPolicy(ctx);
  if (policy.mode !== "masked") return policy;
  const { canvas } = ctx, scene = canvas.scene, dims = canvas.dimensions ?? {};
  const size = Math.max(1, numeric(scene.grid?.size, 100));
  const sx = numeric(dims.sceneX, 0), sy = numeric(dims.sceneY, 0);
  const sw = Math.max(1, numeric(dims.sceneWidth, numeric(scene.width, 2000)));
  const sh = Math.max(1, numeric(dims.sceneHeight, numeric(scene.height, 2000)));
  const longest = Math.max(sw, sh), limit = Math.max(8, Math.min(96, Math.floor(maxSide)));
  const scale = Math.min(8 / size, limit / longest);
  const width = Math.max(1, Math.ceil(sw * scale)), height = Math.max(1, Math.ceil(sh * scale));
  const elevation = numeric(scene.flags?.[F]?.groundElevation, 0);
  const current = new Uint8Array((width + 1) * (height + 1));
  const explored = new Uint8Array(current.length);
  const pixels = new Uint8Array(width * height * 4);
  const active = hasSources(canvas);
  const probe = (x, y) => {
    const p = { x: sx + x * sw / width, y: sy + y * sh / height, elevation };
    const visible = active && canvas.visibility.testVisibility(p, { tolerance: 0, object: null }) === true;
    return [visible, visible || (policy.exploration && canvas.fog.isPointExplored(p) === true)];
  };
  try {
    // A texel requires its centre AND all four corners. Nearest sampling and
    // an inward boundary bias avoid smoothing unknown rooms into view.
    for (let y = 0; y <= height; y++) for (let x = 0; x <= width; x++) {
      const i = y * (width + 1) + x, [v, e] = probe(x, y);
      current[i] = v; explored[i] = e;
      if ((i & 15) === 15) yield;
    }
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = y * (width + 1) + x, j = (y * width + x) * 4;
      const [v, e] = probe(x + .5, y + .5);
      pixels[j] = v && current[i] && current[i + 1] && current[i + width + 1] && current[i + width + 2] ? 255 : 0;
      pixels[j + 1] = e && explored[i] && explored[i + 1] && explored[i + width + 1] && explored[i + width + 2] ? 255 : 0;
      pixels[j + 3] = 255;
      if ((j & 63) === 60) yield;
    }
  } catch { return blockedVision("原生视野读取失败，已遮蔽场景"); }
  return { ...policy, width, height, pixels, bounds: [sw / size, sh / size],
    reason: !active ? (policy.preview ? "请选中一枚启用视力的棋子" : "当前没有可用的人物视野") :
      policy.exploration ? "亮：当前视野 · 暗：已探索 · 黑：未探索" : "仅显示当前人物视野" };
}

export function projectVision(ctx, options) {
  const sampler = sampleVision(ctx, options);
  let step;
  do { step = sampler.next(); } while (!step.done);
  return step.value;
}

// A pending mask carries a continuation so the controller can spend its next
// frame sampling, without projecting every actor and rebuilding the whole HUD.
export function createVisionReader({ now = () => performance.now(), maxSide = 64, budgetMs = 4 } = {}) {
  let key, last, waiting, sampler, at = -Infinity, dirty = true, urgent = true;
  const black = new Uint8Array([0, 0, 0, 255]);
  return {
    invalidate(critical = true) {
      dirty = true;
      if (critical) { urgent = true; sampler = null; }
    },
    clear() { key = last = waiting = sampler = undefined; at = -Infinity; dirty = urgent = true; },
    read(ctx) {
      const policy = visionPolicy(ctx), scene = ctx.canvas?.scene, d = ctx.canvas?.dimensions;
      const nextKey = JSON.stringify([ctx.game?.world?.id, scene?.id, ctx.game?.user?.id, ctx.game?.user?.role,
        policy, d?.sceneX, d?.sceneY, d?.sceneWidth ?? scene?.width, d?.sceneHeight ?? scene?.height,
        scene?.grid?.size, scene?.flags?.[F]?.groundElevation]);
      if (urgent || key !== nextKey) {
        key = nextKey; waiting = sampler = null; urgent = dirty = false; at = now();
        if (policy.mode !== "masked") return last = policy;
        // Publish no old sight/exploration while a revoked source or closed door
        // is being resampled. Keep the board's masked material binding intact.
        last = { ...policy, width: 1, height: 1, pixels: black, withdrawing: true,
          reason: "正在更新人物视野" };
        sampler = sampleVision(ctx, { maxSide });
      }
      if (!dirty && !sampler) return last;
      waiting ??= { ...last, sampling: true, advance: () => this.read(ctx) };
      if (!sampler) {
        if (now() - at < 125) return waiting;
        sampler = sampleVision(ctx, { maxSide });
        dirty = false;
      }
      const start = now();
      let step;
      do { step = sampler.next(); } while (!step.done && now() - start < budgetMs);
      if (!step.done) return waiting;
      waiting = sampler = null; at = now(); last = step.value;
      return dirty ? (waiting = { ...last, sampling: true, advance: () => this.read(ctx) }) : last;
    }
  };
}
