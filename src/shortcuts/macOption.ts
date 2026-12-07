import { IS_MAC } from "./binding";

export type MacOptionAsAlt = "off" | "left" | "right" | "both";

export function isMacOptionAsAlt(value: unknown): value is MacOptionAsAlt {
  return value === "off" || value === "left" || value === "right" || value === "both";
}

const heldOptions = new Set<string>();

export function trackMacOptionKeys() {
  if (!IS_MAC) return;

  function onKey(event: KeyboardEvent) {
    if (event.code === "AltLeft" || event.code === "AltRight") {
      if (event.type === "keydown") heldOptions.add(event.code);
      else heldOptions.delete(event.code);
    } else if (!event.altKey) {
      heldOptions.clear();
    }
  }

  function clear() {
    heldOptions.clear();
  }

  // Capture presses even if a dialog or an app shortcut consumes the event.
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("keyup", onKey, true);
  window.addEventListener("blur", clear);
  return () => {
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("keyup", onKey, true);
    window.removeEventListener("blur", clear);
    clear();
  };
}

export function sendsMacOptionAsAlt(mode: MacOptionAsAlt): boolean {
  return mode === "both"
    || (mode === "left" && heldOptions.has("AltLeft"))
    || (mode === "right" && heldOptions.has("AltRight"));
}
