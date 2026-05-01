import assert from "node:assert/strict";
import {
  AUTO_GRAPHICS_SAMPLE_FRAMES,
  AUTO_GRAPHICS_RECOVERY_WINDOWS,
  createAutoGraphicsTunerState,
  updateAutoGraphicsTuner,
} from "../src/core/autoGraphics.js";
import {
  AUTO_GRAPHICS_PRESET,
  DEFAULT_AUTO_GRAPHICS_TIER,
  autoGraphicsTierSettings,
} from "../src/storage/settings.js";

const slowState = createAutoGraphicsTunerState();
let slowResult = { changed: false };
for (let index = 0; index < AUTO_GRAPHICS_SAMPLE_FRAMES; index += 1) {
  slowResult = updateAutoGraphicsTuner(slowState, {
    settings: autoGraphicsTierSettings(DEFAULT_AUTO_GRAPHICS_TIER),
    frameTimeMs: 38,
    frameWorkTimeMs: 34,
    frameBudgetMs: 1000 / 30,
    queuePressure: 0.2,
  });
}
assert.equal(slowResult.changed, true);
assert.equal(slowResult.settings.preset, AUTO_GRAPHICS_PRESET);
assert.equal(slowResult.tier, DEFAULT_AUTO_GRAPHICS_TIER - 1);
assert.equal(slowResult.reason, "over-budget");
assert.equal(
  slowResult.settings.renderDistance,
  autoGraphicsTierSettings(DEFAULT_AUTO_GRAPHICS_TIER).renderDistance,
  "first Auto downgrade preserves hard render distance",
);
assert.ok(
  slowResult.settings.generationBudget < autoGraphicsTierSettings(DEFAULT_AUTO_GRAPHICS_TIER).generationBudget,
  "first Auto downgrade reduces chunk/preload update capacity before render distance",
);
assert.ok(
  autoGraphicsTierSettings(0).renderDistance < slowResult.settings.renderDistance,
  "deeper Auto downgrade can still reduce hard render distance",
);

const fastState = createAutoGraphicsTunerState();
let fastResult = { changed: false };
for (let window = 0; window < AUTO_GRAPHICS_RECOVERY_WINDOWS; window += 1) {
  for (let index = 0; index < AUTO_GRAPHICS_SAMPLE_FRAMES; index += 1) {
    fastResult = updateAutoGraphicsTuner(fastState, {
      settings: autoGraphicsTierSettings(0),
      frameTimeMs: 30,
      frameWorkTimeMs: 12,
      frameBudgetMs: 1000 / 30,
      queuePressure: 0.1,
    });
  }
}
assert.equal(fastResult.changed, true);
assert.equal(fastResult.tier, 1);
assert.equal(fastResult.reason, "recovering");

const inactiveState = createAutoGraphicsTunerState();
const inactiveResult = updateAutoGraphicsTuner(inactiveState, {
  settings: { preset: "balanced" },
  frameTimeMs: 50,
  frameWorkTimeMs: 50,
  frameBudgetMs: 1000 / 30,
});
assert.equal(inactiveResult.changed, false);
assert.equal(inactiveState.lastReason, "inactive");

console.log("auto graphics tests ok");
