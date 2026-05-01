import assert from "node:assert/strict";
import {
  writePrecipitationVertices,
  writeSkyObjectVertices,
} from "../src/render/renderer.js";
import { World } from "../src/world/world.js";
import { BiomeId } from "../src/world/biomes.js";

const camera = {
  position: [0, 80, 0],
  yaw: 0,
  pitch: 0,
};

const skyVertices = new Float32Array((2 + 64) * 6 * 3);
const skyRanges = {};
const noonCount = writeSkyObjectVertices(skyVertices, skyRanges, camera, 0.25, 1, 0);
assert.ok(noonCount >= 6, "sun quad is written");
assert.equal(skyRanges.sunCount, 6);
assert.equal(skyRanges.starCount, 0, "stars are hidden at noon");

const nightCount = writeSkyObjectVertices(skyVertices, skyRanges, camera, 0.75, 0.1, 0);
assert.ok(nightCount > noonCount, "stars are added at night");
assert.equal(skyRanges.moonCount, 6);
assert.ok(skyRanges.starCount > 0);
assert.ok(skyRanges.starAlpha > 0);

const stormNightCount = writeSkyObjectVertices(skyVertices, skyRanges, camera, 0.75, 0.1, 1);
assert.equal(stormNightCount, nightCount, "storm keeps the same sky geometry");
assert.ok(skyRanges.starAlpha < 1, "storm reduces star visibility");

const rainyWorld = new World(123);
rainyWorld.setWeather({ active: true, intensity: 1, ticksRemaining: 2000, durationTicks: 4000 });
rainyWorld.getBiomeIdAt = () => BiomeId.PLAINS;
const precipitationVertices = new Float32Array(121 * 4 * 3);
const precipitationRanges = {};
const rainCount = writePrecipitationVertices(
  precipitationVertices,
  precipitationRanges,
  camera,
  rainyWorld,
  rainyWorld.getWeatherState(),
);
assert.ok(rainCount > 0, "rain vertices are written in temperate biomes");
assert.ok(precipitationRanges.rainCount > 0);
assert.equal(precipitationRanges.snowCount, 0);

const snowyWorld = new World(123);
snowyWorld.setWeather({ active: true, intensity: 1, ticksRemaining: 2000, durationTicks: 4000 });
snowyWorld.getBiomeIdAt = () => BiomeId.ICE_PLAINS;
const snowCount = writePrecipitationVertices(
  precipitationVertices,
  precipitationRanges,
  camera,
  snowyWorld,
  snowyWorld.getWeatherState(),
);
assert.ok(snowCount > 0, "snow vertices are written in cold biomes");
assert.equal(precipitationRanges.rainCount, 0);
assert.ok(precipitationRanges.snowCount > 0);

const dryWorld = new World(123);
dryWorld.setWeather({ active: true, intensity: 1, ticksRemaining: 2000, durationTicks: 4000 });
dryWorld.getBiomeIdAt = () => BiomeId.DESERT;
const dryCount = writePrecipitationVertices(
  precipitationVertices,
  precipitationRanges,
  camera,
  dryWorld,
  dryWorld.getWeatherState(),
);
assert.equal(dryCount, 0, "dry biomes suppress precipitation visuals");

console.log("sky/weather tests ok");
