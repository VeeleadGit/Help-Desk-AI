import * as React from 'react';
import type { IAiOverview } from '../../ai/admin/AiAdminService';
import { resourceGroupUrl } from '../../ai/admin/release';
import { DefaultButton, InlineMessage, Section, useConfirm } from '../../components';
import { aiAdminStrings as strings, format } from '../../loc';
import { useAi } from '../../shell/context';
import styles from './AiAdmin.module.scss';
import { ExternalLink, useAiAction } from './parts';

export interface IDisconnected {
  isBackendOff: boolean;
  text: string;
  costText: string;
}

export const DisconnectSection: React.FC<{ overview: IAiOverview; onDone: (result: IDisconnected) => void }> = ({ overview, onDone }) => {
  const { admin } = useAi();
  const confirm = useConfirm();
  const { run, isBusy, message } = useAiAction();
  const { info, place } = overview;
  // A row that somebody changed may hold anything. Its values are shown as text, but never used in a link.
  const code = info.connection?.code;
  const isTrusted = info.status !== 'invalid';
  const costText = code ? format(strings.disconnectCost, String(code.resourceGroup), String(code.subscriptionId)) : '';
  const disconnect = async (): Promise<void> => {
    const isSure = await confirm({
      title: strings.disconnectDialogTitle, confirmText: strings.disconnectButton, isDanger: true,
      text: <><p>{strings.disconnectDialogText}</p><InlineMessage kind="warning">{costText}</InlineMessage></>
    });
    if (isSure) {
      await run(claims => admin.disconnect({ claims }), {
        onSuccess: ({ isBackendOff }) => onDone({
          isBackendOff, costText, text: isBackendOff ? strings.disconnectDone : format(strings.disconnectNotReached, String(code?.endpoint ?? ''))
        })
      });
    }
  };
  return (
    <Section icon="Warning" tone="danger" title={strings.disconnectTitle}>
      <p>{strings.disconnectText}</p>
      {message}
      <div className={styles.buttons}><DefaultButton className={styles.danger} text={strings.disconnectButton} disabled={isBusy} onClick={disconnect} /></div>
      {code && isTrusted && (
        <details>
          <summary>{strings.removeTitle}</summary>
          <p>{strings.removeText}</p>
          <p><ExternalLink href={resourceGroupUrl(place.tenantId, code.subscriptionId, code.resourceGroup)}>{strings.openResourceGroup}</ExternalLink></p>
          <p>{strings.removeReinstall}</p>
        </details>
      )}
    </Section>
  );
};
