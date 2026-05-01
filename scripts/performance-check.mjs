#!/usr/bin/env node
import { readFileSync } from "node:fs";
import {
  comparePerformanceCaptures,
  createPerformanceCaptureTemplate,
  createRetentionPressureBaselineCaptureTemplate,
  evaluateRetentionPressureFailureSignature,
  evaluatePresetAcceptance,
  formatPerformanceChecklist,
  summarizePerformanceCapture,
} from "../src/core/performanceCheck.js";

const args = process.argv.slice(2);
const command = args[0] || "checklist";

if (command === "checklist") {
  console.log(formatPerformanceChecklist());
} else if (command === "template") {
  const preset = args[1] || "balanced";
  console.log(JSON.stringify(createPerformanceCaptureTemplate({ preset }), null, 2));
} else if (command === "retention-template") {
  const preset = args[1] || "medium";
  const debugHudVisible = args[2] === "debug-on";
  console.log(JSON.stringify(createRetentionPressureBaselineCaptureTemplate({
    preset,
    counters: {
      "debugHud.visible": debugHudVisible ? 1 : 0,
    },
    notes: debugHudVisible
      ? "PFX-01 retention-pressure baseline capture with debug HUD visible."
      : "PFX-01 retention-pressure baseline capture with debug HUD hidden.",
  }), null, 2));
} else if (command === "from-debug") {
  const debugMetrics = readJsonArg(args[1], "from-debug requires a debug metrics JSON file");
  const preset = args[2] || debugMetrics?.graphics?.preset || "balanced";
  console.log(JSON.stringify(createPerformanceCaptureTemplate({
    preset,
    capturedAt: new Date().toISOString(),
    counters: debugMetrics,
    environment: environmentFromDebugMetrics(debugMetrics, preset),
  }), null, 2));
} else if (command === "summary") {
  const capture = readJsonArg(args[1], "summary requires a capture JSON file");
  if (capture.bottleneck?.id) {
    console.log(`bottleneck: ${capture.bottleneck.id} (${capture.bottleneck.label}) ${capture.bottleneck.valueMs} ms`);
  }
  for (const row of summarizePerformanceCapture(capture)) {
    const unit = row.unit ? ` ${row.unit}` : "";
    console.log(`${row.path}: ${row.value}${unit} (${row.label})`);
  }
} else if (command === "retention-check") {
  const capture = readJsonArg(args[1], "retention-check requires a capture JSON file");
  const result = evaluateRetentionPressureFailureSignature(capture);
  console.log(`${result.passed ? "PASS" : "FAIL"} ${result.signatureId}`);
  console.log(`loaded ${result.metrics.loadedChunks} in-range ${result.metrics.inRangeChunks} visible ${result.metrics.visibleChunks} drawn ${result.metrics.drawnChunks}`);
  console.log(`retained ${result.metrics.retainedChunks} target ${result.metrics.retainedTarget} over ${result.metrics.retainedOverTarget}`);
  console.log(`classes hard ${result.metrics.loadedHardScopeChunks}/${result.metrics.expectedHardScopeChunks} missing ${result.metrics.missingHardScopeChunks} preload ${result.metrics.preloadChunks} retained-exact ${result.metrics.exactRetainedChunks} inactive ${result.metrics.inactiveLoadedChunks} exact-over ${result.metrics.exactRetainedOverTarget} blocker-code ${result.metrics.retentionBlockerCode} count ${result.metrics.retentionBlockerCount}`);
  console.log(`frame ${result.metrics.frameTimeMs} ms render ${result.metrics.renderTimeMs} ms debug ${result.metrics.debugHudMs} ms storage ${result.metrics.storageTimeMs} ms lighting ${result.metrics.lightingTimeMs} ms`);
  console.log(`trend samples ${result.trend.sampleCount} loaded ${formatDelta(result.trend.loadedDelta)} retained ${formatDelta(result.trend.retainedDelta)} stable-render ${result.trend.renderCountsStable ? "yes" : "no"}`);
  for (const issue of result.issues) {
    console.log(`ISSUE ${issue}`);
  }
  process.exitCode = result.passed ? 0 : 1;
} else if (command === "compare") {
  const low = readJsonArg(args[1], "compare requires low and balanced capture JSON files");
  const balanced = readJsonArg(args[2], "compare requires low and balanced capture JSON files");
  const results = comparePerformanceCaptures({ low, balanced });
  let failed = 0;
  for (const result of results) {
    const status = result.passed ? "PASS" : "FAIL";
    if (!result.passed) failed += 1;
    console.log(`${status} ${result.path}: low ${result.low}, balanced ${result.balanced}, delta ${formatDelta(result.delta)} - ${result.description}`);
  }
  process.exitCode = failed > 0 ? 1 : 0;
} else if (command === "acceptance") {
  const low = readJsonArg(args[1], "acceptance requires low and balanced capture JSON files");
  const balanced = readJsonArg(args[2], "acceptance requires low and balanced capture JSON files");
  const high = args[3] ? readJsonArg(args[3], "high capture JSON file could not be read") : null;
  const acceptance = evaluatePresetAcceptance({ low, balanced, high, requireHigh: Boolean(high) });

  for (const issue of acceptance.issues) {
    console.log(`ISSUE ${issue}`);
  }

  console.log(`${acceptance.directionPassed ? "PASS" : "WARN"} expected direction checks`);
  for (const result of acceptance.directionResults.filter((result) => !result.passed)) {
    console.log(`WARN ${result.path}: low ${result.low}, balanced ${result.balanced}, delta ${formatDelta(result.delta)} - ${result.description}`);
  }

  console.log(`${acceptance.groupsPassed ? "PASS" : "FAIL"} preset acceptance groups`);
  for (const group of acceptance.groups) {
    const status = group.passed ? "PASS" : "FAIL";
    const requirement = group.mode === "any" ? "at least one metric must improve" : "all metrics must improve";
    console.log(`${status} ${group.id}: ${group.label} (${requirement})`);
    for (const result of group.results) {
      const metricStatus = result.passed ? "PASS" : group.mode === "any" ? "MISS" : "FAIL";
      console.log(`  ${metricStatus} ${result.path}: low ${result.low}, balanced ${result.balanced}, delta ${formatDelta(result.delta)}`);
    }
  }

  if (high) {
    console.log(`${acceptance.highBudgetPassed ? "PASS" : "FAIL"} high budget guards`);
    for (const result of acceptance.highBudgetResults) {
      const status = result.passed ? "PASS" : "FAIL";
      console.log(`${status} ${result.id}: ${result.valuePath} ${result.value} <= ${result.limitPath} ${result.limit} - ${result.description}`);
      if (!result.passed) console.log(`  ${result.reason}`);
    }
  } else {
    console.log("WARN high budget guards not checked; pass high.json as the third argument for full OPT-82 coverage.");
  }

  process.exitCode = acceptance.passed ? 0 : 1;
} else {
  printUsage();
  process.exitCode = 1;
}

