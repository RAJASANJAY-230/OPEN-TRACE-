/**
 * Minimal, dependency-free CSV reader/writer.
 *
 * RFC 4180 quoting: fields containing a comma, quote or newline are wrapped in
 * double quotes and inner quotes are doubled. A UTF-8 BOM is tolerated on read
 * (Excel adds one) and a BOM is written on export so Excel opens it as UTF-8 —
 * important because contributor names and ₹ amounts are non-ASCII.
 */

export function parseCsv(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (inQuotes) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\r') {
      // handled by \n
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  // Drop trailing empty rows.
  while (rows.length > 0 && rows[rows.length - 1].every((cell) => cell.trim() === '')) {
    rows.pop();
  }
  return rows;
}

function escapeCell(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

/** Serialise rows to CSV with a UTF-8 BOM and CRLF line endings. */
export function toCsv(rows: (string | number)[][]): string {
  const body = rows.map((row) => row.map((cell) => escapeCell(String(cell ?? ''))).join(',')).join('\r\n');
  return `\uFEFF${body}\r\n`;
}

/**
 * Header-keyed rows, tolerant of whitespace and case. Use for imports where
 * column order must not matter.
 */
export function rowsToObjects(rows: string[][]): Record<string, string>[] {
  if (rows.length === 0) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase());
  return rows.slice(1).map((row) => {
    const record: Record<string, string> = {};
    header.forEach((key, index) => {
      if (!key) return;
      record[key] = (row[index] ?? '').trim();
    });
    return record;
  });
}
