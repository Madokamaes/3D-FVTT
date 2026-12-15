import { DataUtils, HalfFloatType, LinearFilter, LinearSRGBColorSpace } from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";

let halfByExponent;
let linearByHalf;

// Average linear radiance for reflections only. The visible panorama retains
// every original texel. Only downsample when both axes have whole 2x2 blocks.
export function readSkyLighting(buffer) {
  const pixels = readSkyPixels(buffer);
  let { data, width, height } = pixels;
  const reflections = [];
  while (width > 256 && width % 2 === 0 && height % 2 === 0) {
    linearByHalf ??= Float32Array.from({ length: 0x7c00 }, (_, i) => DataUtils.fromHalfFloat(i));
    const reduced = new Uint16Array(width * height);
    let dst = 0;
    for (let y = 0; y < height; y += 2) {
      for (let x = 0; x < width; x += 2) {
        const a = (y * width + x) * 4, b = a + width * 4;
        for (let c = 0; c < 3; c++) {
          reduced[dst++] = DataUtils.toHalfFloat(.25 * (linearByHalf[data[a+c]] + linearByHalf[data[a+4+c]] +
            linearByHalf[data[b+c]] + linearByHalf[data[b+4+c]]));
        }
        reduced[dst++] = 0x3c00;
      }
    }
    data = reduced; width /= 2; height /= 2;
    if (width <= 512) reflections.push({ data, width, height });
  }
  pixels.reflections = reflections;
  return pixels;
}

// Decode standard Radiance scanlines straight into the GPU's half-float layout.
// Every possible (exponent, channel) pair has the same value as HDRLoader.
export function readSkyPixels(buffer) {
  const bytes = new Uint8Array(buffer);
  const prefix = new TextDecoder("latin1").decode(bytes.subarray(0, 4096));
  const match = /^-Y (\d+) \+X (\d+)\r?\n/m.exec(prefix);
  if (!match || !/^#\?(?:RADIANCE|RGBE)\r?\n/.test(prefix) ||
      !/^FORMAT=32-bit_rle_rgbe\r?$/m.test(prefix.slice(0, match.index))) return new HDRLoader().parse(buffer);
  const height = Number(match[1]), width = Number(match[2]);
  if (!width || !height || width > 4096 || height > 2048) throw new Error("地图天空尺寸无效");
  let pos = match.index + match[0].length;
  if (width < 8 || bytes[pos] !== 2 || bytes[pos + 1] !== 2 || (bytes[pos + 2] & 0x80))
    return new HDRLoader().parse(buffer);
  if (!halfByExponent) {
    halfByExponent = new Uint16Array(65536);
    for (let exponent = 0; exponent < 256; exponent++) {
      const scale = 2 ** (exponent - 128) / 255;
      for (let value = 0; value < 256; value++)
        halfByExponent[exponent * 256 + value] = DataUtils.toHalfFloat(Math.min(65504, value * scale));
    }
  }
  const data = new Uint16Array(width * height * 4), row = new Uint8Array(width * 4);
  let out = 0;
  for (let y = 0; y < height; y++) {
    if (bytes[pos] !== 2 || bytes[pos+1] !== 2 || (bytes[pos+2] * 256 + bytes[pos+3]) !== width)
      throw new Error("地图天空扫描行无效");
    pos += 4;
    for (let i = 0; i < row.length;) {
      const code = bytes[pos++], run = code > 128, count = run ? code - 128 : code;
      if (!count || i + count > row.length || pos + (run ? 1 : count) > bytes.length)
        throw new Error("地图天空扫描行不完整");
      if (run) row.fill(bytes[pos++], i, i + count);
      else { row.set(bytes.subarray(pos, pos + count), i); pos += count; }
      i += count;
    }
    for (let x = 0; x < width; x++) {
      const base = row[3 * width + x] * 256;
      data[out++] = halfByExponent[base + row[x]];
      data[out++] = halfByExponent[base + row[width + x]];
      data[out++] = halfByExponent[base + row[2 * width + x]];
      data[out++] = 0x3c00;
    }
  }
  return { width, height, data, type: HalfFloatType, colorSpace: LinearSRGBColorSpace,
    flipY: true, magFilter: LinearFilter, minFilter: LinearFilter };
}
