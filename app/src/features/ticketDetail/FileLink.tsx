import { Icon } from '@fluentui/react';
import * as React from 'react';
import type { IAttachment } from '../../domain';
import { sharedStrings } from '../../loc';
import styles from './TicketDetail.module.scss';

/** Link to a file in SharePoint, in a new tab. */
export const FileLink: React.FC<{ file: IAttachment }> = ({ file }) => (
  <a href={file.url} target="_blank" rel="noopener noreferrer" data-interception="off" className={styles.fileLink}>
    <Icon iconName="Attach" aria-hidden /> {file.fileName}
    <span className={styles.visuallyHidden}> {sharedStrings.opensInNewTab}</span>
  </a>
);
