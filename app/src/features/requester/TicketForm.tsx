import { ProgressIndicator } from '@fluentui/react';
import * as React from 'react';
import { type AppError, type IFileUpload, type ITicket, TICKET_FILE_LIMITS, TITLE_MAX_LENGTH } from '../../domain';
import {
  AsyncView, categoryIcon, DefaultButton, describeError, FilePicker, FormButtons, InlineMessage, PrimaryButton,
  RichTextEditor, TextInput, TileInput, useAction, useAsync, useConfirm, useMessages
} from '../../components';
import { format, plural, requesterStrings } from '../../loc';
import { clearTicketDraft, onTicketDraftOffered, readTicketDraft, saveTicketDraft, takeOfferedFiles } from '../../services';
import { useServices } from '../../shell/context';
import { useUnsavedChanges } from '../../shell/router';
import styles from './Requester.module.scss';
import {
  EMPTY_FORM, fromDraft, guessCategory, isBlank, type ITicketForm, type ITicketFormOptions, subCategoriesOf, type TicketFormErrors, toNewTicket, validate
} from './ticketFormModel';

export interface ITicketFormProps {
  /** The ticket exists and all files are stored, or the user goes on without them. */
  onCreated: (ticket: ITicket) => void;
  /** The subject while it is typed, for articles that may help. */
  onSubject?: (subject: string) => void;
}

/** The form for a new ticket. The text survives errors, a reload and the way to the sign-in page. */
export const TicketForm: React.FC<ITicketFormProps> = props => {
  const { configuration } = useServices();
  const options = useAsync(async (): Promise<ITicketFormOptions> => {
    const [categories, subCategories] = await Promise.all([configuration.listCategories(), configuration.listSubCategories()]);
    return { categories, subCategories };
  }, [configuration]);
  return <AsyncView state={options}>{data => <Form {...props} options={data} />}</AsyncView>;
};

interface IFormProps extends ITicketFormProps {
  options: ITicketFormOptions;
}

