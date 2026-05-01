#!/usr/bin/env node
import {
  formatTerrainReviewReport,
  runTerrainReview,
} from "../src/core/terrainReview.js";

const args = process.argv.slice(2);
const json = args.includes("--json");
const result = runTerrainReview();

if (json) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(formatTerrainReviewReport(result));
}
