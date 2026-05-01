import {
  cloneKeyBindings,
  normalizeKeyBindings,
} from "../input/actions.js";
import {
  CHUNK_DECORATIONS_PER_FRAME,
  CHUNK_LIGHTS_PER_FRAME,
  CHUNK_LOADS_PER_FRAME,
  CHUNK_MESHES_PER_FRAME,
  CHUNK_SECTION_SAVES_PER_BATCH,
  RENDER_DISTANCE,
} from "../core/config.js";
import {
  DEFAULT_FRAME_RATE_CAP,
  FRAME_RATE_CAP_MAX,
  FRAME_RATE_CAP_MIN,
  normalizeFrameRateCap,
} from "../core/frameRate.js";
import { normalizeTerrainQuality } from "../world/terrainQuality.js";

const SETTINGS_KEY = "voxel-test-settings-v1";
export const CUSTOM_GRAPHICS_PRESET = "custom";
export const AUTO_GRAPHICS_PRESET = "auto";
export const DEFAULT_AUTO_GRAPHICS_TIER = 2;
const DEFAULT_GAMEPLAY_SETTINGS = Object.freeze({
  mouseSensitivity: 1,
  fovDegrees: 70,
  invertMouse: false,
  viewBobbing: true,
});
const DEFAULT_AUDIO_SETTINGS = Object.freeze({
  masterVolume: 1,
  musicVolume: 0.7,
  sfxVolume: 1,
  muted: false,
});

const PERFORMANCE_MINIMUM_GRAPHICS_SETTINGS = Object.freeze({
  renderDistance: 1,
  simulationDistance: 1,
  generationBudget: 1,
  decorationBudget: 1,
  lightingBudget: 0,
  meshBuildBudget: 1,
  meshUploadBudget: 1,
  saveBudget: 4,
  workerCount: 2,
  frameRateCap: DEFAULT_FRAME_RATE_CAP,
  pixelRatioCap: 0.75,
  terrainQuality: "low",
  particles: false,
  fancyLeaves: false,
  smoothLighting: false,
  clouds: false,
  weather: false,
  fog: false,
  sectionOcclusion: false,
});

export const AUTO_GRAPHICS_TIERS = Object.freeze([
  Object.freeze({
    autoTier: 0,
    label: "Minimum",
    ...PERFORMANCE_MINIMUM_GRAPHICS_SETTINGS,
  }),
  Object.freeze({
    autoTier: 1,
    label: "Performance",
    renderDistance: 3,
    simulationDistance: 2,
    generationBudget: 1,
    decorationBudget: 1,
    lightingBudget: 4,
    meshBuildBudget: 1,
    meshUploadBudget: 1,
    saveBudget: 8,
    workerCount: 2,
    frameRateCap: DEFAULT_FRAME_RATE_CAP,
    pixelRatioCap: 1,
    terrainQuality: "low",
    particles: false,
    fancyLeaves: false,
    smoothLighting: false,
    clouds: false,
    weather: false,
    fog: false,
    sectionOcclusion: false,
  }),
  Object.freeze({
    autoTier: 2,
    label: "Medium Performance",
    renderDistance: 3,
    simulationDistance: 2,
    generationBudget: 2,
    decorationBudget: 1,
    lightingBudget: 4,
    meshBuildBudget: 1,
    meshUploadBudget: 1,
    saveBudget: 16,
    workerCount: 2,
    frameRateCap: DEFAULT_FRAME_RATE_CAP,
    pixelRatioCap: 1.25,
    terrainQuality: "low",
    particles: false,
    fancyLeaves: false,
    smoothLighting: false,
    clouds: false,
    weather: false,
    fog: false,
    sectionOcclusion: false,
  }),
]);

const MEDIUM_GRAPHICS_PRESET = Object.freeze({
  id: "medium",
  label: "Medium",
  renderDistance: RENDER_DISTANCE,
  simulationDistance: Math.max(1, RENDER_DISTANCE - 1),
  generationBudget: CHUNK_LOADS_PER_FRAME,
  decorationBudget: Math.max(1, CHUNK_DECORATIONS_PER_FRAME - 1),
  lightingBudget: Math.max(1, Math.floor(CHUNK_LIGHTS_PER_FRAME / 2)),
  meshBuildBudget: CHUNK_MESHES_PER_FRAME,
  meshUploadBudget: CHUNK_MESHES_PER_FRAME,
  saveBudget: Math.max(16, Math.floor(CHUNK_SECTION_SAVES_PER_BATCH * 0.75)),
  workerCount: 2,
  frameRateCap: DEFAULT_FRAME_RATE_CAP,
  pixelRatioCap: 1.5,
  terrainQuality: "balanced",
  particles: false,
  fancyLeaves: true,
  smoothLighting: true,
  clouds: true,
  weather: false,
  fog: true,
  sectionOcclusion: false,
});

