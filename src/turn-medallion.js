const fmt = value => String(Number(value.toFixed(2)));
const percent = (amount, speed) => `${Math.min(1, amount / speed) * 100}%`;

/** Compact combat controls. Only the view can advance the native combat. */
export function createTurnMedallion(stage, { onEndTurn, onRecenter } = {}) {
  const doc = stage.ownerDocument;
  const root = doc.createElement("aside");
  root.className = "fvtt3d-turn-medallion";
  root.setAttribute("aria-label", "战斗回合与剩余移动力");
  root.hidden = true;

  const readout = doc.createElement("div");
  readout.className = "fvtt3d-medallion-readout";
  readout.setAttribute("role", "status");
  readout.hidden = true;

  let disposed = false;
  const makeButton = (cls, action) => {
    const button = doc.createElement("button");
    button.className = `ui-control icon fa-solid ${cls}`;
    button.type = "button";
    button.onclick = event => {
      event.stopPropagation();
      if (disposed || root.hidden || button.disabled) return;
      // A second click may arrive after a fast GM turn change.
      if (button === end && event.detail > 1) return;
      action?.();
    };
    button.onkeydown = event => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.stopPropagation();
      if (button === end && event.repeat) event.preventDefault();
    };
    return button;
  };
  const center = makeButton("fvtt3d-orb-center fa-crosshairs", onRecenter);
  center.hidden = typeof onRecenter !== "function";
  center.dataset.tooltip = center.title = "镜头回中";
  center.setAttribute("aria-label", center.title);
  const end = makeButton("fvtt3d-medallion-end-turn", onEndTurn);
  end.disabled = true;
  const label = doc.createElement("span");
  label.className = "fvtt3d-medallion-label";
  const name = doc.createElement("span");
  name.className = "fvtt3d-medallion-sub";
  const caption = doc.createElement("span");
  caption.className = "fvtt3d-medallion-caption";
  caption.append(label, name);
  end.append(caption);
  root.append(readout, center, end);
  stage.append(root);

  let lastSig;
  function update(snapshot, { budget = null, previewCost = 0, ending = false } = {}) {
    if (disposed) return;
    const inCombat = Boolean(snapshot?.key && snapshot?.combat && Number.isFinite(snapshot.round));
    root.hidden = !inCombat;
    stage.classList.toggle("fvtt3d-medallion-visible", inCombat);
    const canEnd = inCombat && snapshot.combat.canEndTurn === true && typeof onEndTurn === "function";
    const active = inCombat && snapshot.tokens?.find(t => t.active === true);
    const activeName = active ? active.publicName || active.name || "战斗单位" : "";
    const hasBudget = inCombat && (budget?.owner === true || budget?.gm === true)
      && Number.isFinite(budget.speed) && budget.speed > 0 && Number.isFinite(budget.remaining);
    const speed = hasBudget ? budget.speed : 0;
    const remaining = hasBudget ? Math.max(0, budget.remaining) : 0;
    const preview = hasBudget && Number.isFinite(previewCost) ? Math.max(0, Math.min(remaining, previewCost)) : 0;
    const tier = !hasBudget ? "none"
      : budget.tier ?? (budget.usedCost <= speed ? "normal" : budget.usedCost <= 2 * speed ? "double" : "triple");
    const units = hasBudget ? (budget.units ?? "ft") : "";

    // The GM may be inspecting a different token from the active combatant.
    const selected = hasBudget && budget.tokenKey && budget.tokenKey !== active?.key;
    const ownerName = hasBudget ? budget.tokenName || "所选棋子" : "";
    const sig = JSON.stringify([inCombat, canEnd, ending, activeName, selected, ownerName, speed, remaining, preview, tier, units]);
    if (sig === lastSig) return;
    lastSig = sig;
    end.disabled = !canEnd || ending;
    end.classList.toggle("fa-forward-step", !end.disabled);
    end.classList.toggle("fa-hourglass-half", end.disabled);
    name.textContent = activeName;
    name.hidden = !activeName;
    if (inCombat) {
      end.dataset.tooltip = label.textContent = ending ? "提交中…" : canEnd ? "结束回合" : "等待回合";
      end.title = canEnd
        ? (activeName ? `结束 ${activeName} 的回合` : "结束当前回合")
        : (activeName ? `等待 ${activeName} 行动` : "等待当前回合结束");
      if (canEnd && !selected && remaining > 0) end.title += `，尚余 ${fmt(remaining)} ${units}`.trimEnd();
      end.setAttribute("aria-label", ending ? "提交中…" : end.title);
    } else {
      label.textContent = "";
      end.removeAttribute("title");
      end.removeAttribute("aria-label");
      end.removeAttribute("data-tooltip");
    }

    // Clear all projected values when the scene, combat or permission is lost.
    root.dataset.tier = tier;
    readout.hidden = !hasBudget;
    if (!hasBudget) {
      readout.textContent = "";
      readout.removeAttribute("title");
      readout.removeAttribute("aria-label");
      readout.style.removeProperty("--remaining");
      readout.style.removeProperty("--after-move");
      return;
    }
    const after = remaining - preview;
    readout.textContent = [
      selected && Array.from(ownerName).slice(0, 7).join(""), fmt(remaining),
      preview > 0 && `→ ${fmt(after)}`, "/", fmt(speed), units
    ].filter(Boolean).join(" ");
    readout.title = `${ownerName}的移动力`;
    readout.setAttribute("aria-label", `${readout.title}，剩余 ${fmt(remaining)} / ${fmt(speed)} ${units}`
      + (preview ? `，预览后剩余 ${fmt(after)} ${units}` : ""));
    readout.style.setProperty("--remaining", percent(remaining, speed));
    readout.style.setProperty("--after-move", percent(after, speed));
  }

  return {
    element: root,
    update,
    dispose() {
      if (disposed) return;
      update(null);
      disposed = true;
      end.onclick = end.onkeydown = center.onclick = center.onkeydown = null;
      root.remove();
    }
  };
}
