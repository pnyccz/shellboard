import type { IBufferCell, ITheme, Terminal } from "@xterm/xterm";

const EDGE_BACKGROUND = "--terminal-edge-background";
const ANSI_THEME_COLORS = [
  "black", "red", "green", "yellow", "blue", "magenta", "cyan", "white",
  "brightBlack", "brightRed", "brightGreen", "brightYellow", "brightBlue",
  "brightMagenta", "brightCyan", "brightWhite",
] as const;
const DEFAULT_ANSI = [
  "#2e3436", "#cc0000", "#4e9a06", "#c4a000", "#3465a4", "#75507b", "#06989a", "#d3d7cf",
  "#555753", "#ef2929", "#8ae234", "#fce94f", "#729fcf", "#ad7fa8", "#34e2e2", "#eeeeec",
];
const CUBE_LEVELS = [0, 95, 135, 175, 215, 255];

function cellBackground(cell: IBufferCell | undefined, theme: ITheme): string {
  if (!cell) return "transparent";
  const inverse = cell.isInverse();
  const rgb = inverse ? cell.isFgRGB() : cell.isBgRGB();
  const index = inverse ? cell.getFgColor() : cell.getBgColor();
  if (rgb) return `#${index.toString(16).padStart(6, "0")}`;
  if (inverse ? cell.isFgDefault() : cell.isBgDefault()) {
    return inverse ? theme.foreground ?? "#ffffff" : "transparent";
  }
  if (index < 16) return theme[ANSI_THEME_COLORS[index]] ?? DEFAULT_ANSI[index];
  const extended = theme.extendedAnsi?.[index - 16];
  if (extended) return extended;
  if (index >= 232) {
    const gray = 8 + (index - 232) * 10;
    return `rgb(${gray}, ${gray}, ${gray})`;
  }
  const cube = index - 16;
  return `rgb(${CUBE_LEVELS[Math.floor(cube / 36)]}, ${CUBE_LEVELS[Math.floor(cube / 6) % 6]}, ${CUBE_LEVELS[cube % 6]})`;
}

function paintWebglEdges(screen: HTMLElement, terminal: Terminal, gridWidth: number, gridHeight: number) {
  const buffer = terminal.buffer.active;
  const theme = terminal.options.theme ?? {};
  const cell = terminal.buffer.active.getNullCell();
  const rightWidth = screen.clientWidth - gridWidth;
  const bottomHeight = screen.clientHeight - gridHeight;
  const backgrounds: string[] = [];
  function stops(count: number, extent: number, colorAt: (index: number) => string) {
    return Array.from({ length: count }, (_, index) =>
      `${colorAt(index)} ${index * extent / count}px ${(index + 1) * extent / count}px`,
    ).join(", ");
  }
  if (rightWidth > 0) {
    const colors = stops(terminal.rows, gridHeight, (row) =>
      cellBackground(buffer.getLine(buffer.viewportY + row)?.getCell(terminal.cols - 1, cell), theme),
    );
    backgrounds.push(`linear-gradient(to bottom, ${colors}) right top / ${rightWidth}px ${gridHeight}px no-repeat`);
  }
  if (bottomHeight > 0) {
    const lastRow = buffer.getLine(buffer.viewportY + terminal.rows - 1);
    const colors = stops(terminal.cols, gridWidth, (column) =>
      cellBackground(lastRow?.getCell(column, cell), theme),
    );
    const corner = cellBackground(lastRow?.getCell(terminal.cols - 1, cell), theme);
    backgrounds.push(`linear-gradient(to right, ${colors}, ${corner} ${gridWidth}px 100%) left bottom / 100% ${bottomHeight}px no-repeat`);
  }
  if (backgrounds.length) screen.style.setProperty(EDGE_BACKGROUND, backgrounds.join(", "));
  else screen.style.removeProperty(EDGE_BACKGROUND);
}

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

  // Both renderers record their grid size inline. Shellboard's CSS stretches
  // the screen element to the full panel, so its client rect can be larger.
  const gridWidth = parseFloat(screen.style.width);
  const gridHeight = parseFloat(screen.style.height);
  const bounds = screen.getBoundingClientRect();
  const rows = screen.querySelector(".xterm-rows")?.children;
  if (!gridWidth || !gridHeight) return;
  if (!rows?.length) {
    paintWebglEdges(screen, terminal, gridWidth, gridHeight);
    return;
  }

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
