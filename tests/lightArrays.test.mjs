import assert from "node:assert/strict";
import { ChunkActivityClass } from "../src/core/chunkPreload.js";
import { WORLD_HEIGHT } from "../src/core/config.js";
import { BlockId } from "../src/world/blocks.js";
import { Chunk, MAX_LIGHT_LEVEL, SectionDirtyFlag } from "../src/world/chunk.js";
import { World } from "../src/world/world.js";

const chunk = new Chunk(0, 0);
assert.equal(chunk.setSkyLightLocal(2, 20, 3, 99), true);
assert.equal(chunk.getSkyLightLocal(2, 20, 3), MAX_LIGHT_LEVEL);
assert.equal(chunk.getSection(1).saveDirty, true);
assert.equal(chunk.getSection(1).lightDirty, false);
assert.equal(chunk.setBlockLightLocal(2, 20, 3, 8), true);
assert.equal(chunk.getBlockLightLocal(2, 20, 3), 8);
assert.equal(chunk.clearLight(), true);
assert.equal(chunk.getSkyLightLocal(2, 20, 3), 0);
assert.equal(chunk.getBlockLightLocal(2, 20, 3), 0);

const world = new World(1);
world.ensureChunk(0, 0);
world.clearLightUpdateQueue();
assert.equal(world.setBlock(1, 250, 1, BlockId.STONE), true);
assert.ok(world.getLightStats().queue > 0);
assert.ok(world.getChunk(0, 0).getSection(15).lightDirty);

const litChunk = world.getChunk(0, 0);
assert.equal(litChunk.setSkyLightLocal(1, 250, 1, 31), true);
assert.equal(world.getSkyLight(1, 250, 1), MAX_LIGHT_LEVEL);
assert.equal(world.getBlockLight(1, 250, 1), 0);
const litRecords = world.serializeDirtyChunkSectionRecords({ worldId: "test" });
const litRecord = litRecords.find((record) => record.cx === 0 && record.cz === 0 && record.sy === 15);
assert.ok(litRecord);
assert.ok(Array.isArray(litRecord.skyLight));

world.markChunkSectionRecordsSaved(litRecords);
assert.deepEqual(world.serializeDirtyChunkSectionRecords({ worldId: "test" }), []);

const recordWorld = new World(3);
recordWorld.import({ chunkSections: litRecords });
assert.equal(recordWorld.getSkyLight(1, 250, 1), MAX_LIGHT_LEVEL);
assert.equal(recordWorld.getBlockLight(1, 250, 1), 0);

assert.equal(litChunk.clearSkyLight(), true);
const clearRecords = world.serializeDirtyChunkSectionRecords({ worldId: "test" });
const clearRecord = clearRecords.find((record) => record.cx === 0 && record.cz === 0 && record.sy === 15);
assert.ok(clearRecord);
assert.equal(clearRecord.skyLight, null);
assert.equal(clearRecord.blockLight, null);

world.markChunkSectionRecordsSaved(clearRecords);
assert.deepEqual(world.serializeDirtyChunkSectionRecords({ worldId: "test" }), []);

const emptyWorld = new World(2);
const emptyChunk = emptyWorld.ensureChunk(0, 0);
emptyWorld.clearLightUpdateQueue();
assert.equal(emptyChunk.setSkyLightLocal(1, 250, 1, 12), true);
const emptyLightRecords = emptyWorld.serializeDirtyChunkSectionRecords({ worldId: "test" });
emptyWorld.markChunkSectionRecordsSaved(emptyLightRecords);
assert.ok(emptyChunk.getSection(15));

assert.equal(emptyChunk.clearSkyLight(), true);
assert.ok(emptyChunk.getSection(15));
const emptyClearRecords = emptyWorld.serializeDirtyChunkSectionRecords({ worldId: "test" });
const emptyClearRecord = emptyClearRecords.find((record) => record.cx === 0 && record.cz === 0 && record.sy === 15);
assert.ok(emptyClearRecord);
assert.equal(emptyClearRecord.skyLight, null);
emptyWorld.markChunkSectionRecordsSaved(emptyClearRecords);
assert.equal(emptyChunk.getSection(15), null);

const propagationWorld = new World(31);
propagationWorld.ensureChunk(0, 0);
propagationWorld.processLightingQueue(Infinity);
assert.equal(propagationWorld.getSkyLight(1, 20, 1), 0, "underground blocks are dark");
assert.equal(
  propagationWorld.getSkyLight(1, propagationWorld.heightAt(1, 1) + 1, 1),
  MAX_LIGHT_LEVEL,
  "open air above terrain has full skylight",
);

for (const [x, y, z] of [
  [1, 21, 1],
  [2, 21, 1],
  [3, 21, 1],
]) {
  propagationWorld.setBlock(x, y, z, BlockId.AIR);
}
assert.equal(propagationWorld.canPlaceBlockAt(1, 21, 1, BlockId.TORCH), true);
assert.equal(propagationWorld.setBlock(1, 21, 1, BlockId.TORCH), true);

