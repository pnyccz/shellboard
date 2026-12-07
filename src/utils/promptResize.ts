import type { IMarker, Terminal } from "@xterm/xterm";

/** Clear only the on-screen Zsh prompt that the shell will redraw on resize. */
export function promptEraseSequence(terminal: Terminal, prompt: IMarker): string | null {
  const buffer = terminal.buffer.active;
  const first = prompt.line - buffer.baseY;
  const last = buffer.cursorY;
  if (
    prompt.isDisposed ||
    buffer.type !== "normal" ||
    buffer.viewportY !== buffer.baseY ||
    terminal.modes.originMode ||
    first < 0 ||
    first > last ||
    terminal.cols <= buffer.cursorX ||
    buffer.getLine(prompt.line)?.isWrapped !== false
  ) {
    return null;
  }

  // The cursor may be in the middle of a multi-line edit. Leave the screen
  // alone if the end of the live prompt cannot be inferred from its rows.
  for (let row = last + 1; row < terminal.rows; row++) {
    const line = buffer.getLine(buffer.baseY + row);
    if (line?.isWrapped || line?.translateToString(true)) return null;
  }

  // Full-line erase clears xterm's soft-wrap flags without removing rows.
  // Restore the cursor by position so Zsh keeps its old vertical offset.
  let sequence = "";
  for (let row = first; row <= last; row++) {
    sequence += `\x1b[${row + 1};1H\x1b[2K`;
  }
  return sequence + `\x1b[${last + 1};${buffer.cursorX + 1}H`;
}
