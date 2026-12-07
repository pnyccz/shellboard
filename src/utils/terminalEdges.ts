import type { Terminal } from "@xterm/xterm";

const EDGE_BACKGROUND = "--terminal-edge-background";

// xterm fits whole cells. For full-screen terminal apps, extend the rendered
// cell backgrounds across the leftover pixels without scaling the text or
// changing the grid reported to the PTY.
export function paintTerminalEdges(terminal: Terminal) {
  const screen = terminal.element?.querySelector<HTMLElement>(".xterm-screen");
  if (!screen) return;
  if (
    terminal.buffer.active.type !== "alternate" ||
    !screen.closest(".app--distraction-free")
  ) {
    screen.style.removeProperty(EDGE_BACKGROUND);
    return;
  }

  // The DOM renderer records its grid size inline. Shellboard's CSS stretches
  // the screen element to the full panel, so its client rect can be larger.
  const gridWidth = parseFloat(screen.style.width);
  const gridHeight = parseFloat(screen.style.height);
  const bounds = screen.getBoundingClientRect();
  const rows = screen.querySelector(".xterm-rows")?.children;
  if (!gridWidth || !gridHeight || !rows?.length) return;

  const backgrounds: string[] = [];
  const rightWidth = bounds.width - gridWidth;
  if (rightWidth > 0) {
    const cellHeight = gridHeight / rows.length;
    const stops = Array.from(rows, (row, index) => {
      const last = row.lastElementChild;
      const reachesEdge = last && last.getBoundingClientRect().right >= bounds.left + gridWidth - 1;
      const color = reachesEdge ? getComputedStyle(last).backgroundColor : "transparent";
      return `${color} ${index * cellHeight}px ${(index + 1) * cellHeight}px`;
    });
    // The final stop also colors the bottom-right corner.
    backgrounds.push(`linear-gradient(to bottom, ${stops.join(", ")}) right top / ${rightWidth}px 100% no-repeat`);
  }

  const bottomHeight = bounds.height - gridHeight;
  if (bottomHeight > 0) {
    const bottomRow = rows[rows.length - 1];
    const stops: string[] = [];
    let start = 0;
    for (const cell of bottomRow.children) {
      const end = Math.min(gridWidth, cell.getBoundingClientRect().right - bounds.left);
      if (end <= start) continue;
      stops.push(`${getComputedStyle(cell).backgroundColor} ${start}px ${end}px`);
      start = end;
    }
    if (start < gridWidth) stops.push(`transparent ${start}px ${gridWidth}px`);
    backgrounds.push(`linear-gradient(to right, ${stops.join(", ")}) left bottom / ${gridWidth}px ${bottomHeight}px no-repeat`);
  }

  if (backgrounds.length) {
    screen.style.setProperty(EDGE_BACKGROUND, backgrounds.join(", "));
  } else {
    screen.style.removeProperty(EDGE_BACKGROUND);
  }
}