const budgetWorld = new World(31);
budgetWorld.ensureChunk(0, 0);
for (const [x, y, z] of [
  [1, 21, 1],
  [2, 21, 1],
]) {
  budgetWorld.setBlock(x, y, z, BlockId.AIR);
}
budgetWorld.setBlock(1, 21, 1, BlockId.TORCH);
assert.ok(budgetWorld.getLightStats().queue > 1);
assert.equal(budgetWorld.processLightingQueue(1), 1);
assert.ok(budgetWorld.getLightStats().queue > 0);
assert.equal(budgetWorld.getBlockLight(2, 21, 1), 0, "partial lighting budget does not run full propagation");
assert.equal(budgetWorld.getLightStats().processed, 1);

const nodeBudgetWorld = new World(9191);
nodeBudgetWorld.ensureChunk(0, 0);
nodeBudgetWorld.processLightingQueue(Infinity);
nodeBudgetWorld.clearLightUpdateQueue();
for (const loadedChunk of nodeBudgetWorld.chunks.values()) {
  loadedChunk.clearDirty(SectionDirtyFlag.ALL);
  loadedChunk.clearDirtySections(SectionDirtyFlag.ALL);
}
for (const [x, y, z] of [
  [1, 21, 1],
  [2, 21, 1],
  [3, 21, 1],
]) {
  nodeBudgetWorld.setBlock(x, y, z, BlockId.AIR);
}
assert.equal(nodeBudgetWorld.setBlock(1, 21, 1, BlockId.TORCH), true);
const nodeBudgetQueueBefore = nodeBudgetWorld.getLightStats().queue;
assert.ok(nodeBudgetQueueBefore > 0);
assert.equal(nodeBudgetWorld.processLightingQueue(1), 1);
assert.equal(nodeBudgetWorld.getLightStats().processedNodes, 1);
assert.ok(nodeBudgetWorld.getLightStats().queue > 0);

propagationWorld.processLightingQueue(Infinity);
assert.equal(propagationWorld.getBlockLight(1, 21, 1), 14);
assert.equal(propagationWorld.getBlockLight(2, 21, 1), 13);
assert.equal(propagationWorld.getBlockLight(3, 21, 1), 12);

assert.equal(propagationWorld.setBlock(1, 21, 1, BlockId.AIR), true);
propagationWorld.processLightingQueue(Infinity);
assert.equal(propagationWorld.getBlockLight(1, 21, 1), 0);
assert.equal(propagationWorld.getBlockLight(2, 21, 1), 0);

for (const [x, y, z] of [
  [5, 21, 1],
  [6, 21, 1],
  [7, 21, 1],
]) {
  propagationWorld.setBlock(x, y, z, BlockId.AIR);
}
assert.equal(propagationWorld.setBlock(5, 21, 1, BlockId.LAVA), true);
propagationWorld.processLightingQueue(Infinity);
assert.equal(propagationWorld.getBlockLight(5, 21, 1), 15);
assert.equal(propagationWorld.getBlockLight(6, 21, 1), 14);
assert.equal(propagationWorld.getBlockLight(7, 21, 1), 13);

assert.equal(propagationWorld.setBlock(5, 21, 1, BlockId.AIR), true);
propagationWorld.processLightingQueue(Infinity);
assert.equal(propagationWorld.getBlockLight(6, 21, 1), 0);

const wallTorchWorld = new World(32);
wallTorchWorld.ensureChunk(0, 0);
wallTorchWorld.setBlock(1, 21, 1, BlockId.AIR);
wallTorchWorld.setBlock(1, 20, 1, BlockId.AIR);
wallTorchWorld.setBlock(2, 21, 1, BlockId.STONE);
assert.equal(wallTorchWorld.canPlaceBlockAt(1, 21, 1, BlockId.TORCH), true);
assert.equal(wallTorchWorld.placeBlock(1, 21, 1, BlockId.TORCH, undefined, { normal: [-1, 0, 0] }), true);
assert.notEqual(wallTorchWorld.getBlockMetadata(1, 21, 1), 0);

assert.equal(propagationWorld.canPlaceBlockAt(4, 21, 1, BlockId.TORCH), false);

