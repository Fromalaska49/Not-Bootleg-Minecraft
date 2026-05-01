import assert from "node:assert/strict";
import {
  TERRAIN_REVIEW_BASELINE_SEEDS,
  TERRAIN_REVIEW_CHECK_VERSION,
  TERRAIN_REVIEW_FIXTURE,
  TERRAIN_REVIEW_RUGGEDNESS_GROUPS,
  TERRAIN_REVIEW_ROUTES,
  TERRAIN_REVIEW_SCREENSHOT_CHECKLIST,
  TERRAIN_REVIEW_TRANSITION_TYPES,
  formatTerrainReviewRouteChecklist,
  formatTerrainReviewReport,
  runTerrainReview,
} from "../src/core/terrainReview.js";
import { WORLDGEN_VERSION, World } from "../src/world/world.js";

const result = runTerrainReview();

assert.equal(result.version, TERRAIN_REVIEW_CHECK_VERSION);
assert.equal(result.worldgenVersion, WORLDGEN_VERSION);
assert.deepEqual(result.seeds, TERRAIN_REVIEW_BASELINE_SEEDS);
assert.equal(result.routes.length, TERRAIN_REVIEW_ROUTES.length);
assert.equal(result.screenshotChecklist.length, TERRAIN_REVIEW_SCREENSHOT_CHECKLIST.length);
assert.ok(result.seeds.includes(1), "baseline includes seed 1");
assert.ok(result.seeds.includes(2028), "baseline includes seed 2028");
assert.ok(result.seeds.includes(5303), "baseline includes seed 5303");
assert.equal(result.regions.length, TERRAIN_REVIEW_FIXTURE.regions.length);
assert.deepEqual(result.heightDeltaSpacings, [1, 2, 4, 16]);
assert.equal(result.runs.length, result.seeds.length * result.regions.length);

for (const spacing of result.heightDeltaSpacings) {
  const bucket = result.aggregate.heightDeltas[String(spacing)];
  assert.ok(bucket, `spacing ${spacing} bucket exists`);
  assert.ok(bucket.all.count > 0, `spacing ${spacing} has height delta samples`);
  assert.ok(bucket.all.max >= bucket.all.p95, `spacing ${spacing} percentile ordering is valid`);
  assert.ok(Object.keys(bucket.byBiome).length > 0, `spacing ${spacing} has per-biome samples`);
}

const spacingOne = result.aggregate.heightDeltas["1"];
for (const transitionType of TERRAIN_REVIEW_TRANSITION_TYPES) {
  assert.ok(spacingOne.transitions[transitionType], `${transitionType} transition bucket exists`);
  assert.ok(Number.isFinite(spacingOne.transitions[transitionType].count), `${transitionType} count is numeric`);
}
assert.ok(spacingOne.transitions.biomeEdge.count > 0, "biome edge transitions are sampled");
assert.ok(spacingOne.transitions.riverbank.count > 0, "riverbank transitions are sampled");
assert.ok(spacingOne.transitions.shoreline.count > 0, "shoreline transitions are sampled");
assert.ok(spacingOne.transitions.ravineEdge.count > 0, "ravine edge transitions are sampled");

for (const group of TERRAIN_REVIEW_RUGGEDNESS_GROUPS) {
  const summary = result.aggregate.ruggedness[group.id];
  assert.ok(summary, `${group.id} ruggedness group exists`);
  assert.equal(summary.available, group.available);
  assert.ok(Number.isFinite(summary.slope1.p95), `${group.id} slope p95 is numeric`);
}
assert.ok(result.aggregate.ruggedness.extremeHills.samples > 0, "Extreme Hills ruggedness is sampled");
assert.ok(result.aggregate.ruggedness.mesa.samples > 0, "Mesa ruggedness is sampled");
assert.equal(result.aggregate.ruggedness.amplified.available, false, "Amplified is tracked as a pending optional profile");