const GRAPHICS_PRESET_MAP = {
  [AUTO_GRAPHICS_PRESET]: Object.freeze({
    id: AUTO_GRAPHICS_PRESET,
    ...AUTO_GRAPHICS_TIERS[DEFAULT_AUTO_GRAPHICS_TIER],
    label: "Auto",
  }),
  low: Object.freeze({
    id: "low",
    label: "Low",
    ...PERFORMANCE_MINIMUM_GRAPHICS_SETTINGS,
  }),
  medium: MEDIUM_GRAPHICS_PRESET,
  high: Object.freeze({
    id: "high",
    label: "High",
    renderDistance: 6,
    simulationDistance: 5,
    generationBudget: 3,
    decorationBudget: 4,
    lightingBudget: 12,
    meshBuildBudget: 4,
    meshUploadBudget: 3,
    saveBudget: 128,
    workerCount: 3,
    frameRateCap: DEFAULT_FRAME_RATE_CAP,
    pixelRatioCap: 2.25,
    terrainQuality: "high",
    particles: false,
    fancyLeaves: true,
    smoothLighting: true,
    clouds: true,
    weather: true,
    fog: true,
    sectionOcclusion: false,
  }),
  ultra: Object.freeze({
    id: "ultra",
    label: "Ultra",
    renderDistance: 8,
    simulationDistance: 6,
    generationBudget: 4,
    decorationBudget: 6,
    lightingBudget: 16,
    meshBuildBudget: 5,
    meshUploadBudget: 4,
    saveBudget: 192,
    workerCount: 4,
    frameRateCap: DEFAULT_FRAME_RATE_CAP,
    pixelRatioCap: 3,
    terrainQuality: "high",
    particles: true,
    fancyLeaves: true,
    smoothLighting: true,
    clouds: true,
    weather: true,
    fog: true,
    sectionOcclusion: true,
  }),
  [CUSTOM_GRAPHICS_PRESET]: Object.freeze({
    ...MEDIUM_GRAPHICS_PRESET,
    id: CUSTOM_GRAPHICS_PRESET,
    label: "Custom",
  }),
};

Object.defineProperty(GRAPHICS_PRESET_MAP, "balanced", {
  value: MEDIUM_GRAPHICS_PRESET,
  enumerable: false,
});

export const GRAPHICS_PRESETS = Object.freeze(GRAPHICS_PRESET_MAP);

export const DEFAULT_GRAPHICS_PRESET = "low";
export const GRAPHICS_PRESET_IDS = Object.freeze(Object.keys(GRAPHICS_PRESETS));
export const GRAPHICS_SETTING_SUPPORT = Object.freeze({
  particles: true,
  fancyLeaves: true,
  smoothLighting: true,
  clouds: true,
  weather: true,
  fog: true,
  sectionOcclusion: true,
  terrainQuality: true,
});

const GRAPHICS_LIMITS = Object.freeze({
  renderDistance: [1, 10],
  simulationDistance: [1, 10],
  generationBudget: [0, 8],
  decorationBudget: [0, 12],
  lightingBudget: [0, 32],
  meshBuildBudget: [0, 8],
  meshUploadBudget: [0, 8],
  saveBudget: [1, 256],
  workerCount: [2, 8],
  frameRateCap: [FRAME_RATE_CAP_MIN, FRAME_RATE_CAP_MAX],
  pixelRatioCap: [0.5, 3],
});

function canUseLocalStorage() {
  return typeof localStorage !== "undefined";
}

export function loadSettings() {
  if (!canUseLocalStorage()) {
    return {
      keyBindings: cloneKeyBindings(),
      graphics: normalizeGraphicsSettings(),
      gameplay: normalizeGameplaySettings(),
      audio: normalizeAudioSettings(),
    };
  }

  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      ...parsed,
      keyBindings: normalizeKeyBindings(parsed.keyBindings),
      graphics: normalizeGraphicsSettings(parsed.graphics),
      gameplay: normalizeGameplaySettings(parsed.gameplay),
      audio: normalizeAudioSettings(parsed.audio),
    };
  } catch {
    return {
      keyBindings: cloneKeyBindings(),
      graphics: normalizeGraphicsSettings(),
      gameplay: normalizeGameplaySettings(),
      audio: normalizeAudioSettings(),
    };
  }
}

