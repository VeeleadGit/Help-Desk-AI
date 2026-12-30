import type { ColumnType, IColumn } from './schema';

/** `TypeAsString` of a column, to recognise one that has another type than the schema says. */
export const SHAREPOINT_TYPE: Record<ColumnType, string> = {
  text: 'Text', note: 'Note', richNote: 'Note', number: 'Number', date: 'DateTime', yesNo: 'Boolean', person: 'User', choice: 'Choice',
  lookup: 'Lookup', lookups: 'LookupMulti'
};

export interface IFieldXmlOptions {
  label: string;
  /** GUID of the list that a lookup column points to. */
  targetListId?: string;
  /** For site columns. */
  group?: string;
  webId?: string;
}

/** Definition of a column in SharePoint's own format. */
export function toFieldXml(column: IColumn, { label, targetListId, group, webId }: IFieldXmlOptions): string {
  const attributes: Record<string, string | undefined> = {
    Type: SHAREPOINT_TYPE[column.type],
    Name: column.name,
    StaticName: column.name,
    DisplayName: label,
    Indexed: column.isIndexed ? 'TRUE' : undefined,
    ID: column.siteColumnId && `{${column.siteColumnId}}`,
    SourceID: column.siteColumnId && webId && `{${webId}}`,
    Group: group
  };
  switch (column.type) {
    case 'text': Object.assign(attributes, { MaxLength: '255' }); break;
    case 'note': Object.assign(attributes, { NumLines: '6', RichText: 'FALSE', AppendOnly: 'FALSE', UnlimitedLengthInDocumentLibrary: 'TRUE' }); break;
    case 'richNote': Object.assign(attributes, { NumLines: '6', RichText: 'TRUE', RichTextMode: 'FullHtml', IsolateStyles: 'TRUE', AppendOnly: 'FALSE' }); break;
    case 'date': Object.assign(attributes, { Format: 'DateTime', FriendlyDisplayFormat: 'Disabled' }); break;
    case 'person': Object.assign(attributes, { List: 'UserInfo', ShowField: 'ImnName', UserSelectionMode: 'PeopleOnly', UserSelectionScope: '0' }); break;
    case 'choice': Object.assign(attributes, { Format: 'Dropdown', FillInChoice: 'FALSE' }); break;
    case 'lookup': case 'lookups':
      Object.assign(attributes, {
        List: `{${targetListId ?? ''}}`, ShowField: column.target?.column, Mult: column.type === 'lookups' ? 'TRUE' : undefined
      });
      break;
    default:
  }
  const text = Object.keys(attributes).filter(name => attributes[name] !== undefined).map(name => ` ${name}="${escapeXml(attributes[name] ?? '')}"`).join('');
  const choices = column.choices ? `<CHOICES>${column.choices.map(value => `<CHOICE>${escapeXml(value)}</CHOICE>`).join('')}</CHOICES>` : '';
  const initial = column.defaultValue === undefined ? '' : `<Default>${escapeXml(column.defaultValue)}</Default>`;
  return `<Field${text}>${initial}${choices}</Field>`;
}

/** Choices of an existing column that the schema needs and the column does not have. */
export function missingChoices(column: IColumn, schemaXml: string): string[] {
  const existing = (schemaXml.match(/<CHOICE>[^<]*<\/CHOICE>/g) ?? []).map(item => unescapeXml(item.slice(8, -9)));
  return (column.choices ?? []).filter(value => existing.indexOf(value) < 0);
}

export function addChoices(schemaXml: string, choices: string[]): string {
  const xml = choices.map(value => `<CHOICE>${escapeXml(value)}</CHOICE>`).join('');
  return schemaXml.indexOf('</CHOICES>') >= 0
    ? schemaXml.replace('</CHOICES>', () => `${xml}</CHOICES>`)
    : schemaXml.replace('</Field>', () => `<CHOICES>${xml}</CHOICES></Field>`);
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function unescapeXml(value: string): string {
  return value.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
}
