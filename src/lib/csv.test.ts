import { describe, expect, it } from 'vitest';
import { parseCsv, rowsToObjects, toCsv } from './csv';

describe('parseCsv', () => {
  it('parses a simple table', () => {
    expect(parseCsv('a,b\n1,2\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('handles quoted fields with commas, quotes and newlines', () => {
    const csv = 'name,note\n"Menon, Aarav","He said ""hi""\nthen left"';
    const rows = parseCsv(csv);
    expect(rows[1][0]).toBe('Menon, Aarav');
    expect(rows[1][1]).toBe('He said "hi"\nthen left');
  });

  it('tolerates CRLF and a UTF-8 BOM (Excel exports)', () => {
    const rows = parseCsv('\uFEFFa,b\r\n1,2\r\n');
    expect(rows).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('handles empty fields and a trailing newline', () => {
    expect(parseCsv('a,,c\n1,,\n')).toEqual([
      ['a', '', 'c'],
      ['1', '', ''],
    ]);
  });

  it('returns an empty array for empty input', () => {
    expect(parseCsv('')).toEqual([]);
    expect(parseCsv('\n\n')).toEqual([]);
  });
});

describe('toCsv', () => {
  it('quotes only when necessary and escapes inner quotes', () => {
    const csv = toCsv([
      ['name', 'amount'],
      ['Menon, Aarav', '₹1,00,000.00'],
      ['He said "hi"', '5'],
    ]);
    expect(csv).toContain('"Menon, Aarav"');
    expect(csv).toContain('"₹1,00,000.00"');
    expect(csv).toContain('"He said ""hi"""');
  });

  it('starts with a BOM so Excel reads UTF-8 correctly', () => {
    expect(toCsv([['a']]).charCodeAt(0)).toBe(0xfeff);
  });

  it('round-trips through the parser', () => {
    const rows = [
      ['organisation', 'contributor', 'notes'],
      ['Org A', 'Aarav "A" Menon', 'line one\nline two'],
    ];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });
});

describe('rowsToObjects', () => {
  it('ignores blank header columns', () => {
    const objects = rowsToObjects([
      ['organisation', '', 'name'],
      ['Org A', 'ignored', 'Aarav'],
    ]);
    expect(objects[0]).toEqual({ organisation: 'Org A', name: 'Aarav' });
  });

  it('maps headers case-insensitively and trims values', () => {
    const objects = rowsToObjects([
      ['Organisation', 'Name'],
      ['  Org A  ', '  Aarav  '],
    ]);
    expect(objects[0]).toEqual({ organisation: 'Org A', name: 'Aarav' });
  });

  it('returns nothing when there is no data row', () => {
    expect(rowsToObjects([['a']])).toEqual([]);
    expect(rowsToObjects([])).toEqual([]);
  });
});
