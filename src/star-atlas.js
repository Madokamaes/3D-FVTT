import { CompressedTexture, LinearMipmapLinearFilter, RepeatWrapping, Texture } from "three";
import { DDSLoader } from "three/addons/loaders/DDSLoader.js";
import { loadCachedMap } from "./map-loading.js";
import { panoramas } from "./star-files.js";

export function starSeed(sceneId, now = Date.now()) {
  let hash = Math.floor(now / 86400000) >>> 0;
  for (const c of String(sceneId)) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619) >>> 0;
  return hash;
}

export async function loadStars(renderer, seed, quality, signal) {
  const map = panoramas[seed % panoramas.length];
  const compressed = quality !== "economy" && renderer.capabilities.maxTextureSize >= 4096
    && renderer.extensions.has("WEBGL_compressed_texture_s3tc");
  let file = compressed ? map.balanced : map.jpg;
  if (compressed && quality === "high" && renderer.capabilities.maxTextureSize >= 8192) {
    file = map.ultra && renderer.capabilities.maxTextureSize >= 16384 ? map.ultra : map.high;
  }
  const url = new URL("../assets/constantinople-garrison-0560/"+file.file,import.meta.url).href;
  const bytes = await loadCachedMap(url, {sha256:file.sha256,expectedSize:file.bytes,limit:file.bytes,concurrency:1,signal});
  signal.throwIfAborted();
  let texture;
  if (compressed) {
    const buffer = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
      ? bytes.buffer : bytes.slice().buffer;
    const dds = new DDSLoader().parse(buffer,true);
    texture = new CompressedTexture(dds.mipmaps,dds.width,dds.height,dds.format);
  } else {
    const bitmap = await createImageBitmap(new Blob([bytes],{type:"image/jpeg"}),
      {imageOrientation:"from-image",colorSpaceConversion:"none"});
    if (signal.aborted) { bitmap.close(); signal.throwIfAborted(); }
    texture = new Texture(bitmap);
    texture.flipY = false;
    texture.addEventListener("dispose",()=>bitmap.close());
  }
  texture.wrapS = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.needsUpdate = true;
  return texture;
}
