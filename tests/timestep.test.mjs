import assert from "node:assert/strict";
import {
  FIXED_TIMESTEP_SECONDS,
  MAX_SIMULATION_STEPS_PER_FRAME,
  SIMULATION_TICKS_PER_SECOND,
} from "../src/core/config.js";
import { FixedTimestep } from "../src/core/timestep.js";

assert.equal(SIMULATION_TICKS_PER_SECOND, 20);
assert.equal(FIXED_TIMESTEP_SECONDS, 1 / 20);

const clock = new FixedTimestep();
assert.equal(clock.accumulate(FIXED_TIMESTEP_SECONDS / 2), 0);
assert.equal(clock.tick, 0);
assert.equal(clock.accumulate(FIXED_TIMESTEP_SECONDS / 2), 1);
assert.equal(clock.tick, 1);
assert.ok(clock.accumulator < Number.EPSILON);

assert.equal(clock.accumulate(-1), 0);
assert.equal(clock.tick, 1);

clock.reset();
assert.equal(clock.tick, 0);
assert.equal(clock.accumulator, 0);

const longPauseSteps = clock.accumulate(60);
assert.equal(longPauseSteps, MAX_SIMULATION_STEPS_PER_FRAME);
assert.equal(clock.tick, MAX_SIMULATION_STEPS_PER_FRAME);
assert.ok(clock.accumulator < FIXED_TIMESTEP_SECONDS);
assert.equal(clock.accumulate(0), 0);

const customClock = new FixedTimestep({
  stepSeconds: 0.1,
  maxStepsPerFrame: 3,
  maxAccumulatedFrameTime: 1,
});
assert.equal(customClock.accumulate(1), 3);
assert.equal(customClock.tick, 3);
assert.ok(customClock.accumulator < 0.1);

assert.equal(customClock.accumulate(0.1), 1);
assert.equal(customClock.tick, 4);

console.log("timestep tests ok");
