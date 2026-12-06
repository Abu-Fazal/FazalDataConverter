/**
 * Helpers for SheetJS dense worksheets (TRD §7.6 / §8 performance path).
 *
 * Dense worksheets store each row as an array keyed by the 0-based row index;
 * newer SheetJS releases also expose the same rows through `!data`. Indexed
 * access avoids encoding an A1 address for every cell, which dominates large
 * workbook conversions.
 */

export function denseRowAccessor(worksheet) {
  const data = worksheet['!data'];
  if (Array.isArray(data)) return (rowNumber) => data[rowNumber];
  return (rowNumber) => worksheet[rowNumber];
}

/**
 * Most cells carry SheetJS' default style (`patternType: 'none'`); only
 * non-default styling or a non-General number format produces a sidecar entry.
 */
export function hasExportableStyle(cell) {
  const style = cell?.s;
  if (style) {
    if (style.patternType && style.patternType !== 'none') return true;
    if (style.fgColor?.rgb || style.bgColor?.rgb) return true;
  }
  return Boolean(cell?.z && cell.z !== 'General');
}
