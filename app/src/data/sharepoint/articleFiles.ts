/** How articles look as files, and the text of a search request. No SharePoint here. */

/** A complete page, so that the file also opens on its own. */
export function articleToFile(title: string, html: string): Blob {
  const safeTitle = title.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return new Blob([
    `<!DOCTYPE html>\n<html>\n<head>\n<meta charset="utf-8">\n<title>${safeTitle}</title>\n</head>\n<body>\n${html}\n</body>\n</html>\n`
  ], { type: 'text/html' });
}

/** The part between the body tags; a file without them is taken as it is. The service cleans the result. */
export function articleFromFile(text: string): string {
  const start = /<body[^>]*>/i.exec(text);
  const from = start ? start.index + start[0].length : 0;
  const end = text.toLowerCase().lastIndexOf('</body>');
  return text.slice(from, end > from ? end : undefined).trim();
}

/** Word document to HTML. The converter is large, so it is loaded with the first document. */
export async function toHtml(arrayBuffer: ArrayBuffer): Promise<string> {
  const mammoth = await import(/* webpackChunkName: 'hd-word' */ 'mammoth');
  return (await mammoth.convertToHtml({ arrayBuffer })).value;
}

/** "How do I reset my VPN?" as a file name: `how-do-i-reset-my-vpn`. */
export function slug(title: string): string {
  const name = title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
  return name || 'article';
}

const MAX_WORDS = 12;

/** Words that stand in nearly every question and in nearly every article: with them, any article would be a hit. */
const FILLER = new Set(('about after again all also and any are because been before but can cannot could did does doing don for from get gets got had has have her him his how '
  + 'into its just may more much need not now off only our out please she should some than thanks that the their them then there these they this those too very want was were what when '
  + 'where which while who why will with would you your').split(' '));

/**
 * Words of a question for SharePoint Search. Only letters and digits remain, so nothing the user types can act as an
 * operator or leave the knowledge library.
 */
export function searchWords(text: string): string[] {
  const words = text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(word => word.length > 1);
  // Short words say little; they count only when nothing else is left.
  const long = words.filter(word => word.length > 2);
  const telling = long.filter(word => !FILLER.has(word));
  const chosen = [telling, long, words].find(list => list.length > 0) ?? [];
  return chosen.filter((word, index) => chosen.indexOf(word) === index).slice(0, MAX_WORDS);
}