const localLightWorld = new World(3131);
localLightWorld.ensureChunk(0, 0);
localLightWorld.ensureChunk(8, 0);
localLightWorld.processLightingQueue(Infinity);
for (const loadedChunk of localLightWorld.chunks.values()) {
  loadedChunk.clearDirty(SectionDirtyFlag.ALL);
  loadedChunk.clearDirtySections(SectionDirtyFlag.ALL);
}
let fullRelightCount = 0;
const originalFullRelight = localLightWorld.recomputeLoadedLight.bind(localLightWorld);
localLightWorld.recomputeLoadedLight = () => {
  fullRelightCount += 1;
  return originalFullRelight();
};
for (const [x, y, z] of [
  [1, 21, 1],
  [2, 21, 1],
]) {
  localLightWorld.setBlock(x, y, z, BlockId.AIR);
}
assert.equal(localLightWorld.setBlock(1, 21, 1, BlockId.TORCH), true);
assert.ok(localLightWorld.getLightStats().blockQueue > 0);
localLightWorld.processLightingQueue(Infinity);
assert.equal(fullRelightCount, 0);
assert.equal(localLightWorld.getBlockLight(1, 21, 1), 14);
assert.equal(localLightWorld.getBlockLight(2, 21, 1), 13);
assert.equal(localLightWorld.getLightStats().processedBlockNodes > 0, true);
assert.equal(localLightWorld.getLightStats().fullRecoveryRelights, 0);
assert.equal(localLightWorld.getLightStats().localPropagationRuns > 0, true);
assert.equal(localLightWorld.getChunk(8, 0).dirty, false);
assert.equal(localLightWorld.getChunk(8, 0).lightDirty, false);

const streamingLightWorld = new World(7171);
streamingLightWorld.ensureChunk(0, 0);
let streamingFullRelights = 0;
const originalStreamingFullRelight = streamingLightWorld.recomputeLoadedLight.bind(streamingLightWorld);
streamingLightWorld.recomputeLoadedLight = (...args) => {
  streamingFullRelights += 1;
  return originalStreamingFullRelight(...args);
};
const streamingLocalRuns = streamingLightWorld.getLightStats().localPropagationRuns;
streamingLightWorld.processLightingQueue(Infinity);
assert.equal(streamingFullRelights, 0, "chunk streaming lighting does not call full recovery relight");
assert.equal(streamingLightWorld.getLightStats().fullRecoveryRelights, 0);
assert.equal(streamingLightWorld.getLightStats().localPropagationRuns > streamingLocalRuns, true);
streamingLightWorld.runFullRecoveryRelight("test-recovery");
assert.equal(streamingLightWorld.getLightStats().fullRecoveryRelights, 1);
assert.equal(streamingLightWorld.getLightStats().fullRecoveryRelightReason, "test-recovery");

const recoveryComparisonLocalWorld = new World(8181);
const recoveryComparisonFullWorld = new World(8181);
recoveryComparisonLocalWorld.ensureChunk(0, 0);
recoveryComparisonFullWorld.ensureChunk(0, 0);
recoveryComparisonLocalWorld.processLightingQueue(Infinity);
recoveryComparisonFullWorld.recomputeLoadedLight({ reason: "test-comparison", countRecovery: false });
for (const [key, localChunk] of recoveryComparisonLocalWorld.chunks) {
  const recoveryChunk = recoveryComparisonFullWorld.chunks.get(key);
  assert.ok(recoveryChunk);
  localChunk.forEachAllocatedSection((localSection, sy) => {
    const recoverySection = recoveryChunk.getSection(sy);
    assert.ok(recoverySection);
    assert.deepEqual(localSection.skyLight, recoverySection.skyLight, `local skylight matches recovery relight for ${key}/${sy}`);
    assert.deepEqual(localSection.blockLight, recoverySection.blockLight, `local block light matches recovery relight for ${key}/${sy}`);
  });
}

const skyColumnWorld = new World(4141);
skyColumnWorld.ensureChunk(0, 0);
skyColumnWorld.processLightingQueue(Infinity);
const skyY = 220;
assert.equal(skyColumnWorld.setBlock(1, skyY + 1, 1, BlockId.STONE), true);
assert.equal(skyColumnWorld.setBlock(2, skyY + 1, 1, BlockId.STONE), true);
skyColumnWorld.processLightingQueue(Infinity);
assert.equal(skyColumnWorld.getSkyLight(2, skyY, 1), MAX_LIGHT_LEVEL - 1);
assert.equal(skyColumnWorld.setBlock(1, skyY + 1, 1, BlockId.AIR), true);
assert.ok(skyColumnWorld.getLightStats().skyQueue > 0);
skyColumnWorld.processLightingQueue(Infinity);
assert.equal(skyColumnWorld.getSkyLight(1, skyY, 1), MAX_LIGHT_LEVEL);
assert.equal(skyColumnWorld.getSkyLight(2, skyY, 1), MAX_LIGHT_LEVEL - 1);
assert.equal(skyColumnWorld.setBlock(2, skyY, 1, BlockId.STONE), true);
skyColumnWorld.processLightingQueue(Infinity);
assert.equal(skyColumnWorld.getSkyLight(2, skyY, 1), 0);
assert.equal(skyColumnWorld.setBlock(2, skyY, 1, BlockId.AIR), true);
skyColumnWorld.processLightingQueue(Infinity);
assert.equal(skyColumnWorld.getSkyLight(2, skyY, 1), MAX_LIGHT_LEVEL - 1);

