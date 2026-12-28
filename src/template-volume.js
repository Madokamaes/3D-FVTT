import { areaRayWidth, displayVolume, solidInterval, spellBody, spellVolume, volumeContact, zonePoint } from './spell-volume.js';

// Geometric targeting uses scene grid units, with Y vertical (as in Three).
// Profiles identify native activity shapes; a generic circle is not a sphere.
// Version 1 house rule: sphere = upper hemisphere + a radius-deep lower cylinder;
// cone = the upper half of a horizontal cone, cut through its axis.
// Directional solids retain that grounded shape at zero pitch and rotate it
// about the explicitly positioned native anchor when aimed up or down.
export const VOLUME_FLAG = 'fvtt-browser-3d';
const finite = value => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 1e6;
const positive = value => finite(value) && value > 0;
const EPS = 1e-7;
export const directionalVolume = kind => ['cone', 'line', 'cube'].includes(kind);
const kinds = new Set(['sphere', 'cylinder', 'cube', 'cone', 'line']);

// v2 persistent areas use a native circle or a ray. Ignore malformed
// tags and edits to the dimensions rather than settling a different volume.
export function areaPoint(doc,grid) {
  const tag = doc?.flags?.[VOLUME_FLAG]?.volume, shape = tag?.shape;
  if (tag?.version!==2 || !shape || !['sphere','cylinder','cube','line'].includes(shape.kind)
    || ![doc.x,doc.y,doc.distance,doc.direction,doc.elevation,tag.pitch].every(finite)
    || tag.pitch!==0 || shape.directed && shape.kind!=='line' || shape.size!==doc.distance
    || (shape.kind==='line' ? doc.t!=='ray' || !positive(shape.width) || doc.width!==areaRayWidth(shape) ||
        !(shape.wall && shape.centered && positive(shape.depth) || shape.directed && shape.self && !shape.centered)
      : shape.kind==='cube' ? doc.t!=='ray' || !positive(shape.size) || doc.width!==areaRayWidth(shape) || !shape.centered : doc.t!=='circle')) return;
  return {...zonePoint(shape,doc,grid,true), elevation:doc.elevation, direction:doc.direction, pitch:tag.pitch};
}

export function activityVolumeProfile(activity, { coneType = 'round', gridTemplates = false } = {}) {
  const kind = activity?.target?.template?.type;
  if (!kinds.has(kind) || gridTemplates) return null;
  if (kind === 'cone' && !['flat', 'round'].includes(coneType)) return null;
  return { version: 1, kind, ...(kind === 'cone' ? { coneType } : {}) };
}

// Native aiming and the optional workflow adapter share the v1 geometry.
// V2 areas use the combat ledger and never drive native user targets.
export function templateVolume(object, frame = {}) {
  const d=object?.document, profile=d?.flags?.[VOLUME_FLAG]?.volume;
  if (profile?.version === 2) {
    const {sceneX=0,sceneY=0,size=100,distance=5,baseElevation=0}=frame;
    const point = areaPoint(d,{size,distance});
    const v = point && spellVolume(profile.shape,point,{size,distance});
    if (v && profile.shape.panels && /^[01]{10}$/.test(profile.panels)) v.panels=profile.panels;
    return v && [sceneX,sceneY,baseElevation].every(finite)
      ? displayVolume(v,{size,distance,sceneX,sceneY,baseElevation}) : null;
  }
  return nativeTemplateVolume(object,frame);
}

