#!/usr/bin/env node
import { readFileSync } from "node:fs";
import {
  createOffscreenCanvasFeasibilityPlan,
  evaluateOffscreenCanvasFeasibility,
  summarizeOffscreenCanvasFeasibility,
} from "../src/core/offscreenCanvasCheck.js";

const args = process.argv.slice(2);
const command = args[0] || "plan";

if (command === "plan") {
  console.log(JSON.stringify(createOffscreenCanvasFeasibilityPlan(), null, 2));
} else if (command === "from-capture") {
  const capture = readJsonArg(args[1], "from-capture requires a performance capture JSON file");
  const prototype = args[2] ? readJsonArg(args[2], "prototype JSON file could not be read") : null;
  console.log(JSON.stringify(evaluateOffscreenCanvasFeasibility({ capture, prototype }), null, 2));
} else if (command === "summary") {
  const decision = readJsonArg(args[1], "summary requires an OffscreenCanvas feasibility JSON file");
  const summary = summarizeOffscreenCanvasFeasibility(decision);
  console.log([
    `${summary.status.toUpperCase()}: ${summary.reason}`,
    `supported=${summary.supported}`,
    `renderBottleneck=${summary.renderBottleneck}`,
    `frame=${formatMs(summary.frameTimeMs)}`,
    `sim=${formatMs(summary.updateTimeMs)}`,
    `render=${formatMs(summary.renderCandidateTimeMs || summary.renderTimeMs)} (${formatPercent(summary.renderShare)})`,
    `traverse=${formatMs(summary.renderTraversalTimeMs)}`,
    `submit=${formatMs(summary.renderSubmissionTimeMs)}`,
    `uploads=${formatMs(summary.uploadTimeMs)} (${formatPercent(summary.uploadShare)})`,
    `storage=${formatMs(summary.storageTimeMs)} (${formatPercent(summary.storageShare)})`,
    `renderReduction=${formatMs(summary.renderReductionMs)}`,
    `frameReduction=${formatMs(summary.frameReductionMs)}`,
    `ownership=${summary.ownershipOk}`,
    `snapshots=${summary.snapshotsOk}`,
    `mainThreadRendererFallback=${summary.mainThreadRendererFallbackSupported}`,
  ].join(" | "));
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

function formatMs(value) {
  return `${Number(value || 0).toFixed(2)}ms`;
}

function formatPercent(value) {
  return `${(Number(value || 0) * 100).toFixed(1)}%`;
}

function printUsage() {
  console.error([
    "Usage:",
    "  node scripts/offscreen-canvas-check.mjs plan",
    "  node scripts/offscreen-canvas-check.mjs from-capture <capture.json> [prototype.json]",
    "  node scripts/offscreen-canvas-check.mjs summary <feasibility.json>",
  ].join("\n"));
}