const localSkyRepairWorld = new World(4242);
const recoverySkyRepairWorld = new World(4242);
localSkyRepairWorld.ensureChunk(0, 0);
recoverySkyRepairWorld.ensureChunk(0, 0);
localSkyRepairWorld.processLightingQueue(Infinity);
recoverySkyRepairWorld.recomputeLoadedLight({ reason: "test-baseline", countRecovery: false });
for (const loadedChunk of localSkyRepairWorld.chunks.values()) {
  loadedChunk.clearDirty(SectionDirtyFlag.ALL);
  loadedChunk.clearDirtySections(SectionDirtyFlag.ALL);
}
const repairX = 4;
const repairZ = 4;
const repairY = Math.min(WORLD_HEIGHT - 2, localSkyRepairWorld.heightAt(repairX, repairZ) + 8);
assert.equal(localSkyRepairWorld.setBlock(repairX, repairY, repairZ, BlockId.STONE), true);
const localRepairQueueStats = localSkyRepairWorld.getLightStats();
assert.ok(
  localRepairQueueStats.skyQueue < WORLD_HEIGHT,
  "block-edit skylight repair starts near the changed Y instead of queuing a full-height column",
);
assert.equal(recoverySkyRepairWorld.setBlock(repairX, repairY, repairZ, BlockId.STONE), true);
localSkyRepairWorld.processLightingQueue(Infinity);
recoverySkyRepairWorld.recomputeLoadedLight({ reason: "test-local-skylight-repair", countRecovery: false });
for (const [key, localChunk] of localSkyRepairWorld.chunks) {
  const recoveryChunk = recoverySkyRepairWorld.chunks.get(key);
  assert.ok(recoveryChunk);
  localChunk.forEachAllocatedSection((localSection, sy) => {
    const recoverySection = recoveryChunk.getSection(sy);
    assert.ok(recoverySection);
    assert.deepEqual(localSection.skyLight, recoverySection.skyLight, `local edit skylight repair matches recovery relight for ${key}/${sy}`);
  });
}

const openSkyEditWorld = new World(4244);
const openSkyRecoveryWorld = new World(4244);
openSkyEditWorld.ensureChunk(0, 0);
openSkyRecoveryWorld.ensureChunk(0, 0);
openSkyEditWorld.processLightingQueue(Infinity);
openSkyRecoveryWorld.recomputeLoadedLight({ reason: "test-open-sky-baseline", countRecovery: false });
openSkyEditWorld.clearLightUpdateQueue();
const openSkyX = 6;
const openSkyZ = 6;
const openSkySurfaceY = openSkyEditWorld.heightAt(openSkyX, openSkyZ);
const openSkyEditY = Math.min(WORLD_HEIGHT - 2, openSkySurfaceY + 20);
assert.equal(openSkyEditWorld.setBlock(openSkyX, openSkyEditY, openSkyZ, BlockId.STONE), true);
assert.ok(
  openSkyEditWorld.getLightStats().skyQueue < WORLD_HEIGHT,
  "open-sky edit column repair starts at the edited Y instead of the world top",
);
assert.equal(openSkyRecoveryWorld.setBlock(openSkyX, openSkyEditY, openSkyZ, BlockId.STONE), true);
openSkyEditWorld.processLightingQueue(Infinity);
openSkyRecoveryWorld.recomputeLoadedLight({ reason: "test-open-sky-edit-repair", countRecovery: false });
for (const [key, localChunk] of openSkyEditWorld.chunks) {
  const recoveryChunk = openSkyRecoveryWorld.chunks.get(key);
  assert.ok(recoveryChunk);
  localChunk.forEachAllocatedSection((localSection, sy) => {
    const recoverySection = recoveryChunk.getSection(sy);
    assert.ok(recoverySection);
    assert.deepEqual(localSection.skyLight, recoverySection.skyLight, `open-sky edit skylight repair matches recovery relight for ${key}/${sy}`);
  });
}

const fairSplitLightWorld = new World(42445);
const fairSplitLightChunk = new Chunk(0, 0);
fairSplitLightChunk.setLocal(1, 1, 1, BlockId.GLASS, undefined, SectionDirtyFlag.RENDER);
fairSplitLightWorld.chunks.set("0,0", fairSplitLightChunk);
assert.equal(fairSplitLightWorld.setLoadedSkyLight(1, 1, 1, MAX_LIGHT_LEVEL), true);
assert.equal(fairSplitLightWorld.enqueueSkyLightIncrease(1, 1, 1), true);
assert.equal(fairSplitLightWorld.enqueueLightSection(0, 0, 0), true);
assert.equal(fairSplitLightWorld.processLightingQueue(1), 1);
const fairSplitFirstStats = { ...fairSplitLightWorld.getLightStats({ includeExpensive: false }) };
assert.equal(fairSplitLightWorld.processLightingQueue(1), 1);
const fairSplitSecondStats = fairSplitLightWorld.getLightStats({ includeExpensive: false });
assert.equal(
  fairSplitFirstStats.processedSkyNodes + fairSplitSecondStats.processedSkyNodes,
  1,
  "local propagation gets a fair budget share beside section lighting",
);
assert.equal(
  fairSplitFirstStats.processedSections + fairSplitSecondStats.processedSections,
  1,
  "section lighting still progresses under a small budget",
);