export function nativeTemplateVolume(object, { sceneX = 0, sceneY = 0, size = 100, distance = 5, baseElevation = 0 } = {}) {
  const d = object?.document, profile = d?.flags?.[VOLUME_FLAG]?.volume;
  if (profile?.version !== 1 || !kinds.has(profile.kind) || profile.invalidOrigin === true
    || ![d.x, d.y, d.elevation, sceneX, sceneY, baseElevation].every(finite)
    || !positive(size) || !positive(distance) || !positive(d.distance)) return null;
  if (profile.pitch !== undefined && (!finite(profile.pitch) || Math.abs(profile.pitch) > 90)) return null;
  if (profile.anchorElevation !== undefined && !finite(profile.anchorElevation)) return null;
  if (profile.unified===true) {
    // The native system owns the document. Reconstruct the same solid used
    // by the aiming guide, including the half-side offset of a centred cube.
    const shape=profile.shape, kind=profile.kind;
    if (shape?.kind!==kind || !finite(d.direction) || !finite(profile.pitch)
      || shape.size!==d.distance || shape.centered && kind!=='cube' ||
      (kind==='cone'?d.t!=='cone':kind==='line'||kind==='cube'
        ? d.t!=='ray' || d.width!==(kind==='cube'?shape.size:shape.width) : d.t!=='circle')) return null;
    const grid={size,distance};
    const v=spellVolume(shape,{...zonePoint(shape,d,grid,true),elevation:d.elevation,direction:d.direction,pitch:profile.pitch},grid);
    return v && displayVolume(v,{size,distance,sceneX,sceneY,baseElevation});
  }
  const pitch = directionalVolume(profile.kind) ? (profile.pitch ?? 0) * Math.PI / 180 : 0;
  const orientation = pitch ? { pitch, direction: d.direction * Math.PI / 180 } : {};
  if (pitch && !finite(d.direction)) return null;
  const kind = profile.kind, origin = [(d.x - sceneX) / size, (d.elevation - baseElevation) / distance, (d.y - sceneY) / size];
  const length = d.distance / distance;
  if (!origin.every(finite) || !positive(length)) return null;
  if (['sphere', 'cylinder'].includes(kind)) {
    if (d.t !== 'circle') return null;
    if (kind === 'sphere') return { kind, origin, radius: length };
    const height = d.flags?.dnd5e?.dimensions?.height;
    return positive(height) && positive(height / distance) ? { kind, origin, radius: length, height: height / distance } : null;
  }
  if (kind === 'cone') {
    if (d.t !== 'cone' || !finite(d.direction) || !positive(d.angle) || d.angle >= 180
      || !['flat', 'round'].includes(profile.coneType)) return null;
    return { kind, origin, length, direction: d.direction * Math.PI / 180, angle: d.angle * Math.PI / 180,
      coneType: profile.coneType, ...orientation };
  }
  if (!['rect', 'ray'].includes(d.t) || (kind === 'line' && d.t !== 'ray') || !positive(d.width)) return null;
  // Native creation can resolve before the first _refreshShape frame.
  // Use Foundry's own document-based shape calculation during that gap.
  const s = object.shape ?? object._computeShape?.();
  let points;
  if (Array.isArray(s?.points) && s.points.length >= 6 && s.points.length <= 128 && s.points.length % 2 === 0)
    points = Array.from({ length: s.points.length / 2 }, (_, i) => [s.points[2 * i], s.points[2 * i + 1]]);
  else if (s && [s.x, s.y, s.width, s.height].every(finite) && s.width > 0 && s.height > 0)
    points = [[s.x, s.y], [s.x + s.width, s.y], [s.x + s.width, s.y + s.height], [s.x, s.y + s.height]];
  if (!points?.flat().every(finite) || !positive(d.width / distance)) return null;
  points = points.map(([x, z]) => [origin[0] + x / size, origin[2] + z / size]);
  if (!points.flat().every(finite)) return null;
  // A line has a square cross-section. Native cube width is its side length,
  // including rect templates whose distance is the diagonal, not the side.
  return { kind, origin, height: d.width / distance, points, ...orientation };
}

function inPolygon(points, x, z) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, az] = points[j], [bx, bz] = points[i];
    const cross = (x - ax) * (bz - az) - (z - az) * (bx - ax);
    if (Math.abs(cross) < EPS && x >= Math.min(ax, bx) - EPS && x <= Math.max(ax, bx) + EPS
      && z >= Math.min(az, bz) - EPS && z <= Math.max(az, bz) + EPS) return true;
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside;
  }
  return inside;
}

