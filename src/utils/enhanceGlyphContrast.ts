const plainText = /^[\p{L}\p{M}\p{N}\p{P} ]+$/u;

/** Increase partial glyph coverage while preserving the original color endpoints. */
export function enhanceGlyphContrast(
  image: ImageData,
  text: string,
  backgroundRgba: number,
  foregroundRgba: number,
): void {
  if (!plainText.test(text) || (foregroundRgba & 255) !== 255) return;
  const transparent = (backgroundRgba & 255) === 0;
  if (!transparent && (backgroundRgba & 255) !== 255) return;

  const background = [backgroundRgba >>> 24, (backgroundRgba >>> 16) & 255, (backgroundRgba >>> 8) & 255];
  const delta = [foregroundRgba >>> 24, (foregroundRgba >>> 16) & 255, (foregroundRgba >>> 8) & 255]
    .map((channel, index) => channel - background[index]);
  const distance = delta.reduce((sum, channel) => sum + channel ** 2, 0);
  if (distance === 0) return;

  const pixels = image.data;
  for (let offset = 0; offset < pixels.length; offset += 4) {
    const alpha = pixels[offset + 3];
    if (transparent) {
      pixels[offset + 3] = Math.min(255, alpha * 1.15);
      continue;
    }

    // The opaque atlas raster has already mixed the text and background.
    // Recover coverage by projecting onto that color segment.
    const coverage = delta.reduce(
      (sum, channel, index) => sum + channel * (pixels[offset + index] - background[index]),
      0,
    ) / distance;
    if (coverage <= 0 || coverage >= 1 || delta.some((channel, index) =>
      Math.abs(pixels[offset + index] - (background[index] + coverage * channel)) > 2
    )) continue;
    const extra = Math.min(1, coverage * 1.15) - coverage;
    for (let index = 0; index < 3; index++) {
      pixels[offset + index] += delta[index] * extra;
    }
  }
}
