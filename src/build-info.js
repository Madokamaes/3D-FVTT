import manifest from '../module/module.json' with { type: 'json' };

// 打包时固化源码版本，避免只读取新清单却误把浏览器中的旧脚本当成新版。
export const BUILD_VERSION = String(manifest.version);
