// Presentation presets consume primitive inputs without accessing native
// documents, lighting/vision rules, actors or weather-module state.
const BASE_SUN_LENGTH = Math.hypot(10, 20, 8);
export const SKY_SUN_DIRECTION = Object.freeze([10, 20, 8].map(value => value / BASE_SUN_LENGTH));
export const DEFAULT_SKY_WEATHER = Object.freeze({ weather: "sunny", timeOfDay: "day", stars: true });
export const WEATHER_CHOICES = Object.freeze({ sunny: "晴间多云", overcast: "阴天", rain: "小雨", storm: "雷暴" });
export const TIME_CHOICES = Object.freeze({ day: "白天", dusk: "黄昏", night: "夜晚" });

export function parseSkyPreset(preset) {
  const [weather, timeOfDay] = typeof preset === "string" ? preset.split("-") : [];
  const normalized = normalizeSkyWeather({ weather, timeOfDay });
  return { weather: normalized.weather, timeOfDay: normalized.timeOfDay };
}

export function normalizeSkyWeather(value = {}) {
  const input = value && typeof value === "object" ? value : {};
  return {
    weather: ["overcast", "rain", "storm"].includes(input.weather) ? input.weather : "sunny",
    timeOfDay: ["dusk", "night"].includes(input.timeOfDay) ? input.timeOfDay : "day",
    stars: typeof input.stars === "boolean" ? input.stars : DEFAULT_SKY_WEATHER.stars
  };
}

/** A detached, pure climate descriptor shared by sky, fog and scene lighting.
 * All colour arrays use linear RGB, suitable for Color.setRGB(...array).
 * Intensity scales multiply the existing scene's baseline lights/probe. No
 * additional shadow light, environment capture or native rule is introduced.
 */
function baseClimate(settings, harbourLight) {
  const night = settings.timeOfDay === "night", overcast = settings.weather !== "sunny";
  const climate = {
    ...settings, night: Number(night), overcast: Number(overcast),
    rainIntensity: settings.weather === "storm" ? 1 : settings.weather === "rain" ? .65 : 0,
    storminess: Number(settings.weather === "storm"),
    starVisibility: night && settings.stars ? 1 : 0,
    sunDirection: [...SKY_SUN_DIRECTION],
    sunColor: night ? [.34, .48, .78] : overcast ? [.88, .92, 1] : [1, .91, .76],
    hemisphereSky: night ? [.28, .36, .51] : overcast ? [.64, .73, .83] : [.62, .83, 1],
    hemisphereGround: night ? [.13, .15, .20] : [.11, .095, .072],
    sunIntensityScale: night ? overcast ? .055 : .13 : overcast ? .40 : 1.38,
    hemisphereIntensityScale: night ? overcast ? 1.12 : 1.16 : overcast ? 1.08 : 1.05,
    environmentIntensityScale: night ? overcast ? .12 : .18 : overcast ? .72 : 1.06,
    horizonColor: night ? overcast ? [.014, .020, .030] : [.020, .030, .052]
      : overcast ? [.22, .245, .27] : [.25, .39, .53],
    zenithColor: night ? [.0015, .0035, .012] : overcast ? [.115, .15, .19] : [.035, .19, .44],
    cloudLight: night ? overcast ? [.058, .070, .095] : [.12, .15, .21]
      : overcast ? [.45, .48, .51] : [.90, .88, .80],
    cloudShade: night ? [.009, .014, .026] : overcast ? [.115, .14, .17] : [.29, .36, .45],
    groundColor: night ? [.003, .006, .012] : [.025, .040, .051]
  };
  if (harbourLight) {
    climate.harbourLight = true;
    const dir = night ? [.76,.34,-.55] : [.78,.55,-.30];
    climate.sunDirection = dir.map(v => v/Math.hypot(...dir));
    climate.sunIntensityScale = night ? (overcast ? .045 : .285) : overcast ? .17 : 1.39;
    climate.hemisphereIntensityScale = night ? (overcast ? .79 : .66) : overcast ? 1.44 : 1.32;
    climate.environmentIntensityScale = night ? .14 : overcast ? .84 : 1.18;
    // Limestone and clay paving return warm fill beneath eaves. Cloud cover
    // spreads the key light across the sky and reduces the colour contrast.
    climate.hemisphereGround = night ? [.094,.117,.16] : overcast ? [.18,.171,.153] : [.32,.261,.195];
    climate.hemisphereSky = night ? [.255,.348,.53] : overcast ? [.71,.773,.841] : [.61,.79,.99];
    if (night) {
      climate.horizonColor = overcast ? [.013,.019,.032] : [.016,.026,.049];
      climate.zenithColor = [.001,.0024,.008];
      climate.cloudLight = overcast ? [.068,.082,.115] : [.133,.16,.219];
      climate.cloudShade = [.007,.012,.024];
    }
  }
  return climate;
}

// Grade the resolved linear-light climate, including intermediate native
// darkness values. Dry presets pass through with their original values.
function applyPrecipitation(climate) {
  if (!climate.rainIntensity) return climate;
  const storm = climate.storminess === 1;
  const grade = (rgb, brightness) => {
    const luma = .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2];
    return [.82, .98, 1.08].map((tint, i) => brightness * tint * (.32 * rgb[i] + .68 * luma));
  };
  for (const name of ["horizonColor", "zenithColor", "groundColor", "cloudLight",
    "sunColor", "hemisphereSky", "hemisphereGround"]) {
    climate[name] = grade(climate[name], storm ? .50 : .80);
  }
  climate.cloudShade = grade(climate.cloudShade, storm ? .20 : .68);
  climate.sunIntensityScale *= storm ? .21 : .58;
  climate.environmentIntensityScale *= storm ? .56 : .84;
  climate.hemisphereIntensityScale *= storm ? (climate.harbourLight ? 1.04 : .78) : .95;
  climate.starVisibility *= storm ? 0 : .08;
  return climate;
}

