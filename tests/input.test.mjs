import assert from "node:assert/strict";
import {
  Action,
  ALL_ACTIONS,
  DEFAULT_KEY_BINDINGS,
  normalizeKeyBindings,
} from "../src/input/actions.js";
import { Input } from "../src/input/input.js";
import { InputMode } from "../src/input/modes.js";
import {
  AUTO_GRAPHICS_PRESET,
  AUTO_GRAPHICS_TIERS,
  DEFAULT_AUTO_GRAPHICS_TIER,
  GRAPHICS_SETTING_SUPPORT,
  GRAPHICS_PRESETS,
  autoGraphicsTierSettings,
  loadAudioSettings,
  loadGraphicsSettings,
  loadGameplaySettings,
  loadKeyBindings,
  saveAudioSettings,
  saveGraphicsSettings,
  saveGameplaySettings,
  saveKeyBindings,
  normalizeGraphicsSettings,
} from "../src/storage/settings.js";

class TestEventTarget {
  constructor() {
    this.listeners = new Map();
    this.pointerLockElement = null;
  }

  addEventListener(type, listener) {
    const listeners = this.listeners.get(type) || [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }

  dispatchEvent(event) {
    for (const listener of this.listeners.get(event.type) || []) {
      listener(event);
    }
  }
}

class MemoryLocalStorage {
  constructor() {
    this.values = new Map();
  }

  getItem(key) {
    return this.values.has(key) ? this.values.get(key) : null;
  }

  setItem(key, value) {
    this.values.set(key, String(value));
  }

