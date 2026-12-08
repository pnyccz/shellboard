const plainText = /^[\p{L}\p{M}\p{N}\p{P} ]+$/u;
const glyphMasks = new WeakMap<CanvasRenderingContext2D, CanvasRenderingContext2D>();

function maskContext(source: CanvasRenderingContext2D): CanvasRenderingContext2D | undefined {
  let mask = glyphMasks.get(source);
  if (!mask) {
    mask = source.canvas.ownerDocument.createElement("canvas")
      .getContext("2d", { willReadFrequently: true }) ?? undefined;
    if (!mask) return;
    glyphMasks.set(source, mask);
  }
  if (mask.canvas.width !== source.canvas.width) mask.canvas.width = source.canvas.width;
  if (mask.canvas.height !== source.canvas.height) mask.canvas.height = source.canvas.height;
  return mask;
}

/**
 * Rasterize ordinary text in one neutral color before applying its palette.
 * WebKit rasterizes dark and light text differently on opaque backgrounds.
 * Sharing a color-independent shape keeps a block cursor from shifting it.
 * Return false to let xterm handle decorated, multicolor, or custom glyphs.
 */
export function enhanceGlyphContrast(
  image: ImageData,
  source: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  backgroundRgba: number,
  foregroundRgba: number,
): boolean {
  const backgroundAlpha = backgroundRgba & 255;
  if (!plainText.test(text) || (backgroundAlpha !== 0 && backgroundAlpha !== 255)) {
    return false;
  }
  const mask = maskContext(source);
  if (!mask) return false;
  mask.clearRect(0, 0, image.width, image.height);
  mask.font = source.font;
  mask.textBaseline = source.textBaseline;
  mask.fillStyle = "#fff";
  mask.fillText(text, x, y);
  const coverage = mask.getImageData(0, 0, image.width, image.height).data;
  const pixels = image.data;
  const background = [backgroundRgba >>> 24, (backgroundRgba >>> 16) & 255, (backgroundRgba >>> 8) & 255];
  const foreground = [foregroundRgba >>> 24, (foregroundRgba >>> 16) & 255, (foregroundRgba >>> 8) & 255];
  const foregroundAlpha = (foregroundRgba & 255) / 255;

  for (let offset = 0; offset < pixels.length; offset += 4) {
    const alpha = Math.min(1, coverage[offset + 3] * 1.15 / 255) * foregroundAlpha;
    if (alpha === 0 || backgroundAlpha === 0) {
      pixels[offset] = foreground[0];
      pixels[offset + 1] = foreground[1];
      pixels[offset + 2] = foreground[2];
      pixels[offset + 3] = 255 * alpha;
      continue;
    }
    for (let channel = 0; channel < 3; channel++) {
      pixels[offset + channel] = background[channel] + (foreground[channel] - background[channel]) * alpha;
    }
    pixels[offset + 3] = 255;
  }
  return true;
}
