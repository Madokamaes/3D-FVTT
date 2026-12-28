import { measureAttackDistance, spatialRangeApplies } from "./continuous-range.js";

const installed = new WeakMap();
const moduleId = "fvtt-browser-3d";
const extendedAffects = new Set(["willing", "creatureOrObject", "object", "any", "space"]);
const midiModule = game => game?.modules?.get?.("midi-qol");
const report = (mode, libWrapper, warnings = []) => ({ mode, libWrapper, warnings });

export function getMidiRangeHealth({ game } = {}) {
  const mod = midiModule(game);
  if (!mod?.active) return report("inactive", false);
  const api = mod.api ?? globalThis.MidiQOL;
  if (!api) return report("inactive", false, ["旧版兼容模式缺少 Midi 射程 API"]);
  return installed.get(api)?.health ?? (typeof api.fvtt3dCheckRange === "function"
    ? report("legacy-patch", false, ["旧补丁可独立执行射程判断"])
    : report("inactive", false, ["三维射程适配器尚未安装"]));
}

export function installMidiRangeAdapter({ game, canvas, libWrapper = globalThis.libWrapper,
  hooks = globalThis.Hooks, getScene = () => canvas?.scene, settleMovement, continuousRange } = {}) {
  const mod = midiModule(game), midi = mod?.api ?? globalThis.MidiQOL;
  if (!mod?.active || !midi || typeof midi.checkActivityRange !== "function" || !hooks?.on || !hooks?.off) {
    return { health: report("inactive", false, ["缺少 Midi 射程 API 或工作流 Hook"]), dispose() {} };
  }
  if (installed.has(midi)) return installed.get(midi);
  const legacy = typeof midi.fvtt3dCheckRange === "function";
  const health = report(legacy ? "legacy-patch" : "adapter", false,
    [legacy ? "已检测到旧补丁；停用射程或使用远距劣势时保留 Midi 原生路径" : "Midi 内部原生检查可先行拒绝目标"]);
  const cleanup = [];
  const applies = a => continuousRange?.applies ? continuousRange.applies(a) : spatialRangeApplies(a, getScene());
  const measure = (a, from, to) => continuousRange?.measure
    ? continuousRange.measure(a, from, to) : measureAttackDistance(a, from, to, getScene());
  const rule = () => {
    const settings = midi.currentConfigSettings ?? midi.configSettings?.() ?? game.settings?.get?.("midi-qol", "ConfigSettings");
    return settings?.toggleOptionalRules ? "none" : settings?.optionalRules?.checkRange;
  };
  // 0.61.2's legacy patch consults our public API from its lexical helpers.
  // Decline its forced range checks when they contradict the effective GM rule.
  const legacyGeometry = { measure, applies(activity) {
    const mode = rule();
    return Boolean(mode && mode !== "none" && (!legacy || mode !== "longdisadv") && applies(activity));
  } };
  const publicApi = game.modules.get(moduleId)?.api;
  if (legacy && publicApi?.continuousRange) {
    const previous = publicApi.continuousRange;
    try {
      publicApi.continuousRange = legacyGeometry;
      cleanup.push(() => { if (publicApi.continuousRange === legacyGeometry) publicApi.continuousRange = previous; });
    } catch { health.warnings.push("本模组射程 API 只读，旧补丁可能独立判断"); }
  }
  const placeable = ref => typeof ref === "string"
    ? canvas?.tokens?.get?.(ref) ?? globalThis.fromUuidSync?.(ref)?.object : ref?.object ?? ref;
  // Stock Midi calls lexical helpers internally. Preserve its walls, conditions,
  // bonuses, unit conversion and alternate attacker checks, target by target.
  const nativeRange = midi.checkActivityRange.bind(midi);
  const failed = reason => ({ result: "fail", reason });
  function checkRange(activity, attacker, targets, showWarning = false, delegate = nativeRange) {
    const mode = rule(), list = Array.from(targets ?? []);
    if (mode === "none") return { result: "normal" };
    if (!mode || !applies(activity)) return delegate(activity, attacker, list, showWarning);
    // Stock 13.x skips range bonuses, conditions and walls for the newer
    // non-attack target categories. Normalize only its target-type gate on a
    // read-only facade. Methods and getters retain the native Activity receiver.
    let nativeActivity = activity;
    if (extendedAffects.has(activity.target?.affects?.type)) {
      const target = Object.create(activity.target, { affects: { value: { type: "creature" } } });
      nativeActivity = new Proxy({}, { get(_, key) {
        if (key === "target") return target;
        const value = activity[key];
        return typeof value === "function" ? value.bind(activity) : value;
      } });
    }
    let result = { result: "normal", attackingToken: attacker };
    for (const target of list) {
      if (target === attacker) continue;
      const native = delegate(nativeActivity, attacker, [target], false);
      if (!native || native.result === "fail") return native ?? failed("原生射程检查失败");
      const source = native.attackingToken ?? attacker;
      const distance = measure(activity, placeable(source), placeable(target))?.distance;
      if (!Number.isFinite(distance) || distance < 0) return failed("无法确认棋子的三维位置");
      const limits = activity.range ?? {};
      const range = native.range ?? (limits.units === "touch" ? getScene().grid.distance : limits.value ?? limits.reach);
      if (!Number.isFinite(range) || (native.range == null && !range && !limits.long)) continue;
      const long = native.longRange ?? limits.long ?? 0;
      const beyond = distance > (long || range);
      if (beyond && !(mode === "longdisadv" && ["rwak", "rsak"].includes(activity.actionType))) return failed("目标超出三维射程");
      if (native.result === "dis" || distance > range) result = { ...native, result: "dis" };
      else if (result.result !== "dis") result = native;
    }
    return result;
  }
  function wrap(name, fn) {
    if (typeof midi[name] !== "function") return;
    const path = "MidiQOL." + name;
    if (game.modules.get("lib-wrapper")?.active && libWrapper?.register && midi === globalThis.MidiQOL) {
      try {
        libWrapper.register(moduleId, path, fn, "MIXED");
        cleanup.push(() => libWrapper.unregister(moduleId, path));
        health.libWrapper = true;
        return;
      } catch { health.warnings.push("libWrapper 无法包装 " + name); }
    }
    const original = midi[name];
    const wrapper = function(...args) { return fn.call(this, original.bind(this), ...args); };
    try { midi[name] = wrapper; }
    catch { health.warnings.push("公开方法不可写 " + name); return; }
    cleanup.push(() => { if (midi[name] === wrapper) midi[name] = original; });
  }
  // Public distance helpers are also called for flanking, auras and nearby
  // allies. Use 3D only for callers supplying the activity being measured.
  wrap("computeDistance", (next, a, b, options) => {
    const native = next(a, b, options);
    if (!Number.isFinite(native) || native < 0 || !options?.activity || !applies(options.activity) || !rule() || rule() === "none") return native;
    return measure(options.activity, a, b)?.distance ?? -1;
  });
  wrap("checkDistance", (next, a, b, limit, options) => {
    if (!options?.activity || !applies(options.activity) || !rule() || rule() === "none") return next(a, b, limit, options);
    return next(a, b, limit, options) && (measure(options.activity, a, b)?.distance ?? Infinity) <= limit;
  });
  wrap("checkActivityRange", (next, activity, attacker, targets, warn) =>
    applies(activity) ? checkRange(activity, attacker, targets, warn, next) : next(activity, attacker, targets, warn));
  async function validate(payload, beforePicking = false) {
    const workflow = payload?.workflow ?? payload;
    if (!workflow?.token) return;
    if (!beforePicking && (!applies(workflow.activity) || !rule() || rule() === "none")) return;
    try {
      await settleMovement?.(workflow.token.document);
      if (beforePicking || !workflow.targets?.size) return;
      const result = checkRange(workflow.activity, workflow.token, workflow.targets);
      if (result.result === "fail") { globalThis.ui?.notifications?.warn(result.reason ?? "目标超出射程或受到遮挡"); return false; }
      if (result.result === "dis") workflow.longRangeAttack = true;
    } catch { return false; }
  }
  for (const name of ["midi-qol.preTargetingV2", "midi-qol.preItemRollV2", "midi-qol.preAttackRoll"]) {
    const id = hooks.on(name, payload => validate(payload, name.endsWith("preTargetingV2")));
    cleanup.push(() => hooks.off(name, id));
  }
  const adapter = { health, checkRange, continuousRange: legacyGeometry, dispose() {
    for (const remove of cleanup.splice(0).reverse()) remove();
    if (installed.get(midi) === adapter) installed.delete(midi);
  } };
  installed.set(midi, adapter);
  return adapter;
}
