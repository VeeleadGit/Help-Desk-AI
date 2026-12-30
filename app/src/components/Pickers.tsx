import { ActionButton, type IPersonaProps, NormalPeoplePicker, ValidationState } from '@fluentui/react';
import * as React from 'react';
import { IconButton } from './Buttons';
import { type IFileUpload, type IPerson, TICKET_FILE_LIMITS } from '../domain';
import { format, plural, sharedStrings } from '../loc';
import styles from './components.module.scss';
import { FormField, type IFieldProps } from './Forms';

type PersonaWithPerson = IPersonaProps & { person: IPerson };
const toPersona = (person: IPerson): PersonaWithPerson => ({ key: person.email || String(person.id), text: person.name, secondaryText: person.email, person });

export interface IPeoplePickerProps extends IFieldProps {
  value: IPerson[];
  onChange: (people: IPerson[]) => void;
  /** Usually `services.users.searchPeople`. */
  onSearch: (text: string) => Promise<IPerson[]>;
  /** 1 by default. */
  maxPeople?: number;
  /** Offered before the user types, for example all agents. */
  suggestions?: IPerson[];
}

/**
 * The list of suggestions opens with a click, the arrow key or typed text. It does not open with the focus alone: a dialog that
 * puts the focus here would start with a list over its other fields.
 */
/** The same frame as the other fields. */
const pickerStyles = {
  root: { background: 'var(--hd-bg)', borderRadius: 8 },
  text: { minHeight: 36, borderRadius: 8, selectors: { ':after': { borderRadius: 8 } } },
  input: { height: 34, borderRadius: 8 }
};

export const PeoplePicker: React.FC<IPeoplePickerProps> = ({ value, onChange, onSearch, maxPeople = 1, suggestions, ...field }) => {
  const [offersList, setOffersList] = React.useState(false);
  const wanted = React.useRef<HTMLInputElement>();
  React.useEffect(() => {
    if (offersList && wanted.current) {
      // Fluent UI opens the list at a click.
      const input = wanted.current;
      wanted.current = undefined;
      input.click();
    }
  }, [offersList]);
  return (
    <FormField {...field}>
      {({ id, labelId, describedBy }) => (
        <div onPointerDownCapture={() => setOffersList(true)} onKeyDownCapture={event => {
          if (event.key === 'ArrowDown' && !offersList && suggestions) {
            wanted.current = event.target as HTMLInputElement;
            setOffersList(true);
          }
        }}>
          <NormalPeoplePicker
            styles={pickerStyles}
            selectedItems={value.map(toPersona)}
            itemLimit={maxPeople}
            disabled={field.disabled}
            resolveDelay={300}
            onResolveSuggestions={async (text, selected) => {
              if (text.trim().length < 2) {
                return [];
              }
              const chosen = (selected ?? []).map(item => item.secondaryText);
              const found = await onSearch(text.trim());
              return found.filter(person => chosen.indexOf(person.email) < 0).map(toPersona);
            }}
            onEmptyResolveSuggestions={offersList && suggestions ? (selected => {
              const chosen = (selected ?? []).map(item => item.secondaryText);
              return suggestions.filter(person => chosen.indexOf(person.email) < 0).map(toPersona);
            }) : undefined}
            onValidateInput={() => ValidationState.invalid}
            onChange={items => onChange((items ?? []).map(item => (item as PersonaWithPerson).person))}
            pickerSuggestionsProps={{ noResultsFoundText: sharedStrings.peopleNoResults, loadingText: sharedStrings.peopleSearching, suggestionsHeaderText: field.label }}
            inputProps={{ id, 'aria-labelledby': labelId, 'aria-describedby': describedBy, placeholder: value.length ? '' : sharedStrings.peoplePlaceholder }}
            selectionAriaLabel={format(sharedStrings.peopleSelected, value.length)}
            removeButtonAriaLabel={format(sharedStrings.removePerson, '')}
          />
        </div>
      )}
    </FormField>
  );
};

export interface IFileLimits {
  maxFiles: number;
  maxSizeMb: number;
  extensions: readonly string[];
}

/** Reasons why files are refused, as sentences. Services check the same limits again. */
export function checkFiles(files: readonly IFileUpload[], limits: IFileLimits = TICKET_FILE_LIMITS): string[] {
  const problems: string[] = [];
  if (files.length > limits.maxFiles) {
    problems.push(tooManyFiles(limits.maxFiles));
  }
  for (const file of files) {
    const extension = file.fileName.split('.').pop()?.toLowerCase() ?? '';
    if (limits.extensions.indexOf(extension) < 0) {
      problems.push(format(sharedStrings.filesType, file.fileName));
    } else if (file.content.size > limits.maxSizeMb * 1024 * 1024) {
      problems.push(format(sharedStrings.filesTooLarge, file.fileName, limits.maxSizeMb));
    } else if (file.content.size === 0) {
      problems.push(format(sharedStrings.filesEmpty, file.fileName));
    }
  }
  return problems;
}