const undergroundSkySkipWorld = new World(4243);
undergroundSkySkipWorld.ensureChunk(0, 0);
undergroundSkySkipWorld.processLightingQueue(Infinity);
const undergroundY = Math.max(4, undergroundSkySkipWorld.heightAt(5, 5) - 12);
undergroundSkySkipWorld.setBlock(5, undergroundY, 5, BlockId.STONE);
undergroundSkySkipWorld.processLightingQueue(Infinity);
undergroundSkySkipWorld.clearLightUpdateQueue();
assert.equal(undergroundSkySkipWorld.setBlock(5, undergroundY, 5, BlockId.AIR), true);
assert.equal(
  undergroundSkySkipWorld.getLightStats().skyColumnQueue,
  0,
  "underground edits without skylight do not enqueue column repair work",
);

const skyColumnDedupeWorld = new World(4343);
skyColumnDedupeWorld.ensureChunk(0, 0);
skyColumnDedupeWorld.processLightingQueue(Infinity);
skyColumnDedupeWorld.clearLightUpdateQueue();
assert.equal(skyColumnDedupeWorld.enqueueSkyLightColumn(1, 1, 30, { lane: "background" }), true);
assert.equal(skyColumnDedupeWorld.enqueueSkyLightColumn(1, 1, 20, { lane: "background" }), false);
let skyColumnDedupeStats = skyColumnDedupeWorld.getLightStats();
assert.equal(skyColumnDedupeStats.backgroundSkyColumnQueue, 1);
assert.equal(skyColumnDedupeStats.interactiveSkyColumnQueue, 0);
assert.equal(skyColumnDedupeStats.skyQueue, 26);
assert.equal(skyColumnDedupeWorld.enqueueSkyLightColumn(1, 1, 40, { lane: "background" }), false);
skyColumnDedupeStats = skyColumnDedupeWorld.getLightStats();
assert.equal(skyColumnDedupeStats.backgroundSkyColumnQueue, 1);
assert.equal(skyColumnDedupeStats.skyQueue, 36, "deduped edit columns merge local light spans without duplicate queue entries");
assert.equal(skyColumnDedupeWorld.enqueueSkyLightColumn(1, 1, 45, { lane: "interactive" }), true);
skyColumnDedupeStats = skyColumnDedupeWorld.getLightStats();
assert.equal(skyColumnDedupeStats.backgroundSkyColumnQueue, 0, "interactive repair promotes queued background column work");
assert.equal(skyColumnDedupeStats.interactiveSkyColumnQueue, 1);
assert.equal(skyColumnDedupeStats.skyQueue, 41);
assert.equal(skyColumnDedupeWorld.enqueueSkyLightColumn(1, 1, 32, { lane: "interactive" }), false);
assert.equal(skyColumnDedupeWorld.getLightStats().skyQueue, 41, "contained duplicate repairs do not grow the active column work");

const skyColumnPromotionSpanWorld = new World(4444);
skyColumnPromotionSpanWorld.ensureChunk(0, 0);
skyColumnPromotionSpanWorld.processLightingQueue(Infinity);
skyColumnPromotionSpanWorld.clearLightUpdateQueue();
assert.equal(skyColumnPromotionSpanWorld.enqueueSkyLightColumn(1, 1, 52, { lane: "background", fullColumn: true }), true);
assert.equal(skyColumnPromotionSpanWorld.enqueueSkyLightColumn(1, 1, 35, { lane: "interactive" }), true);
const skyColumnPromotionSpanStats = skyColumnPromotionSpanWorld.getLightStats();
assert.equal(skyColumnPromotionSpanStats.backgroundSkyColumnQueue, 0);
assert.equal(skyColumnPromotionSpanStats.interactiveSkyColumnQueue, 1);
assert.equal(skyColumnPromotionSpanStats.skyQueue, WORLD_HEIGHT, "interactive promotion preserves wider existing column repair work");

const sourceListWorld = new World(6161);
sourceListWorld.ensureChunk(0, 0);
sourceListWorld.setBlock(1, 21, 1, BlockId.AIR);
sourceListWorld.clearLightUpdateQueue();
const sourceListBaseline = sourceListWorld.getLightStats().lightSourceListSize;
assert.equal(sourceListWorld.setBlock(1, 21, 1, BlockId.TORCH), true);
assert.equal(sourceListWorld.getLightStats().lightSourceListSize, sourceListBaseline + 1);
sourceListWorld.processLightingQueue(Infinity);
assert.equal(sourceListWorld.getBlockLight(1, 21, 1), 14);
assert.equal(sourceListWorld.setBlock(1, 21, 1, BlockId.AIR), true);
assert.equal(sourceListWorld.getLightStats().lightSourceListSize, sourceListBaseline);

