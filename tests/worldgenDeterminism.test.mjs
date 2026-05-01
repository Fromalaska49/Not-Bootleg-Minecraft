import assert from "node:assert/strict";
import {
  WORLDGEN_DETERMINISM_CHECK_VERSION,
  WORLDGEN_DETERMINISM_FIXTURE,
  formatWorldgenDeterminismReport,
  runWorldgenDeterminismCheck,
} from "../src/core/worldgenDeterminismCheck.js";
import { WORLDGEN_VERSION } from "../src/world/world.js";

const result = runWorldgenDeterminismCheck();

assert.equal(result.version, WORLDGEN_DETERMINISM_CHECK_VERSION);
assert.equal(result.worldgenVersion, WORLDGEN_VERSION);
assert.equal(result.seed, WORLDGEN_DETERMINISM_FIXTURE.seed);
assert.equal(result.passed, true);
assert.equal(result.repeatResults.length, WORLDGEN_DETERMINISM_FIXTURE.chunks.length);
assert.equal(result.orderResults.length, WORLDGEN_DETERMINISM_FIXTURE.orders.length);
assert.equal(result.repeatResults.every((entry) => entry.passed), true);
assert.equal(result.orderResults.every((entry) => entry.passed), true);

const decoratedCounts = stageCounts(result.baseline.decorated);
const generatedCounts = stageCounts(result.baseline.generated);
const firstDecorated = result.baseline.decorated["125,-32"];
assert.ok(firstDecorated.chunkHash.count > 0, "chunk hashes are included");
assert.ok(firstDecorated.stageHashes.biomes.count > 0, "stage hashes are included");
assert.ok(decoratedCounts.biomes > 0, "biome decisions are included");
assert.ok(decoratedCounts.surface > 0, "surface signatures are included");
assert.ok(decoratedCounts.caves > 0, "cave signatures are included");
assert.ok(decoratedCounts.ravines > 0, "ravine signatures are included");
assert.ok(decoratedCounts.ores > 0, "ore signatures are included");
assert.ok(decoratedCounts.decorations > 0, "decoration signatures are included");
assert.ok(decoratedCounts.structures > 0, "structure signatures are included");
assert.ok(generatedCounts.structureCandidates > 0, "structure candidate signatures are included");
assert.ok(decoratedCounts.lightSources > 0, "light-source signatures are included");
assert.ok(decoratedCounts.boundaries > 0, "chunk boundary signatures are included");

const report = formatWorldgenDeterminismReport(result);
assert.match(report, /Worldgen determinism check/);
assert.match(report, new RegExp(`Worldgen version: ${WORLDGEN_VERSION}`));
assert.match(report, /PASS deterministic world generation/);
assert.match(report, /Hash changes are deliberate only when paired with a worldgen version change/);
assert.match(report, /center-first/);
assert.match(report, /reverse/);
assert.match(report, /chunk=/);
assert.match(report, /stages/);
assert.match(report, /decorations=/);
assert.match(report, /ravines=/);
assert.match(report, /structures=/);
assert.match(report, /structureCandidates=/);
assert.match(report, /lightSources=/);
assert.match(report, /boundaries=/);

console.log("worldgen determinism tests ok");

function stageCounts(snapshots) {
  const counts = {};
  for (const signature of Object.values(snapshots)) {
    for (const [category, stageHash] of Object.entries(signature.stageHashes)) {
      counts[category] = (counts[category] ?? 0) + stageHash.count;
    }
  }
  return counts;
}