export function resolveSkyWeather(value = {}, harbourLight = false) {
  return resolveClimateWithDarkness(value, { harbourLight });
}

const smoothstep = (start, end, value) => {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
};
const mix = (from, to, amount) => from + (to - from) * amount;

// Interpolate only illumination and moisture, never the scene clock or the
// settings read back by FVTT. The target remains the reflection cache key.
export function blendWeather(from, to, seconds) {
  const t = smoothstep(0, 2.4, seconds);
  if (t === 1) return to;
  const frame = { ...to, panoramaWeight: mix(from.panoramaWeight ?? 0, to.panoramaWeight ?? 0,t) };
  for (const key of ["sunColor", "hemisphereSky", "hemisphereGround", "horizonColor",
    "zenithColor", "cloudLight", "cloudShade", "groundColor"]) {
    frame[key] = to[key].map((v,i) => mix(from[key][i],v,t));
  }
  for (const key of ["sunIntensityScale","hemisphereIntensityScale","environmentIntensityScale",
    "rainIntensity","storminess","overcast","starVisibility"]) frame[key] = mix(from[key],to[key],t);
  return frame;
}

function darknessClimate(settings, { harbourLight = false, darknessLevel = 0, syncDarkness = false }) {
  const synced = syncDarkness && Number.isFinite(darknessLevel);
  if (!synced && settings.timeOfDay !== "dusk") return { ...baseClimate(settings, harbourLight), dusk: 0 };
  // Manual sunset uses the low-sun keyframe without changing the scene clock.
  const d = synced ? Math.max(0, Math.min(1, darknessLevel)) : .45;
  const day = baseClimate({ ...settings, timeOfDay: "day" }, harbourLight);
  if (d === 0) return { ...day, dusk: 0 };
  const night = baseClimate({ ...settings, timeOfDay: "night" }, harbourLight);
  if (d >= .85) return { ...night, dusk: 0 };
  const [x, , z] = day.sunDirection;
  const horizontal = Math.hypot(x, z);
  const dusk = {
    ...day,
    sunDirection: [x / horizontal * .987, .16, z / horizontal * .987],
    sunColor: day.overcast ? [.83, .54, .41] : [1, .44, .19],
    hemisphereSky: [.51, .36, .48], hemisphereGround: [.10, .055, .045],
    sunIntensityScale: day.overcast ? .16 : .68,
    hemisphereIntensityScale: day.hemisphereIntensityScale,
    environmentIntensityScale: .50,
    horizonColor: [.62, .25, .14], zenithColor: [.048, .065, .18],
    cloudLight: day.overcast ? [.54, .34, .30] : [.89, .48, .31],
    cloudShade: [.18, .105, .16], groundColor: [.036, .020, .030]
  };
  const nightBlend = smoothstep(.45, .85, d);
  if (harbourLight) {
    dusk.hemisphereSky = [.455,.393,.526];
    dusk.hemisphereGround = [.163,.086,.056];
    dusk.sunIntensityScale = day.overcast ? .135 : .86;
    dusk.horizonColor = day.overcast ? [.355,.235,.223] : [.52,.235,.153];
    dusk.cloudShade = [.155,.109,.18];
  }
  const from = d <= .45 ? day : dusk, to = d <= .45 ? dusk : night;
  const blend = d <= .45 ? smoothstep(0, .45, d) : nightBlend;
  const climate = { ...from, timeOfDay: synced ? from.timeOfDay : "dusk",
    night: nightBlend, dusk: smoothstep(0, .45, d) * (1 - smoothstep(.50, .85, d)),
    starVisibility: settings.stars ? smoothstep(.65, .85, d) : 0 };
  for (const name of ["sunDirection", "sunColor", "hemisphereSky", "hemisphereGround", "horizonColor",
    "zenithColor", "cloudLight", "cloudShade", "groundColor"]) {
    climate[name] = from[name].map((value, index) => mix(value, to[name][index], blend));
  }
  const directionLength = Math.hypot(...climate.sunDirection);
  climate.sunDirection = climate.sunDirection.map(value => value / directionLength);
  for (const name of ["sunIntensityScale", "hemisphereIntensityScale", "environmentIntensityScale"]) {
    climate[name] = mix(from[name], to[name], blend);
  }
  return climate;
}

export function resolveClimateWithDarkness(weather = {}, options = {}) {
  const climate = applyPrecipitation(darknessClimate(normalizeSkyWeather(weather), options));
  if (options.peninsula) {
    // Thick clouds turn a narrow sun into a broad cool source. The old
    // precipitation grade attenuated both the sky colour and its intensity
    // before the city applied its baked sky visibility, darkening lanes twice.
    const { night, dusk, rainIntensity: rain, storminess: storm } = climate;
    const wet = rain * .34 + storm * .37;
    climate.hemisphereSky = climate.hemisphereSky.map((v,i) =>
      v + [.17, .208, .258][i] * wet * (1 - .72 * night) + [.052, .058, .074][i] * (dusk + night));
    climate.hemisphereGround = climate.hemisphereGround.map((v,i) =>
      v + [.112,.109,.106][i] * wet * (1 - .78 * night) + [.064,.049,.046][i] * dusk);
    climate.hemisphereIntensityScale *= 1 + .28 * rain + .15 * storm + .33 * dusk + .37 * night;
    climate.environmentIntensityScale *= 1 + .24 * storm + .24 * rain + .3 * dusk + .43 * night;
    climate.peninsula = true;
  }
  return climate;
}
