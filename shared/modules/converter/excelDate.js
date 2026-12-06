/**
 * Excel date/time handling shared by the backend conversion engine, the output
 * verifier, and the browser fallback (TRD §7.5).
 *
 * Excel stores dates as serial numbers whose meaning depends on the workbook
 * date system and on the cell number format. Output must be timezone-free and
 * must not force a time component onto date-only cells, so values are derived
 * from the serial arithmetic instead of a JS Date (whose `toISOString()` is
 * shifted by the machine timezone).
 */

/**
 * SheetJS read options. Returned fresh because SheetJS mutates the options
 * object it receives (it injects `type`), which a shared frozen object breaks.
 *
 * `cellText: false` skips the formatted `.w` string for every cell (a large
 * share of parse time on dense workbooks); dates are derived from the serial
 * and number format, so `.w` is only a fallback for pre-parsed `t: 'd'` cells.
 */
export function excelReadOptions({ dense = false } = {}) {
  return {
    cellFormula: true,
    cellDates: false,
    cellNF: true,
    cellStyles: true,
    cellText: false,
    dense,
  };
}

const DAY_SECONDS = 86400;

// Built-in number formats that carry date/time tokens (ECMA-376 §18.8.30).
const BUILTIN_DATE_FORMATS = {
  14: 'mm-dd-yy',
  15: 'd-mmm-yy',
  16: 'd-mmm',
  17: 'mmm-yy',
  18: 'h:mm AM/PM',
  19: 'h:mm:ss AM/PM',
  20: 'h:mm',
  21: 'h:mm:ss',
  22: 'm/d/yy h:mm',
  27: 'yyyy-mm-dd',
  28: 'm-d',
  29: 'm-d',
  30: 'm-d-yy',
  31: 'yyyy-mm-dd',
  32: 'h:mm',
  33: 'h:mm:ss',
  34: 'h:mm',
  35: 'h:mm:ss',
  36: 'yyyy-mm',
  45: 'mm:ss',
  46: '[h]:mm:ss',
  47: 'mm:ss.0',
  50: 'yyyy-mm',
  51: 'm-d',
  52: 'yyyy-mm',
  53: 'm-d',
  54: 'm-d',
  55: 'h:mm',
  56: 'h:mm:ss',
  57: 'yyyy-mm',
  58: 'm-d',
};

export function builtinDateFormatCode(numFmtId) {
  return BUILTIN_DATE_FORMATS[numFmtId] || null;
}

/**
 * Classifies a number format as `date`, `time`, `datetime`, or null (non-date).
 * Elapsed-time formats such as `[h]:mm:ss` count as time; `m` is read as
 * minutes only when the format also carries hours/seconds.
 */
export function classifyExcelDateFormat(formatCode) {
  if (typeof formatCode !== 'string' || formatCode.trim() === '') return null;

  const section = formatCode.split(';')[0];
  if (/^general$/i.test(section.trim())) return null;

  const elapsedTime = /\[[hms]+\]/i.test(section);
  const hasAmPm = /am\/pm|a\/p/i.test(section);

  const tokens = section
    .replace(/"[^"]*"/g, '')
    .replace(/\\./g, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/_.?/g, '')
    .replace(/\*.?/g, '')
    .replace(/am\/pm|a\/p/gi, '')
    .toLowerCase();

  const hasYear = tokens.includes('y');
  const hasDay = tokens.includes('d');
  const hasHour = tokens.includes('h');
  const hasSecond = tokens.includes('s');
  const hasMonth = tokens.includes('m');

  const isTime = elapsedTime || hasAmPm || hasHour || hasSecond;
  const isDate = hasYear || hasDay || (!isTime && hasMonth);

  if (isTime && isDate) return 'datetime';
  if (isTime) return 'time';
  if (isDate) return 'date';
  return null;
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

function pad4(value) {
  return String(value).padStart(4, '0');
}

/**
 * Converts an Excel serial number to UTC calendar parts without timezone
 * influence. The 1900 system includes Excel's fictitious 1900-02-29, which is
 * accounted for from serial 60 onward.
 */
export function excelSerialToParts(serial, { date1904 = false } = {}) {
  const totalSeconds = Math.round(serial * DAY_SECONDS);
  const dayIndex = Math.floor(totalSeconds / DAY_SECONDS);
  const secondOfDay = totalSeconds - dayIndex * DAY_SECONDS;

  const baseUtc = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 31);
  const leapBugAdjustment = !date1904 && dayIndex >= 60 ? 1 : 0;
  const calendarDate = new Date(baseUtc + (dayIndex - leapBugAdjustment) * 86400000);

  return {
    year: calendarDate.getUTCFullYear(),
    month: calendarDate.getUTCMonth() + 1,
    day: calendarDate.getUTCDate(),
    hour: Math.floor(secondOfDay / 3600),
    minute: Math.floor((secondOfDay % 3600) / 60),
    second: secondOfDay % 60,
  };
}