const boundaryWorld = new World(6262);
boundaryWorld.ensureChunk(0, 0);
boundaryWorld.setBlock(15, 21, 1, BlockId.AIR);
boundaryWorld.clearLightUpdateQueue();
assert.equal(boundaryWorld.setBlock(15, 21, 1, BlockId.TORCH), true);
boundaryWorld.processLightingQueue(Infinity);
const deferredBoundaryStats = boundaryWorld.getLightStats();
const deferredBoundaryCount = deferredBoundaryStats.deferredBoundaryQueue;
assert.ok(deferredBoundaryCount > 0, "unloaded neighbor light propagation is deferred");
assert.equal(deferredBoundaryStats.boundaryQueue, 0, "deferred neighbor work is not active boundary pressure");
assert.ok(deferredBoundaryStats.inactiveBoundaryQueue >= deferredBoundaryCount, "deferred boundary work reports inactive targets");
boundaryWorld.ensureChunk(1, 0);
const awakenedBoundaryStats = boundaryWorld.getLightStats();
assert.ok(awakenedBoundaryStats.boundaryQueue > 0, "deferred boundary work wakes when the neighbor loads");
assert.ok(awakenedBoundaryStats.deferredBoundaryQueue < deferredBoundaryCount);
boundaryWorld.setBlock(16, 21, 1, BlockId.AIR);
boundaryWorld.processLightingQueue(Infinity);
assert.equal(boundaryWorld.getBlockLight(16, 21, 1), 13);
assert.ok(boundaryWorld.getLightStats().boundaryQueue >= 0);

const interactivePriorityWorld = new World(7272);
interactivePriorityWorld.ensureChunk(0, 0);
interactivePriorityWorld.ensureChunk(1, 0);
interactivePriorityWorld.processLightingQueue(Infinity);
assert.equal(interactivePriorityWorld.setBlock(1, 21, 1, BlockId.AIR), true);
interactivePriorityWorld.processLightingQueue(Infinity);
interactivePriorityWorld.clearLightUpdateQueue();
assert.equal(interactivePriorityWorld.enqueueLightSection(1, 0, 0), true);
assert.equal(interactivePriorityWorld.setBlock(1, 21, 1, BlockId.TORCH), true);
const queuedPriorityStats = interactivePriorityWorld.getLightStats({ includeExpensive: false });
assert.ok(queuedPriorityStats.interactiveQueue > 0, "block edits enqueue interactive lighting work");
assert.ok(queuedPriorityStats.backgroundQueue > 0, "streaming lighting remains in the background lane");
assert.equal(interactivePriorityWorld.processLightingQueue(1), 1);
const processedPriorityStats = interactivePriorityWorld.getLightStats({ includeExpensive: false });
assert.equal(processedPriorityStats.processedInteractive, 1, "interactive lighting is processed first");
assert.equal(processedPriorityStats.processedBackground, 0, "background lighting waits when the budget is exhausted");
assert.ok(processedPriorityStats.backgroundQueue > 0, "background work remains visible after the interactive budget uses the frame");

const interactiveBudgetWorld = new World(7373);
interactiveBudgetWorld.ensureChunk(0, 0);
interactiveBudgetWorld.ensureChunk(1, 0);
interactiveBudgetWorld.processLightingQueue(Infinity);
assert.equal(interactiveBudgetWorld.setBlock(1, 21, 1, BlockId.AIR), true);
interactiveBudgetWorld.processLightingQueue(Infinity);
interactiveBudgetWorld.clearLightUpdateQueue();
assert.equal(interactiveBudgetWorld.enqueueLightSection(1, 0, 0), true);
for (const x of [1, 2, 3, 4]) {
  assert.equal(interactiveBudgetWorld.enqueueSkyLightColumn(x, 1, 21, { lane: "interactive" }), true);
}
assert.equal(interactiveBudgetWorld.processLightingQueue(5), 5);
const budgetPriorityStats = interactiveBudgetWorld.getLightStats({ includeExpensive: false });
assert.equal(budgetPriorityStats.processedInteractive, 4, "interactive lane uses its reserved budget first");
assert.equal(budgetPriorityStats.processedBackground, 1, "remaining budget still services streaming lighting");
assert.equal(
  budgetPriorityStats.processed,
  budgetPriorityStats.processedInteractive + budgetPriorityStats.processedBackground,
  "split counters add up to the bounded per-frame lighting budget",
);