// Exact intersection with a vertical line through an occupied native grid
// centre. This avoids sampling the volume itself or using miniature meshes.
export function volumeColumnInterval(volume, x, z) {
  if (volume?.version === 2) return [x,z].every(finite) ? solidInterval(volume,[x,0,z],[0,1,0]) : null;
  return nativeColumnInterval(volume,x,z);
}

export function nativeColumnInterval(volume, x, z) {
  if (!volume || ![x, z].every(finite)) return null;
  if (volume.pitch) return pitchedColumnInterval(volume, x, z);
  const [ox, oy, oz] = volume.origin, dx = x - ox, dz = z - oz;
  if (volume.kind === 'sphere') {
    const square = volume.radius ** 2 - dx ** 2 - dz ** 2;
    return square >= -EPS ? [oy - volume.radius, oy + Math.sqrt(Math.max(0, square))] : null;
  }
  if (volume.kind === 'cylinder') return dx ** 2 + dz ** 2 < volume.radius ** 2 + EPS
    ? [oy, oy + volume.height] : null;
  if (volume.kind === 'cube' || volume.kind === 'line') return inPolygon(volume.points, x, z)
    ? [oy, oy + volume.height] : null;
  if (volume.kind !== 'cone') return null;
  const along = dx * Math.cos(volume.direction) + dz * Math.sin(volume.direction);
  const across = -dx * Math.sin(volume.direction) + dz * Math.cos(volume.direction);
  if (along < -EPS || along > volume.length + EPS) return null;
  let square = (along * Math.tan(volume.angle / 2)) ** 2 - across ** 2;
  if (volume.coneType === 'round') square = Math.min(square, volume.length ** 2 - along ** 2 - across ** 2);
  return square >= -EPS ? [oy, oy + Math.sqrt(Math.max(0, square))] : null;
}

// Test occupied grid centres against the native rules height, then check
// three points of the intersecting vertical segment through Levels.
export function tokenIntersectsVolume(volume, token, grid) {
  if (volume?.version === 2) {
    if (typeof grid.blocked!=='function') throw Error('三维遮挡接口未就绪');
    return volumeContact(volume,spellBody(token,grid),grid,grid.blocked)?.hit === true;
  }
  return nativeTokenIntersectsVolume(volume,token,grid);
}
export function nativeTokenIntersectsVolume(volume, token, { size, distance, blocked }) {
  const doc=token?.document,d=doc?._source??doc;
  const top=d?.elevation+(token?.losHeight-doc?.elevation);
  if (!d || ![d.x, d.y, d.elevation, top].every(finite) || !positive(size) || !positive(distance)
    || !positive(d.width) || !positive(d.height) || d.width > 20 || d.height > 20 || top <= d.elevation
    || typeof blocked !== 'function') throw new Error('无法取得目标的有效占格和规则高度，三维范围未结算。');
  const bottomY = d.elevation / distance, topY = top / distance;
  const firstX = Math.min(.5, d.width / 2), firstZ = Math.min(.5, d.height / 2);
  for (let x = firstX; x < d.width; x++) for (let z = firstZ; z < d.height; z++) {
    const px = d.x / size + x, pz = d.y / size + z;
    const interval = nativeColumnInterval(volume, px, pz);
    if (!interval) continue;
    const low = Math.max(bottomY, interval[0]), high = Math.min(topY, interval[1]);
    // Preserve native 2D ground coverage even at a cone's tip/rim or the
    // hemisphere's equator. A creature standing on the origin plane counts;
    // touching a ceiling from below or a different floor does not.
    const groundContact = !volume.pitch && Math.abs(bottomY - volume.origin[1]) <= EPS
      && low <= bottomY + EPS && high >= bottomY - EPS;
    if (high - low <= EPS && !groundContact) continue;
    const inset = Math.min((high - low) / 4, 1e-4);
    const heights = high - low > EPS ? [(low + high) / 2, low + inset, high - inset] : [bottomY];
    for (const y of heights) {
      const source = { x: volume.origin[0] * size, y: volume.origin[2] * size, z: volume.origin[1] * distance };
      const target = { x: px * size, y: pz * size, z: y * distance };
      // Only an explicit negative result is proof of an unobstructed ray.
      if (blocked(source, target) === false) return true;
    }
  }
  return false;
}

