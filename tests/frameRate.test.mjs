import assert from "node:assert/strict";
import {
  DEFAULT_FRAME_RATE_CAP,
  FRAME_RATE_CAP_MAX,
  FRAME_RATE_CAP_MIN,
  frameRateCapIntervalMs,
  normalizeFrameRateCap,
  shouldRunFrameForCap,
} from "../src/core/frameRate.js";

assert.equal(DEFAULT_FRAME_RATE_CAP, 30);
assert.equal(normalizeFrameRateCap(undefined), 30);
assert.equal(normalizeFrameRateCap("75"), 75);
assert.equal(normalizeFrameRateCap(10), FRAME_RATE_CAP_MIN);
assert.equal(normalizeFrameRateCap(999), FRAME_RATE_CAP_MAX);
assert.equal(frameRateCapIntervalMs(30), 1000 / 30);

assert.equal(shouldRunFrameForCap({ now: 16, lastFrameTime: 0, frameRateCap: 30 }), false);
assert.equal(shouldRunFrameForCap({ now: 33, lastFrameTime: 0, frameRateCap: 30 }), true);
assert.equal(shouldRunFrameForCap({ now: 17, lastFrameTime: 0, frameRateCap: 60 }), true);
assert.equal(shouldRunFrameForCap({ now: 0, lastFrameTime: Number.NaN, frameRateCap: 30 }), true);

console.log("frame rate tests ok");