/**
 * Inverse of `excelSerialToParts`: builds the serial number for UTC calendar
 * parts, honouring the workbook date system and the 1900 leap-year bug.
 * Used when Workbook JSON date/time cells are written back to Excel so the
 * value stays timezone-free and survives a round-trip unchanged.
 */
export function excelPartsToSerial(
  { year, month, day, hour = 0, minute = 0, second = 0, millisecond = 0 },
  { date1904 = false } = {},
) {
  const utc = Date.UTC(year, month - 1, day, hour, minute, second);
  const fraction = millisecond / 86400000;
  if (date1904) {
    return (utc - Date.UTC(1904, 0, 1)) / 86400000 + fraction;
  }
  let serial = (utc - Date.UTC(1899, 11, 31)) / 86400000;
  // Serial 60 is Excel's fictitious 1900-02-29; later dates shift by one day.
  if (serial >= 60) serial += 1;
  return serial + fraction;
}

function renderParts(parts, kind) {
  const date = `${pad4(parts.year)}-${pad2(parts.month)}-${pad2(parts.day)}`;
  const time = `${pad2(parts.hour)}:${pad2(parts.minute)}:${pad2(parts.second)}`;
  if (kind === 'date') return date;
  if (kind === 'time') return time;
  return `${date}T${time}`;
}

/**
 * Formats a numeric cell when its number format marks it as a date/time.
 * Returns `{ value, type }` or null when the format is not date-like.
 */
export function formatExcelSerialDate(serial, formatCode, { date1904 = false } = {}) {
  const kind = classifyExcelDateFormat(formatCode);
  if (!kind) return null;
  return { value: renderParts(excelSerialToParts(serial, { date1904 }), kind), type: kind };
}

function normalizeFormattedText(text, kind) {
  if (typeof text !== 'string') return null;
  const dateMatch = text.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  const timeMatch = text.match(/(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/);

  const date = dateMatch
    ? `${pad4(dateMatch[1])}-${pad2(dateMatch[2])}-${pad2(dateMatch[3])}`
    : null;
  const time = timeMatch
    ? `${pad2(timeMatch[1])}:${pad2(timeMatch[2])}:${pad2(timeMatch[3] || 0)}`
    : null;

  if (kind === 'date') return date;
  if (kind === 'time') return time;
  if (date && time) return `${date}T${time}`;
  return date || time;
}

/**
 * Normalises a SheetJS cell into `{ value, type, isDate }`.
 *
 * `cellDates` is disabled intentionally: SheetJS' Date objects are built in
 * local time and lose the original wall-clock value, so only the serial and
 * number format are trusted here.
 */
export function readExcelCell(cell, { date1904 = false } = {}) {
  if (!cell || cell.v === undefined) return { value: null, type: null, isDate: false };

  // SheetJS represents a cell that exists without a cached value (for example a
  // formula that was never calculated) as a stub carrying `v:0`. The stub must
  // not leak a literal zero; TRD §8.8 requires a null value instead.
  if (cell.t === 'z') return { value: null, type: 'null', isDate: false };

  if (cell.t === 'e') return { value: null, type: 'error', isDate: false };
  if (cell.t === 'b') return { value: Boolean(cell.v), type: 'boolean', isDate: false };

  if (cell.t === 'n' && typeof cell.v === 'number') {
    const formatted = formatExcelSerialDate(cell.v, cell.z, { date1904 });
    if (formatted) return { ...formatted, isDate: true };
    return { value: cell.v, type: 'number', isDate: false };
  }

  if (cell.t === 'd') {
    const kind = classifyExcelDateFormat(cell.z) || 'datetime';
    const fromText = normalizeFormattedText(cell.w, kind);
    if (fromText) return { value: fromText, type: kind, isDate: true };
    if (cell.v instanceof Date) {
      const parts = {
        year: cell.v.getUTCFullYear(),
        month: cell.v.getUTCMonth() + 1,
        day: cell.v.getUTCDate(),
        hour: cell.v.getUTCHours(),
        minute: cell.v.getUTCMinutes(),
        second: cell.v.getUTCSeconds(),
      };
      return { value: renderParts(parts, kind), type: kind, isDate: true };
    }
    return { value: null, type: kind, isDate: true };
  }

  return { value: cell.v, type: 'string', isDate: false };
}
