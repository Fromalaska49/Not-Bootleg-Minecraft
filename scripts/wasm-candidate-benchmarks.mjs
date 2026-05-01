#!/usr/bin/env node
import { readFileSync } from "node:fs";
import {
  createWasmCandidateBenchmarkPlan,
  runWasmCandidateBenchmarks,
  summarizeWasmBenchmarkResults,
} from "../src/core/wasmBenchmarks.js";

const args = process.argv.slice(2);
const command = args[0] || "plan";

if (command === "plan") {
  console.log(JSON.stringify(createWasmCandidateBenchmarkPlan(), null, 2));
} else if (command === "run") {
  const options = parseRunOptions(args.slice(1));
  const capture = await runWasmCandidateBenchmarks(options);
  console.log(JSON.stringify(capture, null, 2));
} else if (command === "summary") {
  const capture = readJsonArg(args[1], "summary requires a Wasm benchmark capture JSON file");
  for (const row of summarizeWasmBenchmarkResults(capture)) {
    console.log([
      `${row.status.toUpperCase()} ${row.id}`,
      `js ${formatMs(row.jsRuntimeMs)}`,
      `wasm ${formatMs(row.wasmRuntimeMs)}`,
      `effective ${formatMs(row.wasmEffectiveRuntimeMs)}`,
      `startup ${formatMs(row.wasmStartupCostMs)}`,
      `transfer ${formatBytes(row.wasmTransferBytes)} ${formatMs(row.wasmTransferCostMs)}`,
      `memory ${formatBytes(row.wasmMemoryBytes)}/${formatBytes(row.wasmMaximumBytes)}`,
      `speedup ${row.effectiveSpeedup.toFixed(2)}x`,
      row.reason,
    ].join(" | "));
  }
} else {
  printUsage();
  process.exitCode = 1;
}

function parseRunOptions(rawArgs) {
  const options = {};
  for (let index = 0; index < rawArgs.length; index += 1) {
    const arg = rawArgs[index];
    switch (arg) {
      case "--candidate":
      case "-c": {
        const value = rawArgs[index + 1];
        index += 1;
        if (!value) break;
        options.candidateIds = value.split(",").map((id) => id.trim()).filter(Boolean);
        break;
      }
      case "--iterations":
      case "-i": {
        options.iterations = Number(rawArgs[index + 1]);
        index += 1;
        break;
      }
      case "--warmup": {
        options.warmupIterations = Number(rawArgs[index + 1]);
        index += 1;
        break;
      }
      default:
        break;
    }
  }
  return options;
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
  return `${Number(value || 0).toFixed(3)}ms`;
}

function formatBytes(value) {
  const bytes = Number(value || 0);
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MiB`;
}

function printUsage() {
  console.error([
    "Usage:",
    "  node scripts/wasm-candidate-benchmarks.mjs plan",
    "  node scripts/wasm-candidate-benchmarks.mjs run [--candidate id[,id]] [--iterations n] [--warmup n]",
    "  node scripts/wasm-candidate-benchmarks.mjs summary <capture.json>",
  ].join("\n"));
}
