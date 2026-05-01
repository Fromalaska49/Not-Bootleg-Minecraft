#!/usr/bin/env node
import { readFileSync } from "node:fs";
import {
  createSharedMemoryFeasibilityPlan,
  evaluateSharedMemoryFeasibility,
  summarizeSharedMemoryFeasibility,
  validateSharedMemoryDeployment,
} from "../src/core/sharedMemoryCheck.js";

const args = process.argv.slice(2);
const command = args[0] || "plan";

if (command === "plan") {
  console.log(JSON.stringify(createSharedMemoryFeasibilityPlan(), null, 2));
} else if (command === "from-capture") {
  const capture = readJsonArg(args[1], "from-capture requires a performance capture JSON file");
  const prototype = args[2] ? readJsonArg(args[2], "prototype JSON file could not be read") : null;
  const deployment = args[3]
    ? validateDeploymentInput(readJsonArg(args[3], "deployment JSON file could not be read"))
    : undefined;
  console.log(JSON.stringify(evaluateSharedMemoryFeasibility({ capture, prototype, deployment }), null, 2));
} else if (command === "summary") {
  const decision = readJsonArg(args[1], "summary requires a shared-memory feasibility JSON file");
  const summary = summarizeSharedMemoryFeasibility(decision);
  console.log([
    `${summary.status.toUpperCase()}: ${summary.reason}`,
    `supported=${summary.supported}`,
    `deployment=${summary.deploymentOk}`,
    `candidate=${summary.sharedMemoryCandidate}`,
    `messages=${formatBytes(summary.totalMessageBytes)}`,
    `cloned=${formatBytes(summary.totalClonedBytes)}`,
    `pressure=${summary.totalWorkerPressure}`,
    `generation=${formatBytes(summary.generationMessageBytes)}`,
    `meshing=${formatBytes(summary.meshMessageBytes)}`,
    `shared=${formatBytes(summary.sharedMessageBytes)}`,
    `byteReduction=${formatPercent(summary.byteReductionShare)}`,
    `sync=${formatMs(summary.synchronizationOverheadMs)}`,
    `safety=${summary.safetyOk}`,
    `maxShared=${formatBytes(summary.maxSharedBufferBytes)}`,
    `shutdownRelease=${summary.shutdownReleasesBuffers}`,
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
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MiB`;
}

function formatMs(value) {
  return `${Number(value || 0).toFixed(3)}ms`;
}

function formatPercent(value) {
  return `${(Number(value || 0) * 100).toFixed(1)}%`;
}

function validateDeploymentInput(input) {
  if (input?.headers || Object.prototype.hasOwnProperty.call(input || {}, "crossOriginIsolated")) {
    return validateSharedMemoryDeployment(input);
  }

  return validateSharedMemoryDeployment({ headers: input });
}

function printUsage() {
  console.error([
    "Usage:",
    "  node scripts/shared-memory-check.mjs plan",
    "  node scripts/shared-memory-check.mjs from-capture <capture.json> [prototype.json] [deployment.json]",
    "  node scripts/shared-memory-check.mjs summary <feasibility.json>",
  ].join("\n"));
}
