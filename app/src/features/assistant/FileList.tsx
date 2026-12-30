import { Icon } from '@fluentui/react';
import * as React from 'react';
import type { IAssistantFile } from '../../ai/attachments';
import { assistantStrings as strings, format } from '../../loc';
import styles from './Assistant.module.scss';

/** Pictures as small previews, other files with their name. With `onRemove` in the question box, without it in the conversation. */
export const FileList: React.FC<{ files: IAssistantFile[]; onRemove?: (file: IAssistantFile) => void }> = ({ files, onRemove }) => (
  <ul className={styles.files} aria-label={strings.attached}>
    {files.map(file => (
      <li key={file.id} className={styles.file}>
        {file.previewUrl ? <img src={file.previewUrl} alt="" /> : <Icon iconName="Document" aria-hidden="true" />}
        <span title={file.name}>{file.name}</span>
        {onRemove && (
          <button type="button" aria-label={format(strings.removeFile, file.name)} title={format(strings.removeFile, file.name)} onClick={() => onRemove(file)}>
            <Icon iconName="Cancel" aria-hidden="true" />
          </button>
        )}
      </li>
    ))}
  </ul>
);