/** The same file chosen twice by mistake. */
function isSameFile(chosen: Blob, file: File): boolean {
  return chosen === file || (chosen instanceof File && chosen.size === file.size && chosen.lastModified === file.lastModified);
}

function freeName(fileName: string, taken: string[]): string {
  const used = taken.map(name => name.toLowerCase());
  const dot = fileName.lastIndexOf('.');
  let name = fileName;
  for (let number = 2; used.indexOf(name.toLowerCase()) >= 0; number++) {
    name = `${fileName.slice(0, dot)} (${number})${fileName.slice(dot)}`;
  }
  return name;
}

/** "You can add up to 5 files." */
export function tooManyFiles(maxFiles: number): string {
  return plural(maxFiles, sharedStrings.filesTooManyOne, sharedStrings.filesTooMany);
}

/** Chooses files; refused files are named and not added. */
export const FilePicker: React.FC<{
  label: string;
  files: IFileUpload[];
  onChange: (files: IFileUpload[]) => void;
  limits?: IFileLimits;
  disabled?: boolean;
  /** For articles: a new edition replaces the file with the same name. Otherwise both are kept, the second as "name (2)". */
  replacesSameName?: boolean;
  isBare?: boolean;
  /** A large area that also takes files dropped on it. */
  isArea?: boolean;
}> = ({ label, files, onChange, limits = TICKET_FILE_LIMITS, disabled, replacesSameName, isBare, isArea }) => {
  const [isOver, setIsOver] = React.useState(false);
  const input = React.useRef<HTMLInputElement>(null);
  const [problems, setProblems] = React.useState<string[]>([]);

  const add = (list: FileList | null): void => {
    const accepted = [...files];
    const refused: string[] = [];
    Array.from(list ?? []).forEach(file => {
      const upload: IFileUpload = { fileName: file.name, content: file };
      const issues = checkFiles([upload], limits);
      if (issues.length > 0) {
        refused.push(...issues);
      } else if (accepted.length >= limits.maxFiles) {
        refused.push(tooManyFiles(limits.maxFiles));
      } else {
        const sameName = accepted.findIndex(item => item.fileName.toLowerCase() === file.name.toLowerCase());
        if (sameName >= 0 && (replacesSameName || isSameFile(accepted[sameName].content, file))) {
          accepted[sameName] = upload;
        } else {
          accepted.push({ ...upload, fileName: freeName(file.name, accepted.map(item => item.fileName)) });
        }
      }
    });
    setProblems(refused.filter((text, index) => refused.indexOf(text) === index));
    onChange(accepted);
    if (input.current) {
      input.current.value = '';
    }
  };

  return (
    <FormField label={label} isBare={isBare} error={problems.join(' ') || undefined}
      hint={limits.maxFiles === 1
        ? format(sharedStrings.fileHint, limits.maxSizeMb, limits.extensions.join(', '))
        : format(sharedStrings.filesHint, limits.maxFiles, limits.maxSizeMb, limits.extensions.join(', '))}>
      {({ id, describedBy }) => (
        <div className={isArea ? `${styles.dropArea} ${isOver ? styles.dropAreaOver : ''}` : undefined} {...(isArea && !disabled ? {
          onDragOver: (event: React.DragEvent) => {
            event.preventDefault();
            setIsOver(true);
          },
          onDragLeave: () => setIsOver(false),
          onDrop: (event: React.DragEvent) => {
            event.preventDefault();
            setIsOver(false);
            add(event.dataTransfer.files);
          }
        } : {})}>
          <input ref={input} id={id} type="file" multiple className={styles.visuallyHidden} tabIndex={-1} aria-describedby={describedBy}
            accept={limits.extensions.map(extension => `.${extension}`).join(',')} onChange={event => add(event.target.files)} />
          <ActionButton iconProps={{ iconName: 'Attach' }} text={isArea ? sharedStrings.filesDrop : sharedStrings.filesAdd} disabled={disabled || files.length >= limits.maxFiles}
            onClick={() => input.current?.click()} aria-describedby={describedBy}
            title={isBare ? format(sharedStrings.filesHint, limits.maxFiles, limits.maxSizeMb, limits.extensions.join(', ')) : undefined} />
          {files.length > 0 && (
            <ul className={styles.fileList}>
              {files.map(file => (
                <li key={file.fileName}>
                  <span>{file.fileName}</span>
                  <IconButton iconProps={{ iconName: 'Cancel' }} ariaLabel={format(sharedStrings.filesRemove, file.fileName)} disabled={disabled}
                    onClick={() => onChange(files.filter(item => item !== file))} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </FormField>
  );
};
