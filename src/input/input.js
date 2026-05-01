import {
  Action,
  ALL_ACTIONS,
  normalizeKeyBindings,
} from "./actions.js";
import { InputMode, isGameplayInputMode } from "./modes.js";
import { loadKeyBindings, saveKeyBindings } from "../storage/settings.js";

const GLOBAL_ACTIONS = new Set([
  Action.PAUSE,
  Action.TOGGLE_HUD,
  Action.SCREENSHOT,
  Action.DEBUG,
  Action.TOGGLE_PERSPECTIVE,
  Action.FULLSCREEN,
]);

export class Input {
  constructor(canvas, keyBindings = loadKeyBindings(), mode = InputMode.PAUSE) {
    this.canvas = canvas;
    this.keys = new Set();
    this.mouseButtons = new Set();
    this.actionDown = new Set();
    this.actionPressed = new Set();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheelDelta = 0;
    this.locked = false;
    this.mode = mode;
    this.keyBindings = normalizeKeyBindings(keyBindings);
    this.keyboardActions = new Map();
    this.mouseActions = new Map();
    this.rebuildBindingMaps();

    this.onPointerLockChange = this.onPointerLockChange.bind(this);
    this.bind();
  }

  rebuildBindingMaps() {
    this.keyboardActions.clear();
    this.mouseActions.clear();

    for (const action of ALL_ACTIONS) {
      for (const binding of this.keyBindings[action] || []) {
        const map = binding.type === "keyboard" ? this.keyboardActions : this.mouseActions;
        const key = binding.type === "keyboard" ? binding.code : binding.button;
        const actions = map.get(key) || [];
        actions.push(action);
        map.set(key, actions);
      }
    }
  }

  setKeyBindings(keyBindings, persist = true) {
    this.keyBindings = normalizeKeyBindings(keyBindings);
    this.rebuildBindingMaps();
    this.clearAll();
    if (persist) saveKeyBindings(this.keyBindings);
  }

  setMode(mode) {
    const changed = this.mode !== mode;
    this.mode = mode;

    if (changed) {
      this.clearAll();
    }

    if (!this.isGameplayMode()) {
      this.releaseLock();
    }
  }

  bind() {
    document.addEventListener("pointerlockchange", this.onPointerLockChange);

    document.addEventListener("keydown", (event) => {
      const actions = (this.keyboardActions.get(event.code) || []).filter((action) => (
        this.shouldCaptureAction(action)
      ));
      if (actions.length === 0) return;

      const wasDown = this.keys.has(event.code);
      this.keys.add(event.code);
      event.preventDefault();

      for (const action of actions) {
        this.actionDown.add(action);
        if (!wasDown && !event.repeat) {
          this.actionPressed.add(action);
        }
      }
    });

    document.addEventListener("keyup", (event) => {
      this.keys.delete(event.code);
      for (const action of (this.keyboardActions.get(event.code) || []).filter((candidate) => (
        this.shouldCaptureAction(candidate)
      ))) {
        if (!this.isActionBoundInputActive(action)) {
          this.actionDown.delete(action);
        }
      }
    });

    document.addEventListener("mousemove", (event) => {
      if (!this.isGameplayMode() || !this.locked) return;
      this.mouseDX += event.movementX;
      this.mouseDY += event.movementY;
    });

    this.canvas.addEventListener("mousedown", (event) => {
      if (!this.isGameplayMode()) return;

      if (!this.locked) {
        this.requestLock();
        event.preventDefault();
        return;
      }

      this.mouseButtons.add(event.button);
      for (const action of this.mouseActions.get(event.button) || []) {
        this.actionDown.add(action);
        this.actionPressed.add(action);
      }
      event.preventDefault();
    });

    document.addEventListener("mouseup", (event) => {
      if (!this.isGameplayMode()) return;

      this.mouseButtons.delete(event.button);
      for (const action of this.mouseActions.get(event.button) || []) {
        if (!this.isActionBoundInputActive(action)) {
          this.actionDown.delete(action);
        }
      }
    });

    this.canvas.addEventListener("contextmenu", (event) => {
      event.preventDefault();
    });

    this.canvas.addEventListener("wheel", (event) => {
      if (!this.isGameplayMode()) return;

      this.wheelDelta += Math.sign(event.deltaY);
      event.preventDefault();
    }, { passive: false });
  }

  onPointerLockChange() {
    this.locked = document.pointerLockElement === this.canvas;
  }

  requestLock() {
    if (!this.isGameplayMode() || typeof this.canvas.requestPointerLock !== "function") {
      return Promise.resolve(false);
    }

    try {
      const request = this.canvas.requestPointerLock();
      if (request && typeof request.then === "function") {
        return request.then(() => true).catch(() => false);
      }
    } catch {
      return Promise.resolve(false);
    }

    return Promise.resolve(true);
  }

  releaseLock() {
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock?.();
    }
    this.locked = false;
  }

  isGameplayMode() {
    return isGameplayInputMode(this.mode);
  }

  shouldCaptureAction(action) {
    return this.isGameplayMode() || GLOBAL_ACTIONS.has(action);
  }

  eventMatchesAction(event, action) {
    return (
      this.shouldCaptureAction(action) &&
      (this.keyboardActions.get(event.code) || []).includes(action)
    );
  }

  isActionDown(action) {
    return this.actionDown.has(action);
  }

  consumeActionPress(action) {
    const pressed = this.actionPressed.has(action);
    this.actionPressed.delete(action);
    return pressed;
  }

  isActionBoundInputActive(action) {
    for (const binding of this.keyBindings[action] || []) {
      if (binding.type === "keyboard" && this.keys.has(binding.code)) return true;
      if (binding.type === "mouse" && this.mouseButtons.has(binding.button)) return true;
    }

    return false;
  }

  consumePointerDelta() {
    const dx = this.mouseDX;
    const dy = this.mouseDY;
    this.mouseDX = 0;
    this.mouseDY = 0;
    return [dx, dy];
  }

  consumeWheelDelta() {
    const value = this.wheelDelta;
    this.wheelDelta = 0;
    return value;
  }

  clearTransient() {
    this.actionPressed.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheelDelta = 0;
  }

  clearAll() {
    this.keys.clear();
    this.mouseButtons.clear();
    this.actionDown.clear();
    this.clearTransient();
  }

  endSimulationTick() {
    this.actionPressed.clear();
  }

  endFrame() {
    this.endSimulationTick();
  }
}
