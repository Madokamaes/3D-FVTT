// Foundry uses generation.build; modules use dotted semantic versions.
export function supportedMajor(version, major) {
  return typeof version === 'string' && /^\d+(?:\.\d+)*(?:\+[\w.-]+)?$/.test(version)
    && Number(version.split('.')[0]) === major;
}
