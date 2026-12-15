import { readSkyLighting } from "./sky-pixels.js";

self.onmessage = ({ data: buffer }) => {
  try {
    const pixels = readSkyLighting(buffer);
    const buffers = [pixels.data.buffer];
    for (const image of pixels.reflections) buffers.push(image.data.buffer);
    self.postMessage({ pixels }, buffers);
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
