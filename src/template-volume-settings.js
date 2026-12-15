import { VOLUME_FLAG } from './template-volume.js';

// A new canonical key deliberately supersedes the old default-off setting.
// Foundry's registered default handles existing worlds without startup writes;
// a subsequently saved false on this key remains an explicit, durable opt-out.
export const VOLUME_SETTING = 'volumetricTemplatesEnabled';

export function registerTemplateVolumeSettings(settings) {
  settings.register(VOLUME_FLAG, 'volumetricTemplates', {
    scope: 'world', config: false, type: Boolean, default: false
  });
  settings.register(VOLUME_FLAG, VOLUME_SETTING, {
    name: '三维法术范围显示与目标规则（实验性）',
    hint: '默认开启：新法术模板显示立体测量范围，并按高度、楼板、墙和门筛选目标。球形为上半球＋下圆柱，圆锥为地面以上半锥；初始高度随施法者，施法放置时可调整高度与方向性范围的上下俯仰。仅适配指定版本的 Midi QOL 和 Levels，不兼容时会提示；外壳显示不代表穿墙命中。关闭后新模板使用原生范围规则。',
    scope: 'world', config: true, type: Boolean, default: true
  });
}

export const templateVolumesEnabled = game => game?.settings?.get(VOLUME_FLAG, VOLUME_SETTING) === true;
