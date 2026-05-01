export const Action = Object.freeze({
  FORWARD: "forward",
  BACK: "back",
  LEFT: "left",
  RIGHT: "right",
  JUMP: "jump",
  SNEAK: "sneak",
  SPRINT: "sprint",
  ATTACK: "attack",
  USE: "use",
  PICK_BLOCK: "pickBlock",
  INVENTORY: "inventory",
  DROP: "drop",
  PAUSE: "pause",
  TOGGLE_HUD: "toggleHud",
  SCREENSHOT: "screenshot",
  DEBUG: "debug",
  TOGGLE_PERSPECTIVE: "togglePerspective",
  FULLSCREEN: "fullscreen",
  HOTBAR_1: "hotbar1",
  HOTBAR_2: "hotbar2",
  HOTBAR_3: "hotbar3",
  HOTBAR_4: "hotbar4",
  HOTBAR_5: "hotbar5",
  HOTBAR_6: "hotbar6",
  HOTBAR_7: "hotbar7",
  HOTBAR_8: "hotbar8",
  HOTBAR_9: "hotbar9",
});

export const ALL_ACTIONS = Object.freeze(Object.values(Action));

export const HOTBAR_ACTIONS = Object.freeze([
  Action.HOTBAR_1,
  Action.HOTBAR_2,
  Action.HOTBAR_3,
  Action.HOTBAR_4,
  Action.HOTBAR_5,
  Action.HOTBAR_6,
  Action.HOTBAR_7,
  Action.HOTBAR_8,
  Action.HOTBAR_9,
]);

export const DEFAULT_KEY_BINDINGS = Object.freeze({
  [Action.FORWARD]: [{ type: "keyboard", code: "KeyW" }],
  [Action.BACK]: [{ type: "keyboard", code: "KeyS" }],
  [Action.LEFT]: [{ type: "keyboard", code: "KeyA" }],
  [Action.RIGHT]: [{ type: "keyboard", code: "KeyD" }],
  [Action.JUMP]: [{ type: "keyboard", code: "Space" }],
  [Action.SNEAK]: [{ type: "keyboard", code: "ShiftLeft" }],
  [Action.SPRINT]: [{ type: "keyboard", code: "ControlLeft" }],
  [Action.ATTACK]: [{ type: "mouse", button: 0 }],
  [Action.USE]: [{ type: "mouse", button: 2 }],
  [Action.PICK_BLOCK]: [{ type: "mouse", button: 1 }],
  [Action.INVENTORY]: [{ type: "keyboard", code: "KeyE" }],
  [Action.DROP]: [{ type: "keyboard", code: "KeyQ" }],
  [Action.PAUSE]: [{ type: "keyboard", code: "Escape" }],
  [Action.TOGGLE_HUD]: [{ type: "keyboard", code: "F1" }],
  [Action.SCREENSHOT]: [{ type: "keyboard", code: "F2" }],
  [Action.DEBUG]: [{ type: "keyboard", code: "F3" }],
  [Action.TOGGLE_PERSPECTIVE]: [{ type: "keyboard", code: "F5" }],
  [Action.FULLSCREEN]: [{ type: "keyboard", code: "F11" }],
  [Action.HOTBAR_1]: [{ type: "keyboard", code: "Digit1" }],
  [Action.HOTBAR_2]: [{ type: "keyboard", code: "Digit2" }],
  [Action.HOTBAR_3]: [{ type: "keyboard", code: "Digit3" }],
  [Action.HOTBAR_4]: [{ type: "keyboard", code: "Digit4" }],
  [Action.HOTBAR_5]: [{ type: "keyboard", code: "Digit5" }],
  [Action.HOTBAR_6]: [{ type: "keyboard", code: "Digit6" }],
  [Action.HOTBAR_7]: [{ type: "keyboard", code: "Digit7" }],
  [Action.HOTBAR_8]: [{ type: "keyboard", code: "Digit8" }],
  [Action.HOTBAR_9]: [{ type: "keyboard", code: "Digit9" }],
});

export function cloneKeyBindings(bindings = DEFAULT_KEY_BINDINGS) {
  const clone = {};

  for (const action of ALL_ACTIONS) {
    clone[action] = (bindings[action] || []).map((binding) => ({ ...binding }));
  }

  return clone;
}

export function normalizeKeyBindings(bindings) {
  const normalized = cloneKeyBindings();

  if (!bindings || typeof bindings !== "object") {
    return normalized;
  }

  for (const action of ALL_ACTIONS) {
    if (!Array.isArray(bindings[action])) continue;

    const valid = bindings[action]
      .filter((binding) => binding && (binding.type === "keyboard" || binding.type === "mouse"))
      .map((binding) => {
        if (binding.type === "keyboard" && typeof binding.code === "string") {
          return { type: "keyboard", code: binding.code };
        }

        if (binding.type === "mouse" && Number.isInteger(binding.button)) {
          return { type: "mouse", button: binding.button };
        }

        return null;
      })
      .filter(Boolean);

    if (valid.length > 0) {
      normalized[action] = valid;
    }
  }

  return normalized;
}
