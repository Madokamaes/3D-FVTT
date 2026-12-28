export function contactPadding(doc,grid) {
  const flags=doc.flags?.["fvtt-browser-3d"];
  const width=flags?.model?.src || flags?.modelId ? 1.2 : 1;
  // Keep an absolute bound per side even for a scaled multi-cell creature.
  return Math.min(.5, (width-1)*Math.min(doc._source?.width??doc.width,doc._source?.height??doc.height)/2)*grid.distance;
}

export function pointDistance(a, b, grid) {
  if (!(grid?.size > 0 && grid.distance > 0)) return NaN;
  const scale = grid.distance/grid.size;
  return Math.hypot((a.x-b.x)*scale,(a.y-b.y)*scale,a.elevation-b.elevation);
}

// Scene units throughout.
export function spatialRangeApplies(activity, scene) {
  return [0, 1].includes(scene?.grid?.type) && !activity?.target?.template?.type
    && activity?.target?.affects?.type !== 'self'
    && (['mwak', 'msak', 'rwak', 'rsak'].includes(activity?.actionType)
      || activity?.range?.units === 'touch'
      || ['creature', 'ally', 'enemy', 'willing', 'creatureOrObject', 'object', 'any', 'space'].includes(activity?.target?.affects?.type));
}

function bounds(token, scene) {
  const doc = token?.document;
  if (!doc || doc.parent !== scene) return null;
  const p = doc._source ?? doc, grid = scene.grid;
  const { x, y, width, height, elevation } = p;
  if (![x, y, width, height, elevation, grid.size, grid.distance].every(Number.isFinite)
    || Math.min(width, height, grid.size, grid.distance) <= 0) return null;
  const bodyHeight = Number.isFinite(token.losHeight) && token.losHeight > doc.elevation
    ? token.losHeight - doc.elevation : Math.max(width, height) * grid.distance;
  return { x: x + width * grid.size / 2, y: y + height * grid.size / 2, elevation,
    top: elevation + bodyHeight, width: width * grid.distance, depth: height * grid.distance };
}

export function measureAttackDistance(activity, attacker, target, scene) {
  const a = bounds(attacker, scene), b = bounds(target, scene);
  if (!a || !b) return null;
  const scale = scene.grid.distance / scene.grid.size;
  // Use the closest points of the two occupied prisms in all three axes.
  // An adjacent target consumes one grid interval. Only melee/touch gets a
  // small contact tolerance; ranged attacks retain the exact surface gap.
  const dx = Math.max(0, Math.abs(a.x - b.x) * scale - (a.width + b.width) / 2);
  const dy = Math.max(0, Math.abs(a.y - b.y) * scale - (a.depth + b.depth) / 2);
  const dz = Math.max(0, a.elevation - b.top, b.elevation - a.top);
  const gap = Math.hypot(dx, dy, dz);
  const padding=contactPadding(attacker.document,scene.grid)+contactPadding(target.document,scene.grid);
  const contact=Math.hypot(Math.max(0,dx-padding),Math.max(0,dy-padding),dz);
  const thrown = activity.item?.system?.properties?.has?.('thr')
    || activity.item?.labels?.properties?.some?.(p => p.abbr === 'thr');
  const thrownAtRange = thrown && perimeterDistance(contact, scene.grid) > (activity.range?.reach ?? scene.grid.distance);
  const melee = !thrownAtRange && (['mwak', 'msak'].includes(activity.actionType) || activity.range?.units === 'touch');
  return { distance: perimeterDistance(melee?contact:gap, scene.grid, melee), origin: a, dest: b, padding };
}

export const MELEE_TOUCH_TOLERANCE = 0.5;
export function perimeterDistance(gap, grid, melee = true) {
  const tolerance = /^(ft|feet|foot|英尺|尺)$/i.test(grid.units)
    ? MELEE_TOUCH_TOLERANCE : grid.distance * 0.1;
  return grid.distance + Math.max(0, gap - (melee ? tolerance : 0));
}

const selectors = new WeakSet();
export function installSelectorDistance(manager, getScene, getRange) {
  if (!manager || selectors.has(manager) || typeof manager.validateTarget !== 'function') return;
  const original = manager.validateTarget;
  manager.validateTarget = function(target) {
    const activities=this.item?.system?.activities, activity=this.activity ?? (activities?.size===1 ? activities.values().next().value : null);
    const adapter = getRange();
    const check = adapter?.checkRange ?? adapter?.fvtt3dCheckRange;
    if (!check || !spatialRangeApplies(activity,getScene()) || !this._isRangeCheckingEnabled?.()) return original.call(this,target);
    // Keep native visibility and creature type validation. Suppress only this
    // synchronous invocation's planar range check, without mutating HUD settings.
    const range=check(activity,this.sourceToken,[target],false);
    if (!range) return original.call(this,target);
    const local=Object.create(this);
    local._isRangeCheckingEnabled=()=>false;
    const result=original.call(local,target);
    if (!result.valid) return result;
    return range.result==='fail' ? {valid:false,reason:'目标超出射程或受到遮挡'} : result;
  };
  selectors.add(manager);
}
