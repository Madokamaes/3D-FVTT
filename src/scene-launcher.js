const TOOL = "fvtt3d-toggle";
const LABELS = {
  closed: "打开三维视图",
  opening: "取消打开三维视图",
  open: "关闭三维视图",
  native: "返回三维视图"
};

/** Register once at init, before Foundry prepares its first SceneControls.
 * The native button runs a command without selecting another canvas tool. */
export function installSceneLauncher({ hooks, doc, getState, activate }) {
  let ready = false, app, button, fallback;
  const Observer = doc.defaultView?.MutationObserver;
  const observer = Observer && new Observer(() => sync());

  function change(_event, active) {
    if (!ready || active === false) return;
    activate();
    sync();
  }

  hooks.on("getSceneControlButtons", controls => {
    const tools = controls?.tokens?.tools;
    if (!tools || tools[TOOL]) return;
    tools[TOOL] = {
      name: TOOL, title: "三维视图", icon: "fa-solid fa-cube", button: true,
      order: Math.max(0, ...Object.values(tools).map(tool => Number.isFinite(tool.order) ? tool.order : 0)) + 1,
      onChange: change
    };
  });

  function createFallback() {
    const node = doc.createElement("button");
    node.type = "button";
    node.className = "fvtt3d-launcher-fallback ui-control icon fa-solid fa-cube";
    node.textContent = "三维视图";
    node.onclick = change;
    doc.body.append(node);
    return node;
  }

  function sync() {
    if (!ready) return;
    const palette = doc.querySelector?.("#scene-controls");
    const native = palette?.querySelector(`button[data-tool="${TOOL}"]`);
    // A different active layer intentionally omits the token tools. Don't
    // place an extra floating button over each of the other native palettes.
    const otherLayer = palette && app?.controls?.tokens?.tools?.[TOOL] && app.control?.name !== "tokens";
    if (native || otherLayer) {
      if (fallback) {
        fallback.onclick = null;
        fallback.remove();
        fallback = null;
      }
    } else if (!fallback || fallback.isConnected === false) {
      fallback = createFallback();
    }
    const current = native || fallback;
    if (button !== current) {
      observer?.disconnect();
      button?.removeAttribute("id");
      button = current;
      if (button) {
        button.id = TOOL;
        // Native point placement releases and restores the board without
        // closing its controller. Foundry also rewrites aria-pressed when
        // another token tool is selected, without necessarily re-rendering.
        observer?.observe(doc.body, { attributes: true, attributeFilter: ["class"] });
        observer?.observe(button, { attributes: true, attributeFilter: ["aria-pressed"] });
      }
    }
    if (!button) return;
    const state = getState();
    const label = LABELS[state];
    const expanded = String(state === "open");
    button.title = label;
    button.setAttribute("aria-label", label);
    button.setAttribute("data-tooltip", label);
    button.setAttribute("aria-expanded", expanded);
    if (button.getAttribute?.("aria-pressed") !== expanded) button.setAttribute("aria-pressed", expanded);
    return button;
  }

  hooks.on("renderSceneControls", controls => { app = controls; sync(); });
  hooks.on("canvasReady", () => { sync(); });
  return {
    start() { ready = true; sync(); },
    sync
  };
}
