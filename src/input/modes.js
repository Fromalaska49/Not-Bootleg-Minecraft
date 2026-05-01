export const InputMode = Object.freeze({
  GAMEPLAY: "gameplay",
  PAUSE: "pause",
  INVENTORY: "inventory",
  CONTAINER: "container",
  SETTINGS: "settings",
  DEATH: "death",
});

export const GUI_INPUT_MODES = Object.freeze([
  InputMode.PAUSE,
  InputMode.INVENTORY,
  InputMode.CONTAINER,
  InputMode.SETTINGS,
  InputMode.DEATH,
]);

export function isGuiInputMode(mode) {
  return GUI_INPUT_MODES.includes(mode);
}

export function isGameplayInputMode(mode) {
  return mode === InputMode.GAMEPLAY;
}
