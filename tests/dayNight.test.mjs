import assert from "node:assert/strict";
import { DAY_LENGTH_SECONDS } from "../src/core/config.js";
import { World, WORLD_TICKS_PER_DAY } from "../src/world/world.js";

const world = new World(2024);

world.setTimeTicks(6000);
assert.equal(world.timeTicks, 6000);
assert.equal(world.timeOfDay, 0.25);
assert.equal(world.getSunAngle(), Math.PI / 2);

const daySkyBrightness = world.getSkyBrightness();
const dayAmbient = world.getAmbientBrightness();
const daySkyColor = world.getSkyColor();
const dayFogColor = world.getFogColor();

world.setTimeTicks(18000);
assert.equal(world.timeOfDay, 0.75);
assert.ok(world.getSkyBrightness() < daySkyBrightness * 0.5);
assert.ok(world.getAmbientBrightness() < dayAmbient);
assert.ok(world.getSkyColor()[2] < daySkyColor[2]);
assert.ok(world.getFogColor()[1] < dayFogColor[1]);

const spawnContext = world.getMobSpawningLightContext(0, 20, 0);
assert.equal(spawnContext.timeTicks, 18000);
assert.equal(spawnContext.isNight, true);
assert.equal(typeof spawnContext.skyLight, "number");
assert.equal(typeof spawnContext.blockLight, "number");
assert.equal(typeof spawnContext.effectiveSkyLight, "number");
assert.equal(typeof spawnContext.effectiveLight, "number");
assert.equal(typeof spawnContext.canSpawnHostileByLight, "boolean");
assert.equal(typeof spawnContext.weatherIntensity, "number");

const spawnLightWorld = new World(2025);
spawnLightWorld.getSkyLight = () => 15;
spawnLightWorld.getBlockLight = () => 0;
spawnLightWorld.setTimeTicks(6000);
const noonSpawnContext = spawnLightWorld.getMobSpawningLightContext(0, 20, 0);
assert.equal(noonSpawnContext.effectiveSkyLight, 15);
assert.equal(noonSpawnContext.effectiveLight, 15);
assert.equal(noonSpawnContext.canSpawnHostileByLight, false);
const noonRenderLight = spawnLightWorld.getEntityRenderLightContext(0, 20, 0);
assert.equal(noonRenderLight.skyLight, 15);
assert.equal(noonRenderLight.blockLight, 0);
assert.equal(noonRenderLight.brightness, 1);
spawnLightWorld.setTimeTicks(18000);
const nightSpawnContext = spawnLightWorld.getMobSpawningLightContext(0, 20, 0);
assert.ok(nightSpawnContext.effectiveSkyLight < noonSpawnContext.effectiveSkyLight);
assert.equal(nightSpawnContext.effectiveLight, nightSpawnContext.effectiveSkyLight);
assert.equal(nightSpawnContext.canSpawnHostileByLight, true);
const nightRenderLight = spawnLightWorld.getEntityRenderLightContext(0, 20, 0);
assert.ok(nightRenderLight.brightness < noonRenderLight.brightness);
assert.ok(nightRenderLight.brightness < 0.1);
spawnLightWorld.getBlockLight = () => 14;
const torchSpawnContext = spawnLightWorld.getMobSpawningLightContext(0, 20, 0);
assert.equal(torchSpawnContext.effectiveSkyLight, nightSpawnContext.effectiveSkyLight);
assert.equal(torchSpawnContext.effectiveLight, 14);
assert.equal(torchSpawnContext.canSpawnHostileByLight, false);
const torchRenderLight = spawnLightWorld.getEntityRenderLightContext(0, 20, 0);
assert.ok(torchRenderLight.brightness > nightRenderLight.brightness);
assert.ok(torchRenderLight.brightness > 0.9);

world.setTimeTicks(0);
world.update(DAY_LENGTH_SECONDS / 2);
assert.equal(world.timeTicks, WORLD_TICKS_PER_DAY / 2);
world.update(DAY_LENGTH_SECONDS / 2);
assert.equal(world.timeTicks, 0);
world.update(-DAY_LENGTH_SECONDS / 4);
assert.equal(world.timeTicks, WORLD_TICKS_PER_DAY * 0.75);

world.timeOfDay = 1.25;
assert.equal(world.timeTicks, 6000);

world.setWeather({ active: true, ticksRemaining: 1200, durationTicks: 2400, intensity: 1, sequence: 3 });
const stormSkyBrightness = world.getSkyBrightness();
assert.ok(stormSkyBrightness < daySkyBrightness, "storm brightness darkens daylight");
const weatherState = world.getWeatherState();
assert.equal(weatherState.active, true);
assert.equal(weatherState.precipitation, true);
assert.equal(weatherState.ticksRemaining, 1200);
assert.equal(weatherState.sequence, 3);

const saved = world.serialize();
assert.equal(saved.timeTicks, 6000);
assert.equal(saved.timeOfDay, 0.25);
assert.equal(saved.weather.active, true);
assert.equal(saved.weather.precipitation, true);

const restored = new World(1);
restored.import(saved);
assert.equal(restored.timeTicks, 6000);
assert.equal(restored.timeOfDay, 0.25);
assert.equal(restored.getWeatherState().active, true);
assert.equal(restored.getWeatherState().ticksRemaining, 1200);

const legacy = new World(1);
legacy.import({ seed: 1, timeOfDay: 0.5 });
assert.equal(legacy.timeTicks, WORLD_TICKS_PER_DAY / 2);
assert.equal(legacy.getWeatherState().active, false);

console.log("day/night tests ok");
