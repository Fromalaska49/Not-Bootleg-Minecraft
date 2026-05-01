#!/usr/bin/env node
import {
  formatWorldgenDeterminismReport,
  runWorldgenDeterminismCheck,
} from "../src/core/worldgenDeterminismCheck.js";

const args = process.argv.slice(2);
const json = args.includes("--json");
const result = runWorldgenDeterminismCheck();

if (json) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(formatWorldgenDeterminismReport(result));
}

process.exitCode = result.passed ? 0 : 1;