export function saveSettings(settings) {
  if (!canUseLocalStorage()) return false;

  const payload = {
    ...settings,
    keyBindings: normalizeKeyBindings(settings?.keyBindings),
    graphics: normalizeGraphicsSettings(settings?.graphics),
    gameplay: normalizeGameplaySettings(settings?.gameplay),
    audio: normalizeAudioSettings(settings?.audio),
  };

  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadKeyBindings() {
  return loadSettings().keyBindings;
}

export function saveKeyBindings(keyBindings) {
  const settings = loadSettings();
  settings.keyBindings = normalizeKeyBindings(keyBindings);
  return saveSettings(settings);
}

export function loadGraphicsSettings() {
  return loadSettings().graphics;
}

export function saveGraphicsSettings(graphics) {
  const settings = loadSettings();
  settings.graphics = normalizeGraphicsSettings(graphics);
  return saveSettings(settings);
}

export function loadGameplaySettings() {
  return loadSettings().gameplay;
}

export function saveGameplaySettings(gameplay) {
  const settings = loadSettings();
  settings.gameplay = normalizeGameplaySettings(gameplay);
  return saveSettings(settings);
}

export function loadAudioSettings() {
  return loadSettings().audio;
}

export function saveAudioSettings(audio) {
  const settings = loadSettings();
  settings.audio = normalizeAudioSettings(audio);
  return saveSettings(settings);
}

export function graphicsPresetSettings(presetId) {
  return normalizeGraphicsSettings({ preset: presetId });
}

export function normalizeAutoGraphicsTier(value, fallback = DEFAULT_AUTO_GRAPHICS_TIER) {
  return clampInteger(value, fallback, 0, AUTO_GRAPHICS_TIERS.length - 1);
}

export function autoGraphicsTierSettings(tier = DEFAULT_AUTO_GRAPHICS_TIER) {
  return normalizeGraphicsSettings({
    preset: AUTO_GRAPHICS_PRESET,
    autoTier: normalizeAutoGraphicsTier(tier),
  });
}

export function normalizeGraphicsSettings(settings = {}) {
  const presetId = normalizeGraphicsPresetId(settings?.preset);
  const requestedAuto = presetId === AUTO_GRAPHICS_PRESET;
  const requestedCustom = presetId === CUSTOM_GRAPHICS_PRESET;
  const autoTier = requestedAuto
    ? normalizeAutoGraphicsTier(settings?.autoTier)
    : null;
  const base = requestedAuto
    ? AUTO_GRAPHICS_TIERS[autoTier]
    : GRAPHICS_PRESETS[presetId] ?? GRAPHICS_PRESETS[DEFAULT_GRAPHICS_PRESET];
  const normalized = {
    preset: presetId,
    renderDistance: clampInteger(settings?.renderDistance, base.renderDistance, ...GRAPHICS_LIMITS.renderDistance),
    simulationDistance: clampInteger(settings?.simulationDistance, base.simulationDistance, ...GRAPHICS_LIMITS.simulationDistance),
    generationBudget: clampInteger(settings?.generationBudget, base.generationBudget, ...GRAPHICS_LIMITS.generationBudget),
    decorationBudget: clampInteger(settings?.decorationBudget, base.decorationBudget, ...GRAPHICS_LIMITS.decorationBudget),
    lightingBudget: clampInteger(settings?.lightingBudget, base.lightingBudget, ...GRAPHICS_LIMITS.lightingBudget),
    meshBuildBudget: clampInteger(settings?.meshBuildBudget, base.meshBuildBudget, ...GRAPHICS_LIMITS.meshBuildBudget),
    meshUploadBudget: clampInteger(settings?.meshUploadBudget, base.meshUploadBudget, ...GRAPHICS_LIMITS.meshUploadBudget),
    saveBudget: clampInteger(settings?.saveBudget, base.saveBudget, ...GRAPHICS_LIMITS.saveBudget),
    workerCount: clampInteger(settings?.workerCount, base.workerCount, ...GRAPHICS_LIMITS.workerCount),
    frameRateCap: normalizeFrameRateCap(
      settings?.frameRateCap,
      clampInteger(base.frameRateCap, DEFAULT_FRAME_RATE_CAP, ...GRAPHICS_LIMITS.frameRateCap),
    ),
    pixelRatioCap: clampNumber(settings?.pixelRatioCap, base.pixelRatioCap, ...GRAPHICS_LIMITS.pixelRatioCap),
    terrainQuality: normalizeTerrainQuality(settings?.terrainQuality, base.terrainQuality),
    particles: supportedBooleanSetting("particles", settings?.particles, base.particles),
    fancyLeaves: supportedBooleanSetting("fancyLeaves", settings?.fancyLeaves, base.fancyLeaves),
    smoothLighting: supportedBooleanSetting("smoothLighting", settings?.smoothLighting, base.smoothLighting),
    clouds: supportedBooleanSetting("clouds", settings?.clouds, base.clouds),
    weather: supportedBooleanSetting("weather", settings?.weather, base.weather),
    fog: supportedBooleanSetting("fog", settings?.fog, base.fog),
    sectionOcclusion: supportedBooleanSetting("sectionOcclusion", settings?.sectionOcclusion, base.sectionOcclusion),
  };

  if (requestedAuto) {
    normalized.autoTier = autoTier;
    if (settingsMatchGraphicsValues(normalized, AUTO_GRAPHICS_TIERS[autoTier])) {
      return normalized;
    }
  }

  if (requestedCustom) {
    normalized.preset = CUSTOM_GRAPHICS_PRESET;
    delete normalized.autoTier;
    return normalized;
  }

  const matchingPreset = getMatchingGraphicsPreset(normalized);
  normalized.preset = matchingPreset || CUSTOM_GRAPHICS_PRESET;
  delete normalized.autoTier;
  return normalized;
}

export function normalizeGameplaySettings(settings = {}) {
  return {
    mouseSensitivity: clampNumber(settings?.mouseSensitivity, DEFAULT_GAMEPLAY_SETTINGS.mouseSensitivity, 0.1, 3),
    fovDegrees: clampInteger(settings?.fovDegrees, DEFAULT_GAMEPLAY_SETTINGS.fovDegrees, 50, 110),
    invertMouse: booleanSetting(settings?.invertMouse, DEFAULT_GAMEPLAY_SETTINGS.invertMouse),
    viewBobbing: booleanSetting(settings?.viewBobbing, DEFAULT_GAMEPLAY_SETTINGS.viewBobbing),
  };
}

export function normalizeAudioSettings(settings = {}) {
  return {
    masterVolume: clampNumber(settings?.masterVolume, DEFAULT_AUDIO_SETTINGS.masterVolume, 0, 1),
    musicVolume: clampNumber(settings?.musicVolume, DEFAULT_AUDIO_SETTINGS.musicVolume, 0, 1),
    sfxVolume: clampNumber(settings?.sfxVolume, DEFAULT_AUDIO_SETTINGS.sfxVolume, 0, 1),
    muted: booleanSetting(settings?.muted, DEFAULT_AUDIO_SETTINGS.muted),
  };
}

export function getMatchingGraphicsPreset(settings) {
  for (const presetId of GRAPHICS_PRESET_IDS) {
    if (presetId === AUTO_GRAPHICS_PRESET) continue;
    if (presetId === CUSTOM_GRAPHICS_PRESET) continue;
    const preset = GRAPHICS_PRESETS[presetId];
    if (settingsMatchGraphicsValues(settings, preset)) {
      return presetId;
    }
  }
  return null;
}

function normalizeGraphicsPresetId(value) {
  const key = typeof value === "string" ? value.toLowerCase() : "";
  if (key === "balanced") return "medium";
  if (key === CUSTOM_GRAPHICS_PRESET) return CUSTOM_GRAPHICS_PRESET;
  if (GRAPHICS_PRESETS[key]) return key;
  return DEFAULT_GRAPHICS_PRESET;
}

function settingsMatchGraphicsValues(settings, preset) {
  return settings.renderDistance === preset.renderDistance &&
    settings.simulationDistance === preset.simulationDistance &&
    settings.generationBudget === preset.generationBudget &&
    settings.decorationBudget === preset.decorationBudget &&
    settings.lightingBudget === preset.lightingBudget &&
    settings.meshBuildBudget === preset.meshBuildBudget &&
    settings.meshUploadBudget === preset.meshUploadBudget &&
    settings.saveBudget === preset.saveBudget &&
    settings.workerCount === preset.workerCount &&
    settings.frameRateCap === preset.frameRateCap &&
    settings.pixelRatioCap === preset.pixelRatioCap &&
    settings.terrainQuality === preset.terrainQuality &&
    settings.particles === preset.particles &&
    settings.fancyLeaves === preset.fancyLeaves &&
    settings.smoothLighting === preset.smoothLighting &&
    settings.clouds === preset.clouds &&
    settings.weather === preset.weather &&
    settings.fog === preset.fog &&
    settings.sectionOcclusion === preset.sectionOcclusion;
}

function clampInteger(value, fallback, min, max) {
  return Math.round(clampNumber(value, fallback, min, max));
}

function clampNumber(value, fallback, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function booleanSetting(value, fallback) {
  return typeof value === "boolean" ? value : fallback;
}

function supportedBooleanSetting(key, value, fallback) {
  if (GRAPHICS_SETTING_SUPPORT[key] === false) return false;
  return booleanSetting(value, fallback);
}
