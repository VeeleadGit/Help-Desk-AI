/** Text that a spreadsheet would run as a formula gets an apostrophe in front. */
function cell(value: string | number | undefined): string {
  const text = value === undefined ? '' : String(value);
  const safe = typeof value !== 'number' && /^[\s]*[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** CSV text with a byte order mark, so that Excel reads accented letters correctly. */
export function toCsv(headers: string[], rows: (string | number | undefined)[][]): string {
  return `\ufeff${[headers as (string | number | undefined)[]].concat(rows)
    .map(row => row.map(cell).join(','))
    .join('\r\n')}\r\n`;
}
