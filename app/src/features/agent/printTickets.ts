/**
 * Prints a table through the browser, which also offers "Save as PDF". The page of the host stays untouched: the table
 * is built in a hidden frame, and every value is written as text, never as HTML.
 */
export function buildPrintPage(target: Document, title: string, subtitle: string, headers: readonly string[], rows: readonly (readonly string[])[]): void {
  target.title = title;
  const style = target.createElement('style');
  style.textContent = '@page{size:landscape;margin:12mm}body{font:10pt "Segoe UI",sans-serif;color:#000}h1{font-size:14pt;margin:0}'
    + 'table{width:100%;border-collapse:collapse;margin-top:8pt}thead{display:table-header-group}tr{break-inside:avoid}'
    + 'th,td{border:1px solid #888;padding:3pt 5pt;text-align:left;vertical-align:top;overflow-wrap:anywhere}';
  target.head.appendChild(style);
  const add = (parent: HTMLElement, tag: string, text?: string): HTMLElement => {
    const element = target.createElement(tag);
    if (text !== undefined) {
      element.textContent = text;
    }
    return parent.appendChild(element);
  };
  add(target.body, 'h1', title);
  add(target.body, 'p', subtitle);
  const table = add(target.body, 'table');
  const head = add(add(table, 'thead'), 'tr');
  headers.forEach(header => add(head, 'th', header));
  const body = add(table, 'tbody');
  rows.forEach(row => {
    const line = add(body, 'tr');
    row.forEach(value => add(line, 'td', value));
  });
}

/** `host` is an empty element of the web part: the frame must not be added to a part of the page that belongs to SharePoint. */
export function printTable(host: HTMLElement, title: string, subtitle: string, headers: readonly string[], rows: readonly (readonly string[])[]): boolean {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
  // A frame that is left over, because the browser did not report the end of printing.
  host.replaceChildren(frame);
  const view = frame.contentWindow;
  if (!view || !frame.contentDocument) {
    frame.remove();
    return false;
  }
  buildPrintPage(frame.contentDocument, title, subtitle, headers, rows);
  view.addEventListener('afterprint', () => setTimeout(() => frame.remove(), 0));
  view.focus();
  view.print();
  return true;
}
