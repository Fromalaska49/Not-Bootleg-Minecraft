import {
  FIXED_TIMESTEP_SECONDS,
  MAX_ACCUMULATED_FRAME_TIME_SECONDS,
  MAX_SIMULATION_STEPS_PER_FRAME,
} from "./config.js";

export class FixedTimestep {
  constructor({
    stepSeconds = FIXED_TIMESTEP_SECONDS,
    maxStepsPerFrame = MAX_SIMULATION_STEPS_PER_FRAME,
    maxAccumulatedFrameTime = MAX_ACCUMULATED_FRAME_TIME_SECONDS,
  } = {}) {
    this.stepSeconds = stepSeconds;
    this.maxStepsPerFrame = maxStepsPerFrame;
    this.maxAccumulatedFrameTime = maxAccumulatedFrameTime;
    this.accumulator = 0;
    this.tick = 0;
  }

  reset() {
    this.accumulator = 0;
    this.tick = 0;
  }

  accumulate(frameSeconds) {
    const clampedFrameSeconds = Math.min(
      Math.max(0, frameSeconds),
      this.maxAccumulatedFrameTime,
    );
    this.accumulator += clampedFrameSeconds;

    let steps = 0;
    while (this.accumulator >= this.stepSeconds && steps < this.maxStepsPerFrame) {
      this.accumulator -= this.stepSeconds;
      this.tick += 1;
      steps += 1;
    }

    if (this.accumulator >= this.stepSeconds) {
      this.accumulator = Math.min(this.accumulator, this.stepSeconds - Number.EPSILON);
    }

    return steps;
  }
}
