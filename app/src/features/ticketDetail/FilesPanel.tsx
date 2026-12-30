import * as React from 'react';
import {
  DataTable, EmptyState, FilePicker, formatDateTime, FormButtons, type IColumn, PrimaryButton, useAction, useMessages
} from '../../components';
import type { IFileUpload } from '../../domain';
import { format, sharedStrings, ticketDetailStrings as strings } from '../../loc';
import { useServices } from '../../shell/context';
import { useUnsavedChanges } from '../../shell/router';
import { fileSizeText, type IListedFile } from './entries';
import { FileLink } from './FileLink';
import styles from './TicketDetail.module.scss';

/** All files of the ticket, its notes and replies, and the upload of further ones. */
export const FilesPanel: React.FC<{
  ticketId: number;
  files: readonly IListedFile[];
  canAdd: boolean;
  isStaff: boolean;
  onSaved: () => void;
}> = ({ ticketId, files, canAdd, isStaff, onSaved }) => {
  const services = useServices();
  const messages = useMessages();
  const { isBusy, run } = useAction();
  const [chosen, setChosen] = React.useState<IFileUpload[]>([]);
  useUnsavedChanges(chosen.length > 0);

  const columns: IColumn<IListedFile>[] = [
    { key: 'name', header: strings.fileName, render: item => <FileLink file={item.file} /> },
    {
      key: 'source', header: strings.fileSource,
      render: ({ entry }) => (entry
        ? format(entry.visibility === 'internal' ? strings.fileOnNote : strings.fileOnReply, entry.by.name, formatDateTime(entry.at))
        : strings.fileOnTicket)
    },
    // SharePoint does not tell the size of files that are attached to a list item.
    ...(files.some(item => item.file.sizeInBytes !== undefined)
      ? [{ key: 'size', header: strings.fileSize, isNumber: true, isShort: true, isOptional: true, render: (item: IListedFile) => fileSizeText(item.file.sizeInBytes) }] : [])
  ];
  return (
    <div>
      <DataTable label={strings.tabFiles} items={files} columns={columns} getKey={item => item.key}
        empty={<EmptyState icon="Attach" title={strings.filesEmpty} text={isStaff ? strings.filesEmptyHint : undefined} />} />
      {canAdd && (
        <div className={styles.upload}>
          <FilePicker label={strings.filesAdd} files={chosen} onChange={setChosen} disabled={isBusy} />
          {isStaff && <p className={styles.meta}>{strings.filesAddHintStaff}</p>}
          {chosen.length > 0 && (
            <FormButtons>
              <PrimaryButton text={strings.filesUpload} disabled={isBusy} onClick={() => run(
                () => services.tickets.addFiles(ticketId, chosen), {
                  success: result => (result.failedFiles.length === 0 ? strings.filesUploaded : undefined),
                  onSuccess: result => {
                    if (result.failedFiles.length > 0) {
                      messages.show({ kind: 'error', text: format(sharedStrings.filesFailed, result.failedFiles.join(', ')) });
                    }
                    // Files that failed stay in the form for another try.
                    setChosen(chosen.filter(file => result.failedFiles.indexOf(file.fileName) >= 0));
                    onSaved();
                  }
                }
              )} />
            </FormButtons>
          )}
        </div>
      )}
    </div>
  );
};
