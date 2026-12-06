/**
 * Applies user-supplied inline cell corrections before conversion (PRD §6.9.4).
 * Overrides are scoped to a worksheet and A1-style cell address.
 */

export function coerceOverrideValue(raw) {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim();
  if (text === '') return null;
  if (text.toLowerCase() === 'true') return true;
  if (text.toLowerCase() === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(text) && text.length <= 15) return Number(text);
  return String(raw);
}

function decodeAddress(address) {
  const match = /^([A-Z]{1,3})([1-9][0-9]{0,6})$/.exec(address);
  let column = 0;
  for (const character of match[1]) column = column * 26 + (character.charCodeAt(0) - 64);
  return { r: Number(match[2]) - 1, c: column - 1 };
}

function isDenseWorksheet(worksheet) {
  return worksheet['!data'] !== undefined || Array.isArray(worksheet[0]);
}

function buildOverrideCell(value, previousStyle) {
  if (value === null) return { t: 'z', v: undefined, s: previousStyle };
  if (typeof value === 'number') return { t: 'n', v: value, w: String(value), s: previousStyle };
  if (typeof value === 'boolean') return { t: 'b', v: value, s: previousStyle };
  return { t: 's', v: String(value), w: String(value), s: previousStyle };
}

export function applyCellOverrides(worksheet, overrides = [], sheetName) {
  if (!worksheet) return 0;

  let applied = 0;
  const dense = isDenseWorksheet(worksheet);
  for (const override of overrides) {
    if (!override || override.sheet !== sheetName || typeof override.address !== 'string') continue;
    if (!/^[A-Z]{1,3}[1-9][0-9]{0,6}$/i.test(override.address)) continue;

    const address = override.address.toUpperCase();
    const value = coerceOverrideValue(override.value);

    if (dense) {
      const { r, c } = decodeAddress(address);
      const row = worksheet[r] || (worksheet[r] = []);
      row[c] = buildOverrideCell(value, row[c]?.s);
    } else {
      worksheet[address] = buildOverrideCell(value, worksheet[address]?.s);
    }

    applied += 1;
  }

  return applied;
}