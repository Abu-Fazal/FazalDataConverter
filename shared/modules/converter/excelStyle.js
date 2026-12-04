/**
 * Shared normalisation of the supported cell-styling subset (TRD §7.6.A, §8.9).
 *
 * Normal Data JSON keeps plain scalar records; available cell styling is
 * exported separately as a sparse map of `Sheet!A1` → style object so the
 * backend converter, the verifier and the browser fallback agree byte-for-byte
 * on the sidecar representation.
 */

function normalizeColor(color) {
  const rgb = color?.rgb;
  if (typeof rgb !== 'string') return null;
  const upper = rgb.trim().toUpperCase();
  if (!upper) return null;
  // SheetJS strips an opaque alpha channel; keep the 6-hex form for parity.
  if (upper.length === 8 && upper.startsWith('FF')) return upper.slice(2);
  return upper;
}

/**
 * Builds a stable style entry. Returns null when the cell has no supported
 * styling, so the sidecar stays sparse and an absent entry means null.
 */
export function normalizeCellStyle({ patternType, fgColor, bgColor, numberFormat } = {}) {
  const style = {};

  if (patternType && patternType !== 'none') style.patternType = patternType;

  const foreground = normalizeColor(fgColor);
  if (foreground) style.fgColor = { rgb: foreground };
  const background = normalizeColor(bgColor);
  if (background) style.bgColor = { rgb: background };

  if (numberFormat && numberFormat !== 'General') style.numberFormat = numberFormat;

  return Object.keys(style).length > 0 ? style : null;
}

/** Sidecar entry for a SheetJS cell read with cellStyles/cellNF enabled. */
export function extractSheetJsStyle(cell) {
  if (!cell) return null;
  const style = cell.s || {};
  return normalizeCellStyle({
    patternType: style.patternType,
    fgColor: style.fgColor,
    bgColor: style.bgColor,
    numberFormat: cell.z,
  });
}
