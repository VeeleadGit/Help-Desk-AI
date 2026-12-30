/** Words in the name of a category and the picture that fits. The first match counts. */
const PICTURES: readonly [RegExp, string][] = [
  [/print|scan|fax|copy/i, 'Print'], [/mail|calendar|outlook/i, 'Mail'], [/network|vpn|wi-?fi|internet/i, 'Globe'], [/account|access|password|sign|permission/i, 'Permissions'],
  [/meeting|room|video|conferenc/i, 'Video'], [/phone|mobile/i, 'Phone'], [/securit|virus/i, 'Shield'], [/software|app|licen/i, 'Installation'], [/hardware|laptop|device|computer/i, 'Laptop']
];
const KNOWN = ['Laptop', 'Installation', 'Permissions', 'Globe', 'Help', 'Print', 'Mail', 'Video', 'Phone', 'Shield', 'Repair', 'Document', 'Tag'];

/** The picture that was stored with a category, or one that fits its name. */
export function categoryIcon({ name, iconName }: { name: string; iconName?: string }): string {
  return iconName && KNOWN.indexOf(iconName) >= 0 ? iconName : PICTURES.find(([words]) => words.test(name))?.[1] ?? 'Help';
}
