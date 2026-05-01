#!/usr/bin/env node
import { readFileSync } from "node:fs";
import {
  createWebGpuFeasibilityPlan,
  evaluateWebGpuFeasibility,
  summarizeWebGpuFeasibility,
} from "../src/core/webgpuFeasibilityCheck.js";

const args = process.argv.slice(2);
const command = args[0] || "plan";

if (command === "plan") {
  console.log(JSON.stringify(createWebGpuFeasibilityPlan(), null, 2));
} else if (command === "from-capture") {
  const capture = readJsonArg(args[1], "from-capture requires a performance capture JSON file");
  const prototype = args[2] ? readJsonArg(args[2], "prototype JSON file could not be read") : null;
  console.log(JSON.stringify(evaluateWebGpuFeasibility({ capture, prototype }), null, 2));
} else if (command === "summary") {
  const decision = readJsonArg(args[1], "summary requires a WebGPU feasibility JSON file");
  const summary = summarizeWebGpuFeasibility(decision);
  console.log([
    `${summary.status.toUpperCase()}: ${summary.reason}`,
    `supported=${summary.supported}`,
    `secure=${summary.secureContext}`,
    `webgl2=${summary.webgl2Enabled}`,
    `candidate=${summary.webgpuCandidate}`,
    `cpu=${formatMs(summary.baselineCpuTimeMs)}`,
    `gpu=${formatMs(summary.baselineGpuTimeMs)}`,
    `upload=${formatBytes(summary.baselineUploadBytes)}`,
    `memory=${formatBytes(summary.baselineMemoryBytes)}`,
    `cpuReduction=${formatMs(summary.cpuReductionMs)}`,
    `gpuReduction=${formatMs(summary.gpuReductionMs)}`,
    `uploadReduction=${formatBytes(summary.uploadReductionBytes)}`,
    `deviceLoss=${summary.deviceLossHandled}`,
    `validation=${summary.validationErrorsHandled}`,
    `fallback=${summary.fallbackSupported}`,
    `separateBackend=${summary.separateBackend}`,
    `noReadback=${summary.avoidsPerFrameCpuReadback}`,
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

function formatBytes(value) {
  const bytes = Number(value || 0);
  if (Math.abs(bytes) < 1024) return `${bytes}B`;
  if (Math.abs(bytes) < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MiB`;
}

function formatMs(value) {
  return `${Number(value || 0).toFixed(3)}ms`;
}

function printUsage() {
  console.error([
    "Usage:",
    "  node scripts/webgpu-feasibility-check.mjs plan",
    "  node scripts/webgpu-feasibility-check.mjs from-capture <capture.json> [prototype.json]",
    "  node scripts/webgpu-feasibility-check.mjs summary <feasibility.json>",
  ].join("\n"));
}
