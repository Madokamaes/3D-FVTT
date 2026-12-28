// New casts use complete convex solids in grid coordinates (Y up).
// Legacy templates are interpreted only by template-volume.js.
const EPS = 1e-8;
const finite = n => Number.isFinite(n) && Math.abs(n) <= 1e6;
const dimension = n => finite(n) && n > 0 && n <= 2000;
export const spellShapes = ['sphere', 'cone', 'cylinder', 'line', 'cube'];

export function spellVolume(shape, point, grid) {
  if (!shape || !spellShapes.includes(shape.kind) || !point || !(grid.size > 0 && grid.distance > 0)) return null;
  const { x, y, elevation, direction = 0, pitch = 0 } = point;
  const origin = [x / grid.size, elevation / grid.distance, y / grid.size];
  if (![...origin, direction, pitch].every(finite) || Math.abs(pitch) > 90 || Math.abs(direction) > 360) return null;
  const { kind, size, width, height, directed = false, centered = false } = shape;
  const v = { version: 2, kind, origin, direction: direction * Math.PI / 180, pitch: pitch * Math.PI / 180 };
  const length = size / grid.distance;
  if (!dimension(length)) return null;
  if (kind === 'sphere') {
    if (shape.ball) origin[1]+=length;
    return { ...v, radius: length };
  }
  if (kind === 'cylinder') {
    if (!dimension(height / grid.distance)) return null;
    // A whirlpool is a vertical frustum anchored at its waterline. The
    // 50-foot mouth tapers to 5 feet at the bottom, 25 feet below.
    if (shape.vortex) return {...v,startRadius:length,radius:length/10,length:height/grid.distance,pitch:-Math.PI/2};
    return { ...v, radius: length, length: height / grid.distance, pitch: directed ? v.pitch : Math.PI / 2 };
  }
  if (kind === 'cone') return { ...v, length, radius: length / 2 };
  const side = kind === 'cube' && width==null ? length : width / grid.distance;
  const thickness = shape.depth ? shape.depth/grid.distance : shape.ground ? .04 :
    kind==='cube' && height!=null ? height/grid.distance : side;
  if (shape.depth) origin[1]+=thickness/2;
  return dimension(side) && dimension(thickness) ? { ...v, length, width:side, centered, height:thickness } : null;
}

export function displayVolume(volume, frame) {
  const [x, y, z] = volume.origin;
  return { ...volume, origin: [x - frame.sceneX / frame.size, y - frame.baseElevation / frame.distance, z - frame.sceneY / frame.size] };
}

// Ten adjacent sections use coordinates along the original ray. Group
// contiguous surviving panels so a gap affects movement, sight and display
// identically without creating extra scene documents.
export function panelRuns(volume,hp,broken=false) {
  if (!Array.isArray(hp) || hp.length!==10 || hp.some(n=>!Number.isInteger(n) || n<0 || n>180)) return [];
  const out=[],unit=volume.length/10,c=Math.cos(volume.direction),s=Math.sin(volume.direction);
  for (let i=0;i<10;) {
    if ((hp[i]===0)!==broken) {i++;continue;}
    const first=i++;
    while (i<10 && (hp[i]===0)===broken) i++;
    const a=(first+i-10)*unit/2,[x,y,z]=volume.origin;
    out.push({...volume,origin:[x+a*c,y,z+a*s],length:(i-first)*unit});
  }
  return out;
}

// Express a direction or an offset in the solid's local frame. At vertical
// pitch, yaw still defines the rotation of a square cross section.
function local(v, x, y, z) {
  const c = Math.cos(v.direction), s = Math.sin(v.direction), cp = Math.cos(v.pitch), sp = Math.sin(v.pitch);
  const a = x * c + z * s;
  return [a * cp + y * sp, z * c - x * s, y * cp - a * sp];
}

