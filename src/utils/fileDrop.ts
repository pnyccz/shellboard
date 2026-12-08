import { IS_MAC } from "../shortcuts/binding";

export function fileDropTarget(position: { x: number; y: number }): Element | null {
  // Wry's macOS handler forwards AppKit points as-is. Other backends
  // report physical pixels, which need converting for DOM hit testing.
  const scale = IS_MAC ? 1 : window.devicePixelRatio;
  return document.elementFromPoint(position.x / scale, position.y / scale);
}

export function formatDroppedPaths(paths: string[]): string {
  return paths
    .filter((path) => path.startsWith("/") && !/[\x00-\x1f\x7f-\x9f]/.test(path))
    .map((path) => {
      if (/^[A-Za-z0-9_./-]+$/.test(path)) return path;
      // Escape apostrophes and backslashes outside the quoted segments,
      // where they behave the same in POSIX shells and fish.
      return "'" + path.replace(/['\\]/g, (character) => "'\\" + character + "'") + "'";
    })
    .join(" ");
}