assert.ok(result.aggregate.caves.undergroundSamples > 0, "cave harness samples underground nodes");
assert.ok(result.aggregate.caves.caveSamples > 0, "cave harness finds cave samples");
assert.ok(result.aggregate.caves.entranceColumns > 1284, "branching cave systems increase fixed-seed entrance count");
assert.ok(result.aggregate.caves.connectedRegionCount > 0, "cave harness estimates connected regions");
assert.ok(result.aggregate.caves.connectedEdgeLengthBlocks > 0, "cave harness estimates connected length");
assert.ok(result.aggregate.caves.connectedEdgeLengthBlocks > 64000, "branching cave systems preserve long connected paths");
assert.ok(result.aggregate.caves.caveDensity < 0.22, "cave density remains bounded");

const expectedRouteIds = [
  "plains-spawn",
  "river-valley",
  "forest-hills",
  "extreme-hills-edge",
  "mesa-plateau-edge",
  "savanna-plateau",
  "cave-heavy-region",
  "ravine",
  "ocean-shore",
  "stone-beach",
];
assert.deepEqual(TERRAIN_REVIEW_ROUTES.map((route) => route.id), expectedRouteIds);

for (const route of TERRAIN_REVIEW_ROUTES) {
  const world = new World(route.seed);
  const explanation = world.explainTerrainColumn(route.position[0], route.position[2], {
    y: route.position[1],
  });
  assert.equal(explanation.biome.key, route.expectedBiomeKey, `${route.id} expected biome remains stable`);
  assert.equal(typeof route.expectedConcern, "string");
  assert.ok(route.expectedConcern.length > 0, `${route.id} records an expected terrain concern`);
  assert.ok(Number.isFinite(route.yaw), `${route.id} records yaw`);
  assert.ok(Number.isFinite(route.pitch), `${route.id} records pitch`);
  assert.ok(Number.isFinite(explanation.height), `${route.id} reports height`);
  assert.ok(Number.isFinite(explanation.localSlope), `${route.id} reports local slope`);
  assert.ok(Number.isFinite(explanation.density.sample), `${route.id} reports density`);
  assert.ok(Number.isFinite(explanation.density.surfaceDepth), `${route.id} reports surface depth`);
  assert.ok(Number.isFinite(explanation.river.channelStrength), `${route.id} reports river strength`);
  assert.ok(Number.isFinite(explanation.shore.mask), `${route.id} reports shore mask`);
  assert.ok(Number.isFinite(explanation.mountain.mask), `${route.id} reports mountain mask`);
  assert.ok(explanation.surface.topBlock.key, `${route.id} reports surface material`);
  assert.ok(Array.isArray(explanation.factors), `${route.id} reports explanation factors`);
  assert.ok(explanation.factors.length > 0, `${route.id} has explanation factors`);
}

const caveRoute = TERRAIN_REVIEW_ROUTES.find((route) => route.id === "cave-heavy-region");
const caveExplanation = new World(caveRoute.seed).explainTerrainColumn(caveRoute.position[0], caveRoute.position[2], {
  y: caveRoute.position[1],
});
assert.equal(caveExplanation.carver.atSampleY, "cave", "cave route explains cave carving");

const ravineRoute = TERRAIN_REVIEW_ROUTES.find((route) => route.id === "ravine");
const ravineExplanation = new World(ravineRoute.seed).explainTerrainColumn(ravineRoute.position[0], ravineRoute.position[2], {
  y: ravineRoute.position[1],
});
assert.equal(ravineExplanation.carver.atSampleY, "ravine", "ravine route explains ravine carving");

const report = formatTerrainReviewReport(result);
assert.match(report, /Terrain generation review/);
assert.match(report, new RegExp(`Worldgen version: ${WORLDGEN_VERSION}`));
assert.match(report, /Review routes/);
assert.match(report, /plains-spawn/);
assert.match(report, /Aggregate height deltas/);
assert.match(report, /Transition deltas/);
assert.match(report, /Ruggedness groups/);
assert.match(report, /Caves/);

const checklist = formatTerrainReviewRouteChecklist();
assert.match(checklist, /Terrain review screenshot checklist/);
assert.match(checklist, /debug HUD/);
assert.match(checklist, /stone-beach/);

console.log("terrain review tests ok");