// Clip a line P + t D to the solid. The same boundaries drive static targeting,
// movement through a narrow zone, and floor sections. No distance stepping.
export function solidInterval(v, p, d, lo = -Infinity, hi = Infinity) {
  const [x, y, z] = v.origin;
  const [a, b, h] = local(v, p[0] - x, p[1] - y, p[2] - z);
  const [u, w, k] = local(v, ...d);
  const clip = (start, change, min, max) => {
    if (Math.abs(change) < 1e-12) return start >= min - EPS && start <= max + EPS;
    const t = (min - start) / change, f = (max - start) / change;
    lo = Math.max(lo, Math.min(t, f));
    hi = Math.min(hi, Math.max(t, f));
    return lo <= hi + EPS;
  };
  if (v.kind !== 'sphere') {
    const start = v.centered ? -v.length / 2 : 0;
    if (!clip(a, u, start, start + v.length)) return null;
    if (v.kind === 'line' || v.kind === 'cube') {
      const r = v.width / 2;
      return clip(b, w, -r, r) && clip(h, k, -v.height/2, v.height/2) ? [lo, hi] : null;
    }
  }
  // b² + h² <= (r₀ + slope·a)². Axial clipping above restricts a cone
  // or frustum to the intended half of the double cone.
  const radius=v.kind==='cone'?0:v.startRadius??v.radius;
  const slope=v.radius===radius?0:(v.radius-radius)/v.length;
  const m = v.kind === 'sphere' ? 1 : -slope*slope;
  const A = w * w + k * k + m * u * u;
  const B = b * w + h * k + m * a * u - radius*slope*u;
  const C = b * b + h * h + m * a * a - radius*(radius+2*slope*a);
  if (Math.abs(A) < 1e-12) {
    if (Math.abs(B) < 1e-12) return C <= EPS ? [lo, hi] : null;
    if (B > 0) hi = Math.min(hi, -C / (2 * B));
    else lo = Math.max(lo, -C / (2 * B));
  } else {
    const disc = B * B - A * C;
    if (disc < -EPS) return A < 0 ? [lo, hi] : null;
    const root = Math.sqrt(Math.max(0, disc));
    // Avoid cancellation for a ray starting very close to a face.
    const q = -B - (B < 0 ? -root : root);
    const t = q / A, f = q ? C / q : t;
    const left = Math.min(t, f), right = Math.max(t, f);
    if (A > 0) { lo = Math.max(lo, left); hi = Math.min(hi, right); }
    else if (slope*u > 0) lo = Math.max(lo, right);
    else hi = Math.min(hi, left);
  }
  return lo <= hi + EPS ? [lo, hi] : null;
}

export function spellBody(token, grid) {
  const doc = token?.document, p = doc?._source ?? doc;
  const height = token?.losHeight - doc?.elevation;
  if (!p || ![p.x, p.y, p.elevation, p.width, p.height, height, grid.size, grid.distance].every(finite)
    || Math.min(p.width, p.height, height, grid.size, grid.distance) <= 0 || Math.max(p.width, p.height) > 20)
    throw Error('无法核对棋子的规则高度或占地');
  return { x: p.x + p.width * grid.size / 2, y: p.y + p.height * grid.size / 2,
    elevation: p.elevation, top: p.elevation + height, width: p.width * grid.distance, depth: p.height * grid.distance };
}

export const bodyCenter = b => ({ x: b.x, y: b.y, elevation: (b.elevation + b.top) / 2 });
export const collisionPoint = p => ({ x: p.x, y: p.y, z: p.elevation });

// v13 MeasuredTemplate.width has a native 0.01 step. Preserve the exact
// width (especially 1/4-inch force panels) in the authoritative solid.
export const areaRayWidth=shape=>Math.max(.01,Math.round((shape.width??shape.size)/.01)/100);

// FVTT v13 stores integer template pixels. Snap the native origin before
// previewing, including the half-width offset of a centred ray/cube.
export function zonePoint(shape,point,grid,fromTemplate=false) {
  const a = point.direction * Math.PI/180, r = shape.centered ? shape.size * grid.size / grid.distance / 2 : 0;
  const dx = Math.cos(a)*r, dy = Math.sin(a)*r;
  return {x:(fromTemplate ? point.x : Math.round(point.x-dx))+dx,
    y:(fromTemplate ? point.y : Math.round(point.y-dy))+dy};
}

// Use every occupied cell centre, including fractional/small tokens. Contact
// from below with another floor's lower face alone never selects a creature.
export function volumeContact(volume, body, grid, blocked = () => false) {
  const { size, distance } = grid;
  const bottom = body.elevation / distance, top = body.top / distance;
  const nx = Math.ceil(body.width / distance), nz = Math.ceil(body.depth / distance);
  const source = { x: volume.origin[0] * size, y: volume.origin[2] * size, z: volume.origin[1] * distance };
  let covered = false;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = body.x / size + ((i + .5) / nx - .5) * body.width / distance;
    const z = body.y / size + ((j + .5) / nz - .5) * body.depth / distance;
    const hit = solidInterval(volume, [x, 0, z], [0, 1, 0], bottom, top);
    if (!hit) continue;
    const [low, high] = hit;
    if (high - low <= EPS && (high >= top - EPS || low <= bottom + EPS && Math.abs(bottom - volume.origin[1]) > EPS)) continue;
    covered = true;
    const delta = Math.max(0, high - low) * .48;
    for (const shift of delta ? [0, delta, -delta] : [0]) {
      const point = { x: x * size, y: z * size, z: ((low + high) * .5 + shift) * distance };
      if (blocked(source, point) === false) return { hit: true, point };
    }
  }
  return covered ? { hit: false, blocked: true } : null;
}
