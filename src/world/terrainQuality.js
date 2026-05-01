export const DEFAULT_TERRAIN_QUALITY = "balanced";

export const TERRAIN_QUALITY_PRESETS = Object.freeze({
  low: Object.freeze({
    id: "low",
    label: "Low",
    decorationCandidateStep: 2,
  }),
  balanced: Object.freeze({
    id: "balanced",
    label: "Balanced",
    decorationCandidateStep: 1,
  }),
  high: Object.freeze({
    id: "high",
    label: "High",
    decorationCandidateStep: 1,
  }),
});

export const TERRAIN_QUALITY_IDS = Object.freeze(Object.keys(TERRAIN_QUALITY_PRESETS));

export function normalizeTerrainQuality(value, fallback = DEFAULT_TERRAIN_QUALITY) {
  if (TERRAIN_QUALITY_PRESETS[value]) return value;
  return TERRAIN_QUALITY_PRESETS[fallback] ? fallback : DEFAULT_TERRAIN_QUALITY;
}

export function terrainQualitySettings(value) {
  return TERRAIN_QUALITY_PRESETS[normalizeTerrainQuality(value)];
}

export function terrainQualityWorldgenSettings(value) {
  const terrainQuality = normalizeTerrainQuality(value);
  return Object.freeze({ terrainQuality });
}
