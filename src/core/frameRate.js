export const DEFAULT_FRAME_RATE_CAP = 30;
export const FRAME_RATE_CAP_MIN = 15;
export const FRAME_RATE_CAP_MAX = 240;

const FRAME_CAP_SKIP_TOLERANCE_MS = 0.5;

export function normalizeFrameRateCap(value, fallback = DEFAULT_FRAME_RATE_CAP) {
  const fallbackNumber = Math.round(Number(fallback));
  const safeFallback = Number.isFinite(fallbackNumber)
    ? fallbackNumber
    : DEFAULT_FRAME_RATE_CAP;
  const number = Math.round(Number(value));
  if (!Number.isFinite(number)) {
    return clampFrameRateCap(safeFallback);
  }
  return clampFrameRateCap(number);
}

export function frameRateCapIntervalMs(frameRateCap) {
  return 1000 / normalizeFrameRateCap(frameRateCap);
}

export function shouldRunFrameForCap({
  now,
  lastFrameTime,
  frameRateCap,
  toleranceMs = FRAME_CAP_SKIP_TOLERANCE_MS,
} = {}) {
  const currentTime = Number(now);
  const previousTime = Number(lastFrameTime);
  if (!Number.isFinite(currentTime) || !Number.isFinite(previousTime)) return true;
  return currentTime - previousTime >= frameRateCapIntervalMs(frameRateCap) - toleranceMs;
}

function clampFrameRateCap(value) {
  return Math.min(FRAME_RATE_CAP_MAX, Math.max(FRAME_RATE_CAP_MIN, value));
}
