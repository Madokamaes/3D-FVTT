/** Foundry renders its controls with the icon on the focusable element. */
export function boardTool(doc, name, glyph, label, { className = "", tag = "button", onClick } = {}) {
  const node = doc.createElement(tag);
  if (tag === "button") node.type = "button";
  node.className = ("ui-control icon fa-solid fvtt3d-tool " + className).trim();
  node.dataset.boardTool = name;
  updateTool(node, label, glyph);
  if (onClick) node.onclick = onClick;
  return node;
}

/** Window and HUD bindings also accept plain, externally supplied buttons. */
export function updateTool(node, label, glyph) {
  if (!node?.dataset?.boardTool) {
    if (node && node.textContent !== label) node.textContent = label;
    return;
  }
  if (glyph && node.dataset.glyph !== glyph) {
    if (node.dataset.glyph) node.classList.remove(node.dataset.glyph);
    node.dataset.glyph = glyph;
    node.classList.add(glyph);
  }
  if (node.title !== label) node.title = label;
  if (node.getAttribute("aria-label") !== label) node.setAttribute("aria-label", label);
}