const boundaryLaneWorld = new World(7474);
boundaryLaneWorld.ensureChunk(0, 0);
boundaryLaneWorld.ensureChunk(1, 0);
boundaryLaneWorld.getChunk(0, 0).setLocal(15, 21, 1, BlockId.TORCH);
boundaryLaneWorld.getChunk(1, 0).setLocal(0, 21, 1, BlockId.GLASS);
boundaryLaneWorld.setLoadedBlockLight(15, 21, 1, 14);
boundaryLaneWorld.clearLightUpdateQueue();
for (let index = 0; index < 40; index += 1) {
  boundaryLaneWorld.lightBoundaryQueue.push({
    key: `background-boundary-${index}`,
    type: "block",
    mode: "increase",
    x: 15,
    y: 21,
    z: 1,
    nx: 16,
    ny: 21,
    nz: 1,
    level: 14,
    lane: "background",
  });
}
boundaryLaneWorld.interactiveLightBoundaryQueue.push({
  key: "interactive-boundary",
  type: "block",
  mode: "increase",
  x: 15,
  y: 21,
  z: 1,
  nx: 16,
  ny: 21,
  nz: 1,
  level: 14,
  lane: "interactive",
});
assert.equal(boundaryLaneWorld.processLightingQueue(1), 1);
const boundaryLaneStats = boundaryLaneWorld.getLightStats({ includeExpensive: false });
assert.equal(boundaryLaneStats.processedInteractive, 1, "interactive boundary work is not blocked by background boundary entries");
assert.equal(boundaryLaneStats.processedBackground, 0);
assert.equal(boundaryLaneStats.backgroundBoundaryQueue, 40);

const promotedSectionWorld = new World(7575);
promotedSectionWorld.ensureChunk(0, 0);
promotedSectionWorld.processLightingQueue(Infinity);
promotedSectionWorld.clearLightUpdateQueue();
assert.equal(promotedSectionWorld.enqueueLightSection(0, 0, 1), true);
let promotedStats = promotedSectionWorld.getLightStats({ includeExpensive: false });
assert.equal(promotedStats.backgroundSectionQueue, 1);
assert.equal(promotedStats.interactiveSectionQueue, 0);
assert.equal(promotedSectionWorld.setBlock(1, 21, 1, BlockId.TORCH), true);
promotedStats = promotedSectionWorld.getLightStats({ includeExpensive: false });
assert.equal(promotedStats.backgroundSectionQueue, 0, "block edits promote queued section relights out of background");
assert.ok(promotedStats.interactiveSectionQueue > 0);
assert.equal(promotedSectionWorld.processLightingQueue(1), 1);
promotedStats = promotedSectionWorld.getLightStats({ includeExpensive: false });
assert.equal(promotedStats.processedInteractive, 1, "promoted section relight is processed in the interactive lane");
assert.equal(promotedStats.processedBackground, 0);

const fairSplitWorld = new World(7676);
const fairSplitChunk = fairSplitWorld.ensureChunk(0, 0);
const fairSplitSections = [];
fairSplitChunk.forEachAllocatedSection((_section, sy) => {
  if (fairSplitSections.length < 2) fairSplitSections.push(sy);
});
assert.ok(fairSplitSections.length >= 2);
fairSplitWorld.clearLightUpdateQueue();
fairSplitChunk.clearDirty(SectionDirtyFlag.LIGHT);
fairSplitChunk.clearDirtySections(SectionDirtyFlag.LIGHT);
assert.equal(fairSplitWorld.enqueueLightSection(0, 0, fairSplitSections[0]), true);
assert.equal(fairSplitWorld.enqueueLightSection(0, 0, fairSplitSections[1]), true);
assert.equal(fairSplitWorld.setLoadedBlockLight(1, 21, 1, 14), true);
assert.equal(fairSplitWorld.enqueueBlockLightIncrease(1, 21, 1), true);
assert.equal(fairSplitWorld.processLightingQueue(1), 1);
let fairSplitStats = fairSplitWorld.getLightStats({ includeExpensive: false });
assert.equal(fairSplitStats.processedSections, 1);
assert.equal(fairSplitStats.processedNodes, 0);
assert.equal(fairSplitWorld.processLightingQueue(1), 1);
fairSplitStats = fairSplitWorld.getLightStats({ includeExpensive: false });
assert.equal(
  fairSplitStats.processedNodes,
  1,
  "local propagation gets a turn while section lighting work remains queued",
);
assert.ok(fairSplitWorld.getLightStats({ includeExpensive: false }).sectionQueue > 0);