// Rotate an existing grounded shape about its anchor and horizontal lateral
// axis. Display and rule geometry share this transform; positive pitch rises.
export function pitchVolumePoint(volume, point, inverse = false) {
  const [ox, oy, oz] = volume.origin;
  const angle = (volume.pitch ?? 0) * (inverse ? -1 : 1);
  const c = Math.cos(volume.direction ?? 0), s = Math.sin(volume.direction ?? 0);
  const dx = point[0] - ox, dy = point[1] - oy, dz = point[2] - oz;
  const along = dx * c + dz * s, across = -dx * s + dz * c;
  const forward = along * Math.cos(angle) - dy * Math.sin(angle);
  return [ox + forward * c - across * s, oy + along * Math.sin(angle) + dy * Math.cos(angle),
    oz + forward * s + across * c];
}

function pitchedColumnInterval(volume, x, z) {
  const flat = { ...volume, pitch: 0 }, oy = volume.origin[1];
  const p = pitchVolumePoint(volume, [x, oy, z], true);
  const q = pitchVolumePoint(volume, [x, oy + 1, z], true).map((v, i) => v - p[i]);
  const roots = [];
  // Boundary intersections of a line and each plane/quadric are analytic,
  // rather than sample marching (which can miss thin or near-vertical cones).
  const polynomial = (a, b, c) => {
    if (Math.abs(a) < 1e-12) { if (Math.abs(b) > 1e-12) roots.push(-c / b); return; }
    const disc = b * b - 4 * a * c;
    if (disc < -EPS) return;
    const d = Math.sqrt(Math.max(0, disc)); roots.push((-b - d) / (2 * a), (-b + d) / (2 * a));
  };
  const linear = (a, b) => polynomial(0, b, a);
  const dx = p[0] - volume.origin[0], dz = p[2] - volume.origin[2], h = p[1] - oy;
  linear(h, q[1]);
  if (volume.kind === 'cone') {
    const c = Math.cos(volume.direction), s = Math.sin(volume.direction), t = Math.tan(volume.angle / 2);
    const a = dx * c + dz * s, da = q[0] * c + q[2] * s;
    const b = -dx * s + dz * c, db = -q[0] * s + q[2] * c;
    linear(a, da); linear(a - volume.length, da);
    polynomial(q[1] ** 2 + db ** 2 - (da * t) ** 2,
      2 * (h * q[1] + b * db - a * da * t ** 2), h ** 2 + b ** 2 - (a * t) ** 2);
    if (volume.coneType === 'round') polynomial(1, 2 * (dx * q[0] + h * q[1] + dz * q[2]),
      dx ** 2 + h ** 2 + dz ** 2 - volume.length ** 2);
  } else {
    linear(h - volume.height, q[1]);
    for (let i = 0; i < volume.points.length; i++) {
      const [ax, az] = volume.points[i], [bx, bz] = volume.points[(i + 1) % volume.points.length];
      linear((p[0] - ax) * (bz - az) - (p[2] - az) * (bx - ax), q[0] * (bz - az) - q[2] * (bx - ax));
    }
  }
  roots.sort((a, b) => a - b);
  const inside = y => {
    const interval = nativeColumnInterval(flat, p[0] + q[0] * y, p[2] + q[2] * y);
    const height = p[1] + q[1] * y;
    return interval && height >= interval[0] - EPS && height <= interval[1] + EPS;
  };
  let low = Infinity, high = -Infinity;
  for (let i = 0; i < roots.length; i++) {
    if (inside(roots[i])) { low = Math.min(low, roots[i]); high = Math.max(high, roots[i]); }
    if (i && inside((roots[i - 1] + roots[i]) / 2)) {
      low = Math.min(low, roots[i - 1]); high = Math.max(high, roots[i]);
    }
  }
  return low <= high ? [oy + low, oy + high] : null;
}
