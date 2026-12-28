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
    hint: '默认开启。原生 D&D5e 模板按三维范围预选可见目标，可调高度和方向性法术的俯仰。需要 Levels 和 Wall Height 检查楼板、墙、门与人物高度。关闭后新建模板沿用原生规则。',
    scope: 'world', config: true, type: Boolean, default: true
  });
}

export const templateVolumesEnabled = game => game?.settings?.get(VOLUME_FLAG, VOLUME_SETTING) === true;
