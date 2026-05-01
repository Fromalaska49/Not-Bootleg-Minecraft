import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const plan = readFileSync(new URL("../PERFORMANCE_FIX_IMPLEMENTATION_PLAN.md", import.meta.url), "utf8");
const checklist = readFileSync(new URL("../PERFORMANCE_FIX_REVIEW_CHECKLIST.md", import.meta.url), "utf8");

const issueMatches = [...plan.matchAll(/^### Issue (PFX-\d+):/gm)].map((match) => match[1]);
assert.deepEqual(issueMatches, Array.from({ length: 22 }, (_, index) => `PFX-${String(index + 1).padStart(2, "0")}`));

for (const id of ["PFX-C01", "PFX-C02", "PFX-C03", "PFX-C04", "PFX-C05", "PFX-C06", "PFX-C07", "PFX-C08", "PFX-C09"]) {
  assert.match(plan, new RegExp(`\`${id}\``), `${id} should be referenced in the implementation plan`);
  assert.match(checklist, new RegExp(`### ${id}:`), `${id} should be defined in the review checklist`);
}

for (const requiredPhrase of [
  "No All-Loaded-Chunk Scans In Ordinary Gameplay",
  "No Unbounded Save Or Load Serialization In One Frame",
  "No Dirty Chunk Data Loss",
  "No Required-Visible Chunk Eviction",
  "No Preload Work Consuming Recovery Or Required Budgets",
  "No Stale GPU Resource Leaks",
  "No Large Debug HUD DOM Churn",
  "No Scheduler Recovery Deadlock",
  "No Hidden Full-Diagnostic Cost",
]) {
  assert.match(checklist, new RegExp(requiredPhrase), `Checklist missing ${requiredPhrase}`);
}

for (const allowedException of [
  "explicit migration",
  "explicit recovery",
  "debug action",
  "test setup",
  "world close",
  "load/startup transition",
  "explicit import/export",
  "rare settings/resource transition",
]) {
  assert.match(checklist, new RegExp(allowedException), `Allowed exception missing ${allowedException}`);
  assert.match(plan, new RegExp(allowedException), `Plan missing allowed exception ${allowedException}`);
}

const matrixStart = plan.indexOf("## PFX Issue Checklist Matrix");
assert.ok(matrixStart > 0, "Plan should include the PFX checklist matrix");

for (const issue of issueMatches.filter((issue) => issue !== "PFX-01" && issue !== "PFX-02")) {
  const lineMatch = plan.slice(matrixStart).match(new RegExp(`^- ${issue}: .*$`, "m"));
  assert.ok(lineMatch, `${issue} should have a checklist matrix entry`);
  assert.match(
    lineMatch[0],
    /PFX-C\d{2}/,
    `${issue} should have a checklist matrix entry`,
  );
  assert.match(
    lineMatch[0],
    /exception|no ordinary gameplay exception/i,
    `${issue} should state an allowed exception or explicitly state no ordinary gameplay exception`,
  );
}

const safetyIndex = plan.indexOf("Cleanup safety rules from `PERFORMANCE_FIX_REVIEW_CHECKLIST.md`");
const cleanupIssueIndex = plan.indexOf("### Issue PFX-06");
assert.ok(safetyIndex > 0, "Plan should document cleanup safety rules");
assert.ok(cleanupIssueIndex > safetyIndex, "Cleanup safety rules should appear before cleanup behavior changes");

assert.match(checklist, /Dirty unsaved chunks are protected from deletion until save acknowledgement/);
assert.match(checklist, /Required-visible chunks are protected from retention cleanup/);
assert.match(checklist, /Chunks needed by in-flight required-visible worker jobs are protected/);

console.log("performance fix implementation plan tests ok");