const Form: React.FC<IFormProps> = ({ onCreated, onSubject, options }) => {
  const services = useServices();
  const confirm = useConfirm();
  const messages = useMessages();
  const { isBusy, run } = useAction();
  const [form, setForm] = React.useState<ITicketForm>(() => fromDraft(readTicketDraft(), options));
  const [isRestored, setIsRestored] = React.useState(() => form.origin === 'user' && !isBlank(form));
  const [files, setFiles] = React.useState<IFileUpload[]>(takeOfferedFiles);
  const [errors, setErrors] = React.useState<TicketFormErrors>({});
  const [failure, setFailure] = React.useState<AppError | undefined>();
  const [incomplete, setIncomplete] = React.useState<{ ticket: ITicket; files: IFileUpload[] } | undefined>();
  const element = React.useRef<HTMLFormElement>(null);
  // The ticket exists and the page is about to change: a late second click must not create it again.
  const isCreated = React.useRef(false);
  const latest = React.useRef(form);
  latest.current = form;

  React.useEffect(() => onSubject?.(form.title), [form.title, onSubject]);
  // Requesters get a category from their subject, until they choose one.
  const isChosen = React.useRef(!!form.categoryId);
  const [isGuessed, setIsGuessed] = React.useState(false);

  const isDirty = !incomplete && (!isBlank(form) || files.length > 0);
  useUnsavedChanges(isDirty);

  const change = (next: Partial<ITicketForm>): void => {
    const changed = { ...latest.current, ...next };
    latest.current = changed;
    setForm(changed);
    setErrors(current => {
      const rest = { ...current };
      (Object.keys(next) as (keyof TicketFormErrors)[]).forEach(key => delete rest[key]);
      return rest;
    });
    store(changed);
  };

  const changeTitle = (title: string): void => {
    const guess = isChosen.current ? undefined : guessCategory(title, options);
    setIsGuessed(!isChosen.current && !!guess);
    change({ title, ...(isChosen.current ? {} : { categoryId: guess?.categoryId, subCategoryId: guess?.subCategoryId }) });
  };
  const chooseCategory = (next: Pick<ITicketForm, 'categoryId' | 'subCategoryId'>): void => {
    isChosen.current = true;
    setIsGuessed(false);
    change(next);
  };

  // The assistant can offer another text while this form is open. Offering has already replaced the stored draft.
  React.useEffect(() => onTicketDraftOffered(() => {
    const mine = latest.current;
    const next = fromDraft(readTicketDraft(), options);
    const offered = takeOfferedFiles();
    const useNext = (): void => {
      setForm(next);
      setFiles(current => [...current.filter(file => !offered.some(item => item.fileName === file.fileName)), ...offered].slice(0, TICKET_FILE_LIMITS.maxFiles));
      setErrors({});
      setIsRestored(false);
    };
    if (isBlank(mine)) {
      useNext();
    } else if (next.title !== mine.title || next.descriptionHtml !== mine.descriptionHtml) {
      confirm({
        title: requesterStrings.replaceTitle, text: requesterStrings.replaceText, confirmText: requesterStrings.replaceYes, cancelText: requesterStrings.replaceNo
      }).then(isAccepted => (isAccepted ? useNext() : store(latest.current))).catch(() => undefined);
    }
  }), [options, confirm]);

  // After a refused attempt the focus goes to the first field that needs attention.
  const [refused, setRefused] = React.useState(0);
  React.useEffect(() => {
    if (refused > 0) {
      element.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"] input')?.focus();
    }
  }, [refused]);

  const send = (): void => {
    if (isCreated.current) {
      return;
    }
    const found = validate(form, options);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setRefused(count => count + 1);
      return;
    }
    setFailure(undefined);
    run(() => services.tickets.create(toNewTicket(form, files)), {
      onError: error => {
        setFailure(error);
        return true;
      },
      onSuccess: ({ ticket, failedFiles }) => {
        isCreated.current = true;
        clearTicketDraft();
        services.reports.refresh();
        if (failedFiles.length > 0) {
          setIncomplete({ ticket, files: files.filter(file => failedFiles.indexOf(file.fileName) >= 0) });
        } else {
          messages.show({ kind: 'success', text: format(requesterStrings.created, ticket.number) });
          onCreated(ticket);
        }
      }
    }).catch(() => undefined);
  };

  const clear = async (): Promise<void> => {
    if (await confirm({ title: requesterStrings.clearTitle, text: requesterStrings.clearText, confirmText: requesterStrings.clearForm, isDanger: true })) {
      clearTicketDraft();
      setForm(EMPTY_FORM);
      setFiles([]);
      setErrors({});
      setFailure(undefined);
      setIsRestored(false);
    }
  };

  if (incomplete) {
    return <MissingFiles {...incomplete} onDone={() => onCreated(incomplete.ticket)} />;
  }

  const subCategories = subCategoriesOf(form, options);
  const problems = Object.keys(errors).length;
  const failureText = failure && describeError(failure);
  const categoryFields = (
    <>
      {options.categories.length === 0 && <InlineMessage kind="info">{requesterStrings.noCategories}</InlineMessage>}
      {options.categories.length > 0 && (
        <TileInput label={requesterStrings.fieldCategory} isRequired error={errors.categoryId} disabled={isBusy}
          value={form.categoryId} options={options.categories.map(category => ({ key: category.id, text: category.name, icon: categoryIcon(category) }))}
          hint={isGuessed ? requesterStrings.categoryGuessed : undefined}
          onChange={categoryId => categoryId !== form.categoryId && chooseCategory({ categoryId, subCategoryId: undefined })} />
      )}
      {subCategories.length > 0 && (
        <TileInput key={form.categoryId} label={requesterStrings.fieldSubCategory} isRequired error={errors.subCategoryId} disabled={isBusy}
          value={form.subCategoryId} options={subCategories.map(({ id, name }) => ({ key: id, text: name }))}
          onChange={subCategoryId => chooseCategory({ categoryId: form.categoryId, subCategoryId })} />
      )}
    </>
  );

  return (
    <form ref={element} className={styles.form} noValidate onSubmit={event => {
      event.preventDefault();
      send();
    }}>
      {form.origin === 'assistant' && <InlineMessage kind="info">{requesterStrings.fromAssistant}</InlineMessage>}
      {isRestored && <InlineMessage kind="info" onDismiss={() => setIsRestored(false)}>{requesterStrings.restored}</InlineMessage>}
      <TextInput label={requesterStrings.fieldTitle} isRequired hint={requesterStrings.fieldTitleHint} error={errors.title} maxLength={TITLE_MAX_LENGTH}
        value={form.title} disabled={isBusy} onChange={changeTitle} />
      {categoryFields}
      <RichTextEditor label={requesterStrings.fieldDescription} isRequired hint={requesterStrings.fieldDescriptionHint} error={errors.descriptionHtml}
        minHeight={160} value={form.descriptionHtml} disabled={isBusy} onChange={descriptionHtml => change({ descriptionHtml })} />
      <FilePicker label={requesterStrings.fieldFiles} files={files} onChange={setFiles} disabled={isBusy} isArea />
      {problems > 0 && <InlineMessage kind="error">{plural(problems, requesterStrings.errorCountOne, requesterStrings.errorCount)}</InlineMessage>}
      {failureText && <InlineMessage kind="error">{requesterStrings.sendFailed} {failureText.text} {failureText.details}</InlineMessage>}
      {isBusy && <ProgressIndicator label={requesterStrings.sending} />}
      <FormButtons>
        <PrimaryButton type="submit" text={requesterStrings.send} disabled={isBusy} />
        <DefaultButton text={requesterStrings.clearForm} disabled={isBusy || !isDirty} onClick={clear} />
      </FormButtons>
    </form>
  );
};

function store(form: ITicketForm): void {
  if (isBlank(form)) {
    clearTicketDraft();
  } else {
    saveTicketDraft(form);
  }
}

/** The ticket exists, but some files do not. Trying again adds files only and never creates a second ticket. */
const MissingFiles: React.FC<{ ticket: ITicket; files: IFileUpload[]; onDone: () => void }> = ({ ticket, files, onDone }) => {
  const { tickets } = useServices();
  const { isBusy, run } = useAction();
  const [missing, setMissing] = React.useState(files);
  const retry = (): Promise<unknown> => run(() => tickets.addFiles(ticket.id, missing), {
    success: ({ failedFiles }) => (failedFiles.length === 0 ? format(requesterStrings.filesDone, ticket.number) : undefined),
    onSuccess: ({ failedFiles }) => (failedFiles.length === 0 ? onDone() : setMissing(missing.filter(file => failedFiles.indexOf(file.fileName) >= 0)))
  });
  return (
    <div className={styles.form}>
      <InlineMessage kind="warning">
        <strong>{format(requesterStrings.filesFailedTitle, ticket.number)}</strong>
        <p>{format(requesterStrings.filesFailedText, missing.map(file => file.fileName).join(', '))}</p>
      </InlineMessage>
      <FormButtons>
        <PrimaryButton text={requesterStrings.filesRetry} disabled={isBusy} onClick={retry} />
        <DefaultButton text={format(requesterStrings.openTicket, ticket.number)} disabled={isBusy} onClick={onDone} />
      </FormButtons>
    </div>
  );
};