  clear() {
    this.values.clear();
  }
}

function createEvent(type, init = {}) {
  return {
    type,
    repeat: false,
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
    ...init,
  };
}

function dispatch(target, type, init = {}) {
  const event = createEvent(type, init);
  target.dispatchEvent(event);
  return event;
}

function installDom() {
  const documentTarget = new TestEventTarget();
  const canvas = new TestEventTarget();

  documentTarget.exitPointerLock = () => {
    documentTarget.pointerLockElement = null;
    dispatch(documentTarget, "pointerlockchange");
  };

  canvas.requestPointerLock = () => {
    documentTarget.pointerLockElement = canvas;
    dispatch(documentTarget, "pointerlockchange");
  };

  globalThis.document = documentTarget;
  return { canvas, documentTarget };
}

globalThis.localStorage = new MemoryLocalStorage();

for (const action of ALL_ACTIONS) {
  assert.ok(DEFAULT_KEY_BINDINGS[action]?.length > 0, `${action} has a default binding`);
}
assert.deepEqual(DEFAULT_KEY_BINDINGS[Action.DEBUG], [{ type: "keyboard", code: "F3" }]);
assert.deepEqual(DEFAULT_KEY_BINDINGS[Action.TOGGLE_HUD], [{ type: "keyboard", code: "F1" }]);

const normalized = normalizeKeyBindings({
  [Action.FORWARD]: [{ type: "keyboard", code: "ArrowUp" }],
  [Action.ATTACK]: [{ type: "mouse", button: 2 }],
  [Action.BACK]: [{ type: "keyboard" }],
});
assert.deepEqual(normalized[Action.FORWARD], [{ type: "keyboard", code: "ArrowUp" }]);
assert.deepEqual(normalized[Action.ATTACK], [{ type: "mouse", button: 2 }]);
assert.deepEqual(normalized[Action.BACK], DEFAULT_KEY_BINDINGS[Action.BACK]);

assert.equal(saveKeyBindings(normalized), true);
assert.deepEqual(loadKeyBindings()[Action.FORWARD], [{ type: "keyboard", code: "ArrowUp" }]);
assert.deepEqual(loadKeyBindings()[Action.ATTACK], [{ type: "mouse", button: 2 }]);

assert.equal(loadGraphicsSettings().preset, "low");
assert.equal(saveGraphicsSettings({ preset: "low" }), true);
assert.deepEqual(loadGraphicsSettings(), {
  preset: "low",
  renderDistance: GRAPHICS_PRESETS.low.renderDistance,
  simulationDistance: GRAPHICS_PRESETS.low.simulationDistance,
  generationBudget: GRAPHICS_PRESETS.low.generationBudget,
  decorationBudget: GRAPHICS_PRESETS.low.decorationBudget,
  lightingBudget: GRAPHICS_PRESETS.low.lightingBudget,
  meshBuildBudget: GRAPHICS_PRESETS.low.meshBuildBudget,
  meshUploadBudget: GRAPHICS_PRESETS.low.meshUploadBudget,
  saveBudget: GRAPHICS_PRESETS.low.saveBudget,
  workerCount: GRAPHICS_PRESETS.low.workerCount,
  frameRateCap: GRAPHICS_PRESETS.low.frameRateCap,
  pixelRatioCap: GRAPHICS_PRESETS.low.pixelRatioCap,
  terrainQuality: GRAPHICS_PRESETS.low.terrainQuality,
  particles: GRAPHICS_PRESETS.low.particles,
  fancyLeaves: GRAPHICS_PRESETS.low.fancyLeaves,
  smoothLighting: GRAPHICS_PRESETS.low.smoothLighting,
  clouds: GRAPHICS_PRESETS.low.clouds,
  weather: GRAPHICS_PRESETS.low.weather,
  fog: GRAPHICS_PRESETS.low.fog,
  sectionOcclusion: GRAPHICS_PRESETS.low.sectionOcclusion,
});
for (const key of [
  "renderDistance",
  "simulationDistance",
  "generationBudget",
  "decorationBudget",
  "lightingBudget",
  "meshBuildBudget",
  "meshUploadBudget",
  "saveBudget",
  "pixelRatioCap",
]) {
  assert.ok(GRAPHICS_PRESETS.low[key] <= GRAPHICS_PRESETS.medium[key], `low ${key} <= medium`);
  assert.ok(GRAPHICS_PRESETS.low[key] <= GRAPHICS_PRESETS.high[key], `low ${key} <= high`);
  assert.ok(GRAPHICS_PRESETS.high[key] <= GRAPHICS_PRESETS.ultra[key], `high ${key} <= ultra`);
  for (const tier of AUTO_GRAPHICS_TIERS) {
    assert.ok(GRAPHICS_PRESETS.low[key] <= tier[key], `low ${key} <= auto tier ${tier.autoTier}`);
  }
}
for (const key of [
  "particles",
  "fancyLeaves",
  "smoothLighting",
  "clouds",
  "weather",
  "fog",
  "sectionOcclusion",
]) {
  assert.equal(GRAPHICS_PRESETS.low[key], false, `low disables ${key}`);
}
assert.equal(GRAPHICS_PRESETS.low.terrainQuality, "low");
assert.equal(GRAPHICS_PRESETS.low.lightingBudget, 0);
assert.equal(GRAPHICS_PRESETS.medium.particles, false);
assert.equal(GRAPHICS_PRESETS.high.particles, false);
assert.equal(GRAPHICS_PRESETS.ultra.particles, true);
for (const key of [
  "renderDistance",
  "simulationDistance",
  "generationBudget",
  "decorationBudget",
  "lightingBudget",
  "meshBuildBudget",
  "meshUploadBudget",
  "saveBudget",
  "workerCount",
  "frameRateCap",
  "pixelRatioCap",
  "terrainQuality",
  "particles",
  "fancyLeaves",
  "smoothLighting",
  "clouds",
  "weather",
  "fog",
  "sectionOcclusion",
]) {
  assert.equal(
    GRAPHICS_PRESETS.low[key],
    AUTO_GRAPHICS_TIERS[0][key],
    `low ${key} matches the auto minimum tier`,
  );
}
assert.equal(saveGraphicsSettings({ preset: "low", renderDistance: 9, pixelRatioCap: 99 }), true);
assert.equal(loadGraphicsSettings().preset, "custom");
assert.equal(loadGraphicsSettings().renderDistance, 9);
assert.equal(loadGraphicsSettings().pixelRatioCap, 3);
assert.equal(saveGraphicsSettings({ preset: "medium", frameRateCap: 75 }), true);
assert.equal(loadGraphicsSettings().preset, "custom");
assert.equal(loadGraphicsSettings().frameRateCap, 75);
assert.equal(saveGraphicsSettings({ preset: "balanced" }), true);
assert.equal(loadGraphicsSettings().preset, "medium");
assert.equal(saveGraphicsSettings({ preset: "medium", particles: true }), true);
assert.equal(loadGraphicsSettings().particles, true);
assert.equal(loadGraphicsSettings().preset, "custom");
assert.equal(saveGraphicsSettings({ preset: "ultra" }), true);
assert.equal(loadGraphicsSettings().particles, true);
assert.equal(loadGraphicsSettings().preset, "ultra");
assert.equal(saveGraphicsSettings({ preset: AUTO_GRAPHICS_PRESET }), true);
const autoGraphics = loadGraphicsSettings();
assert.equal(autoGraphics.preset, AUTO_GRAPHICS_PRESET);
assert.equal(autoGraphics.autoTier, DEFAULT_AUTO_GRAPHICS_TIER);
assert.equal(autoGraphics.renderDistance, AUTO_GRAPHICS_TIERS[DEFAULT_AUTO_GRAPHICS_TIER].renderDistance);
assert.equal(autoGraphics.pixelRatioCap, AUTO_GRAPHICS_TIERS[DEFAULT_AUTO_GRAPHICS_TIER].pixelRatioCap);
assert.equal(autoGraphics.smoothLighting, false);
assert.equal(autoGraphics.clouds, false);
assert.equal(autoGraphics.weather, false);
assert.deepEqual(autoGraphicsTierSettings(0), {
  preset: AUTO_GRAPHICS_PRESET,
  autoTier: 0,
  renderDistance: AUTO_GRAPHICS_TIERS[0].renderDistance,
  simulationDistance: AUTO_GRAPHICS_TIERS[0].simulationDistance,
  generationBudget: AUTO_GRAPHICS_TIERS[0].generationBudget,
  decorationBudget: AUTO_GRAPHICS_TIERS[0].decorationBudget,
  lightingBudget: AUTO_GRAPHICS_TIERS[0].lightingBudget,
  meshBuildBudget: AUTO_GRAPHICS_TIERS[0].meshBuildBudget,
  meshUploadBudget: AUTO_GRAPHICS_TIERS[0].meshUploadBudget,
  saveBudget: AUTO_GRAPHICS_TIERS[0].saveBudget,
  workerCount: AUTO_GRAPHICS_TIERS[0].workerCount,
  frameRateCap: AUTO_GRAPHICS_TIERS[0].frameRateCap,
  pixelRatioCap: AUTO_GRAPHICS_TIERS[0].pixelRatioCap,
  terrainQuality: AUTO_GRAPHICS_TIERS[0].terrainQuality,
  particles: AUTO_GRAPHICS_TIERS[0].particles,
  fancyLeaves: AUTO_GRAPHICS_TIERS[0].fancyLeaves,
  smoothLighting: AUTO_GRAPHICS_TIERS[0].smoothLighting,
  clouds: AUTO_GRAPHICS_TIERS[0].clouds,
  weather: AUTO_GRAPHICS_TIERS[0].weather,
  fog: AUTO_GRAPHICS_TIERS[0].fog,
  sectionOcclusion: AUTO_GRAPHICS_TIERS[0].sectionOcclusion,
});
assert.equal(saveGraphicsSettings({ ...autoGraphics, renderDistance: 9 }), true);
assert.equal(loadGraphicsSettings().preset, "custom");
assert.equal(loadGraphicsSettings().autoTier, undefined);

assert.deepEqual(normalizeGraphicsSettings({
  preset: "high",
  renderDistance: Number.POSITIVE_INFINITY,
  simulationDistance: -10,
  generationBudget: "4.7",
  decorationBudget: undefined,
  lightingBudget: null,
  meshBuildBudget: "6",
  meshUploadBudget: "bad",
  saveBudget: 999,
  workerCount: 99,
  frameRateCap: 999,
  pixelRatioCap: 0,
  particles: "yes",
  fancyLeaves: false,
}), {
  preset: "custom",
  renderDistance: GRAPHICS_PRESETS.high.renderDistance,
  simulationDistance: 1,
  generationBudget: 5,
  decorationBudget: GRAPHICS_PRESETS.high.decorationBudget,
  lightingBudget: 0,
  meshBuildBudget: 6,
  meshUploadBudget: GRAPHICS_PRESETS.high.meshUploadBudget,
  saveBudget: 256,
  workerCount: 8,
  frameRateCap: 240,
  pixelRatioCap: 0.5,
  terrainQuality: GRAPHICS_PRESETS.high.terrainQuality,
  particles: GRAPHICS_PRESETS.high.particles,
  fancyLeaves: false,
  smoothLighting: GRAPHICS_PRESETS.high.smoothLighting,
  clouds: GRAPHICS_PRESETS.high.clouds,
  weather: GRAPHICS_PRESETS.high.weather,
  fog: GRAPHICS_PRESETS.high.fog,
  sectionOcclusion: GRAPHICS_PRESETS.high.sectionOcclusion,
});
assert.equal(GRAPHICS_SETTING_SUPPORT.particles, true);
assert.equal(GRAPHICS_SETTING_SUPPORT.clouds, true);
assert.equal(GRAPHICS_SETTING_SUPPORT.weather, true);
assert.equal(GRAPHICS_SETTING_SUPPORT.sectionOcclusion, true);
assert.equal(GRAPHICS_SETTING_SUPPORT.terrainQuality, true);

assert.deepEqual(loadGameplaySettings(), {
  mouseSensitivity: 1,
  fovDegrees: 70,
  invertMouse: false,
  viewBobbing: true,
});
assert.equal(saveGameplaySettings({
  mouseSensitivity: 4,
  fovDegrees: 10,
  invertMouse: true,
  viewBobbing: false,
}), true);
assert.deepEqual(loadGameplaySettings(), {
  mouseSensitivity: 3,
  fovDegrees: 50,
  invertMouse: true,
  viewBobbing: false,
});

assert.deepEqual(loadAudioSettings(), {
  masterVolume: 1,
  musicVolume: 0.7,
  sfxVolume: 1,
  muted: false,
});
assert.equal(saveAudioSettings({
  masterVolume: 2,
  musicVolume: 0.25,
  sfxVolume: -1,
  muted: true,
}), true);
assert.deepEqual(loadAudioSettings(), {
  masterVolume: 1,
  musicVolume: 0.25,
  sfxVolume: 0,
  muted: true,
});

{
  const { canvas, documentTarget } = installDom();
  const input = new Input(canvas, DEFAULT_KEY_BINDINGS, InputMode.PAUSE);

  const movement = dispatch(documentTarget, "keydown", { code: "KeyW" });
  assert.equal(input.isActionDown(Action.FORWARD), false);
  assert.equal(movement.defaultPrevented, false);

  const pause = dispatch(documentTarget, "keydown", { code: "Escape" });
  assert.equal(input.consumeActionPress(Action.PAUSE), true);
  assert.equal(input.consumeActionPress(Action.PAUSE), false);
  assert.equal(pause.defaultPrevented, true);
}

{
  const { canvas, documentTarget } = installDom();
  const input = new Input(canvas, DEFAULT_KEY_BINDINGS, InputMode.GAMEPLAY);

  const forward = dispatch(documentTarget, "keydown", { code: "KeyW" });
  assert.equal(input.isActionDown(Action.FORWARD), true);
  assert.equal(input.consumeActionPress(Action.FORWARD), true);
  assert.equal(input.consumeActionPress(Action.FORWARD), false);
  assert.equal(forward.defaultPrevented, true);

  dispatch(documentTarget, "keyup", { code: "KeyW" });
  assert.equal(input.isActionDown(Action.FORWARD), false);

  dispatch(documentTarget, "keydown", { code: "KeyW" });
  assert.equal(input.isActionDown(Action.FORWARD), true);
  input.setMode(InputMode.PAUSE);
  assert.equal(input.isActionDown(Action.FORWARD), false);

  input.setMode(InputMode.GAMEPLAY);
  input.setKeyBindings({
    ...DEFAULT_KEY_BINDINGS,
    [Action.FORWARD]: [{ type: "keyboard", code: "ArrowUp" }],
  }, false);
  dispatch(documentTarget, "keydown", { code: "KeyW" });
  assert.equal(input.isActionDown(Action.FORWARD), false);

  dispatch(documentTarget, "keydown", { code: "ArrowUp" });
  assert.equal(input.isActionDown(Action.FORWARD), true);
  assert.equal(input.consumeActionPress(Action.FORWARD), true);

  input.setKeyBindings(DEFAULT_KEY_BINDINGS, false);
  assert.equal(input.isActionDown(Action.FORWARD), false);
}

{
  const { canvas, documentTarget } = installDom();
  const input = new Input(canvas, DEFAULT_KEY_BINDINGS, InputMode.GAMEPLAY);

  const lockClick = dispatch(canvas, "mousedown", { button: 0 });
  assert.equal(documentTarget.pointerLockElement, canvas);
  assert.equal(input.locked, true);
  assert.equal(lockClick.defaultPrevented, true);
  assert.equal(input.consumeActionPress(Action.ATTACK), false);

  const attack = dispatch(canvas, "mousedown", { button: 0 });
  assert.equal(input.isActionDown(Action.ATTACK), true);
  assert.equal(input.consumeActionPress(Action.ATTACK), true);
  assert.equal(attack.defaultPrevented, true);

  dispatch(documentTarget, "mouseup", { button: 0 });
  assert.equal(input.isActionDown(Action.ATTACK), false);

  dispatch(documentTarget, "mousemove", { movementX: 6, movementY: -4 });
  assert.deepEqual(input.consumePointerDelta(), [6, -4]);
  assert.deepEqual(input.consumePointerDelta(), [0, 0]);

  const wheel = dispatch(canvas, "wheel", { deltaY: 120 });
  assert.equal(input.consumeWheelDelta(), 1);
  assert.equal(wheel.defaultPrevented, true);

  input.setMode(InputMode.PAUSE);
  assert.equal(input.locked, false);
  assert.equal(documentTarget.pointerLockElement, null);
}

{
  const { canvas } = installDom();
  const input = new Input(canvas, DEFAULT_KEY_BINDINGS, InputMode.GAMEPLAY);
  canvas.requestPointerLock = () => Promise.reject(new Error("denied"));

  assert.equal(await input.requestLock(), false);
}

console.log("input tests ok");
