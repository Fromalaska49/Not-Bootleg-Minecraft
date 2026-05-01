#!/usr/bin/env node
import { readFileSync } from "node:fs";
import {
  createWebGl2AdvancedFeaturePlan,
  evaluateWebGl2AdvancedFeatures,
  summarizeWebGl2AdvancedFeatureEvaluation,
} from "../src/core/webgl2AdvancedFeatureCheck.js";

const args = process.argv.slice(2);
const command = args[0] || "plan";

if (command === "plan") {
  console.log(JSON.stringify(createWebGl2AdvancedFeaturePlan(), null, 2));
} else if (command === "from-capture") {
  const capture = readJsonArg(args[1], "from-capture requires a performance capture JSON file");
  const prototypes = args[2] ? readJsonArg(args[2], "prototype JSON file could not be read") : {};
  console.log(JSON.stringify(evaluateWebGl2AdvancedFeatures({ capture, prototypes }), null, 2));
} else if (command === "summary") {
  const evaluation = readJsonArg(args[1], "summary requires a WebGL 2 feature evaluation JSON file");
  for (const row of summarizeWebGl2AdvancedFeatureEvaluation(evaluation)) {
    console.log([
      `${row.status.toUpperCase()} ${row.id}`,
      `supported=${row.supported}`,
      `candidate=${row.candidate}`,
      `prototype=${row.prototypeAccepted}`,
      row.reason,
    ].join(" | "));
  }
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

function printUsage() {
  console.error([
    "Usage:",
    "  node scripts/webgl2-advanced-feature-check.mjs plan",
    "  node scripts/webgl2-advanced-feature-check.mjs from-capture <capture.json> [prototype.json]",
    "  node scripts/webgl2-advanced-feature-check.mjs summary <evaluation.json>",
  ].join("\n"));
}
