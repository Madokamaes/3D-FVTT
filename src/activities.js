// Only the acting user's owned Actor is projected. No formulas, descriptions,
// full documents or executable macros are copied into the view.
const labels = { attack: "攻击", save: "豁免", damage: "伤害", heal: "治疗", utility: "能力", check: "检定", cast: "施法", summon: "召唤", enchant: "附魔" };
export function projectActivities(actor) {
  const result = [];
  for (const item of actor?.items?.values?.() ?? []) {
    for (const activity of item.system?.activities?.values?.() ?? []) {
      if (!activity.id || activity.canUse !== true || activity.visible === false || typeof activity.use !== "function") continue;
      result.push({ itemId: item.id, activityId: activity.id,
        name: String(item.name ?? "物品"), activityName: String(activity.name ?? ""),
        kind: item.type === "spell" ? "法术" : labels[activity.type] ?? "能力" });
    }
  }
  return result;
}
