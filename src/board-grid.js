import { BufferAttribute, BufferGeometry, Color, LineBasicMaterial, LineSegments } from "three";

// 防御性内存分配上限，不改变地图或格距。
// 500×500 棋盘使用 1,002 条线段和 48,096 字节顶点数据。
export const MAX_BOARD_GRID_SEGMENTS = 16_384;

const noRaycast = () => {};
const ownedGrids = new WeakMap();

/** Update only our decorative lines; never touch native measurements or visibility. */
export function applyBoardGridAppearance(object, { timeOfDay = "day", weather = "sunny" } = {}) {
  const key = timeOfDay === "night" ? `night/${weather === "overcast" ? "overcast" : "sunny"}` : "day";
  object?.traverse(child => {
    const state = ownedGrids.get(child);
    if (!state || state.key === key) return;
    const night = key !== "day", overcast = key.endsWith("overcast");
    const minor = new Color(night ? 0x46515b : 0x4b6573);
    const major = new Color(night ? 0x596775 : 0x6b8491);
    const colors = child.geometry.getAttribute("color");
    for (let i = 0; i < state.major.length; i++) {
      const c = state.major[i] ? major : minor;
      colors.setXYZ(i * 2, c.r, c.g, c.b); colors.setXYZ(i * 2 + 1, c.r, c.g, c.b);
    }
    colors.needsUpdate = true;
    const material = child.material;
    material.opacity = night ? overcast ? .44 : .52 : 1;
    if (material.transparent !== night) material.needsUpdate = true;
    material.transparent = night;
    material.depthWrite = !night;
    state.key = key;
  });
}


function gridExtent(value, name) {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name}必须为正有限数值`);
  }
  // 顶点以 Float32 上传。先量化边界再计数，避免分数尺寸舍入至整数后
  // 产生重复边线。
  const extent = Math.fround(value);
  if (!Number.isFinite(extent) || extent <= 0) {
    throw new RangeError(`${name}必须能表示为正有限 Float32 数值`);
  }
  return extent;
}

/**
 * 仅供装饰的 XZ 单格网格。整数格线始终间隔一个单位；最后不足一格时，
 * 在棋盘真实边界补齐边线。majorEvery 设为 0 可关闭默认每五格的主线强调。
 * 不修改场景或文档数据。
 *
 * 使用一个无索引 LineSegments 和一个标准顶点颜色材质，构建与存储规模
 * 为 O(width + depth)，不随面积增长。调用方须先将网格加入地板组，再调用
 * VisionMaterials.bind(group, { floor: true })，统一应用原有视野遮罩。
 * 沿用渲染器现有 MSAA，不增加着色器或抗锯齿绘制通道。
 * 移除时沿用场景遍历流程，释放几何与材质。
 */
export function createBoardGrid(width, depth, { majorEvery = 5 } = {}) {
  width = gridExtent(width, "地图宽度");
  depth = gridExtent(depth, "地图深度");
  if (!Number.isSafeInteger(majorEvery) || majorEvery < 0) {
    throw new RangeError("主线间隔 majorEvery 必须为非负安全整数");
  }
  const xCount = Math.ceil(width) + 1;
  const zCount = Math.ceil(depth) + 1;
  const segmentCount = xCount + zCount;
  if (segmentCount > MAX_BOARD_GRID_SEGMENTS) {
    throw new RangeError(`装饰网格超过 ${MAX_BOARD_GRID_SEGMENTS} 条线段的预算`);
  }

  const majorLines = new Uint8Array(segmentCount);
  const positions = new Float32Array(segmentCount * 6);
  const colors = new Float32Array(segmentCount * 6);
  const minor = new Color(0x4b6573), major = new Color(0x6b8491);
  let offset = 0;
  function segment(x1, z1, x2, z2, coordinate) {
    positions.set([x1, .003, z1, x2, .003, z2], offset);
    const isMajor = majorEvery > 0 && Number.isInteger(coordinate) && coordinate % majorEvery === 0;
    majorLines[offset / 6] = Number(isMajor);
    const color = isMajor ? major : minor;
    colors.set([color.r, color.g, color.b, color.r, color.g, color.b], offset);
    offset += 6;
  }
  for (let i = 0; i < xCount; i++) {
    const x = Math.min(i, width);
    segment(x, 0, x, depth, x);
  }
  for (let i = 0; i < zCount; i++) {
    const z = Math.min(i, depth);
    segment(0, z, width, z, z);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const material = new LineBasicMaterial({ color: 0xffffff, vertexColors: true });
  const grid = new LineSegments(geometry, material);
  grid.name = "棋盘单格网格";
  grid.raycast = noRaycast;
  ownedGrids.set(grid, { major: majorLines, key: "day" });
  return grid;
}
