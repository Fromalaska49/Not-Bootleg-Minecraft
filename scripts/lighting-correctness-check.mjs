#!/usr/bin/env node
import {
  formatLightingCorrectnessReport,
  runLightingCorrectnessCheck,
} from "../src/core/lightingCorrectnessCheck.js";

const args = process.argv.slice(2);
const json = args.includes("--json");
const result = runLightingCorrectnessCheck();

if (json) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(formatLightingCorrectnessReport(result));
}

process.exitCode = result.passed ? 0 : 1;