const preloadLightingBudgetWorld = new World(7771);
const preloadLightingChunk = preloadLightingBudgetWorld.ensureChunk(0, 0);
preloadLightingChunk.setActivityClassHint(ChunkActivityClass.PRELOAD, { source: "test" });
preloadLightingBudgetWorld.clearLightUpdateQueue();
assert.ok(preloadLightingChunk.getSection(1));
assert.equal(
  preloadLightingBudgetWorld.enqueueLightSection(0, 0, 1, { workLane: "preload" }),
  true,
);
assert.equal(
  preloadLightingBudgetWorld.processLightingQueue(1, { preloadBudget: 0 }),
  0,
  "preload lighting waits when no preload budget is available",
);
let preloadLightingStats = preloadLightingBudgetWorld.getLightStats({ includeExpensive: false });
assert.equal(preloadLightingStats.skippedPreload, 1);
assert.equal(preloadLightingStats.sectionQueue, 1, "budget-blocked preload lighting remains queued");
assert.equal(preloadLightingBudgetWorld.processLightingQueue(1, { preloadBudget: 1 }), 1);
preloadLightingStats = preloadLightingBudgetWorld.getLightStats({ includeExpensive: false });
assert.equal(preloadLightingStats.processedPreload, 1);
assert.equal(preloadLightingStats.processedSections, 1);
assert.equal(preloadLightingStats.processedRequiredVisible, 0);

const retainedLightingSkipWorld = new World(7772);
const retainedLightingChunk = retainedLightingSkipWorld.ensureChunk(0, 0);
retainedLightingChunk.setActivityClassHint(ChunkActivityClass.RETAINED, { source: "test" });
retainedLightingChunk.clearDirty(SectionDirtyFlag.SAVE);
retainedLightingChunk.clearDirtySections(SectionDirtyFlag.SAVE);
retainedLightingChunk.clearDirty(SectionDirtyFlag.LIGHT);
retainedLightingChunk.clearDirtySections(SectionDirtyFlag.LIGHT);
retainedLightingSkipWorld.clearLightUpdateQueue();
assert.equal(retainedLightingSkipWorld.enqueueLightSection(0, 0, 1), true);
assert.equal(retainedLightingSkipWorld.processLightingQueue(1), 1);
let retainedLightingStats = retainedLightingSkipWorld.getLightStats({ includeExpensive: false });
assert.equal(retainedLightingStats.skippedRetained, 1);
assert.equal(retainedLightingStats.processedSections, 0);
assert.equal(retainedLightingChunk.lightDirty, false, "retained-only stale lighting is cleared when skipped");

const retainedDirtySaveWorld = new World(7773);
const retainedDirtySaveChunk = retainedDirtySaveWorld.ensureChunk(0, 0);
retainedDirtySaveChunk.setActivityClassHint(ChunkActivityClass.RETAINED, { source: "test" });
retainedDirtySaveWorld.clearLightUpdateQueue();
retainedDirtySaveChunk.clearDirty(SectionDirtyFlag.LIGHT);
retainedDirtySaveChunk.clearDirtySections(SectionDirtyFlag.LIGHT);
retainedDirtySaveChunk.markDirty(SectionDirtyFlag.SAVE);
assert.equal(retainedDirtySaveWorld.enqueueLightSection(0, 0, 1), true);
assert.equal(retainedDirtySaveWorld.processLightingQueue(1), 1);
retainedLightingStats = retainedDirtySaveWorld.getLightStats({ includeExpensive: false });
assert.equal(retainedLightingStats.skippedRetained, 0);
assert.equal(retainedLightingStats.processedSections, 1);
assert.equal(retainedLightingStats.processedDirtySaveConsistency, 1);

const hardBoundaryLightWorld = new World(7774);
const hardBoundarySource = hardBoundaryLightWorld.ensureChunk(0, 0);
const hardBoundaryTarget = hardBoundaryLightWorld.ensureChunk(1, 0);
hardBoundarySource.setActivityClassHint(ChunkActivityClass.HARD, { source: "test" });
hardBoundaryTarget.setActivityClassHint(ChunkActivityClass.RETAINED, { source: "test" });
hardBoundarySource.setLocal(15, 21, 1, BlockId.TORCH);
hardBoundaryTarget.setLocal(0, 21, 1, BlockId.GLASS);
hardBoundaryLightWorld.setLoadedBlockLight(15, 21, 1, 14);
hardBoundaryLightWorld.clearLightUpdateQueue();
hardBoundaryLightWorld.lightBoundaryQueue.push({
  key: "hard-boundary-light",
  type: "block",
  mode: "increase",
  x: 15,
  y: 21,
  z: 1,
  nx: 16,
  ny: 21,
  nz: 1,
  level: 14,
  lane: "background",
  workLane: "preload",
});
assert.equal(
  hardBoundaryLightWorld.getLightStats({ includeExpensive: false }).boundaryHardScopeQueue,
  1,
);
assert.equal(hardBoundaryLightWorld.processLightingQueue(1, { preloadBudget: 0 }), 1);
const hardBoundaryLightStats = hardBoundaryLightWorld.getLightStats({ includeExpensive: false });
assert.equal(hardBoundaryLightStats.boundaryHardScopeQueue, 0);
assert.equal(hardBoundaryLightStats.boundaryHardScopeRuns, 1);
assert.equal(hardBoundaryLightStats.processedBoundaryRequired, 1);
assert.equal(hardBoundaryLightStats.skippedPreload, 0);

console.log("light array tests ok");