function readJsonArg(path, message) {
  if (!path) {
    console.error(message);
    printUsage();
    process.exit(1);
  }

  return JSON.parse(readFileSync(path, "utf8"));
}

function formatDelta(value) {
  return value > 0 ? `+${value}` : String(value);
}

function environmentFromDebugMetrics(debugMetrics, preset) {
  const render = debugMetrics?.render || {};
  const graphics = debugMetrics?.graphics || {};
  const nav = globalThis.navigator || {};
  return {
    worldgenVersion: debugMetrics?.worldgenVersion,
    preset,
    graphics,
    viewport: {
      canvasCssWidth: render.canvasCssWidth,
      canvasCssHeight: render.canvasCssHeight,
      canvasBackingWidth: render.canvasBackingWidth,
      canvasBackingHeight: render.canvasBackingHeight,
      devicePixelRatio: debugMetrics?.devicePixelRatio,
      pixelRatioCap: graphics.pixelRatioCap ?? render.pixelRatioCap,
    },
    browser: {
      userAgent: nav.userAgent,
      platform: nav.platform,
      language: nav.language,
    },
    hardware: {
      concurrency: nav.hardwareConcurrency,
      deviceMemory: nav.deviceMemory,
      notes: "Generated from saved debug metrics.",
    },
  };
}

function printUsage() {
  console.error([
    "Usage:",
    "  node scripts/performance-check.mjs checklist",
    "  node scripts/performance-check.mjs template <preset>",
    "  node scripts/performance-check.mjs retention-template <preset> [debug-on|debug-off]",
    "  node scripts/performance-check.mjs from-debug <debug-metrics.json> <preset>",
    "  node scripts/performance-check.mjs summary <capture.json>",
    "  node scripts/performance-check.mjs retention-check <capture.json>",
    "  node scripts/performance-check.mjs compare <low.json> <balanced.json>",
    "  node scripts/performance-check.mjs acceptance <low.json> <balanced.json> [high.json]",
  ].join("\n"));
}
