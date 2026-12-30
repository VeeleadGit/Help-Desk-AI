import { Toggle } from '@fluentui/react';
import * as React from 'react';
import { DefaultButton, Section, Tile } from '../../components';
import { useServices } from '../../shell/context';
import type { INotificationRule, NotificationEvent } from '../../domain';
import { configurationStrings as strings, format, notificationStrings } from '../../loc';
import { isStaffEvent, type StaffEvent } from '../../rules';
import { LOOKS } from '../notifications/NotificationItems';
import type { ITabProps } from './ConfigurationScreen';
import styles from './Configuration.module.scss';
import { eventKey, OTHER_EVENTS, TICKET_EVENTS } from './model';
import { SettingsForm } from './SettingsForm';
import { TextDialog } from './TextDialog';
import { useSettingsForm } from './useSettingsForm';

export function eventText(event: NotificationEvent): string {
  return (notificationStrings as Record<string, string>)[`event${eventKey(event)}`] ?? event;
}
function audienceText(event: NotificationEvent): string {
  return (strings as Record<string, string>)[`audience_${eventKey(event)}`] ?? '';
}

/** Which event is told in the app, and with which text. */
export const NotificationsTab: React.FC<ITabProps> = ({ onSaved }) => {
  const [edited, setEdited] = React.useState<StaffEvent | undefined>();
  const form = useSettingsForm(['notification_rules'], { onSaved });
  const rules = form.values?.notification_rules.rules;
  const sendEmail = form.values?.notification_rules.sendEmail ?? true;
  const { notifications } = useServices();
  const [test, setTest] = React.useState<{ isBusy?: boolean; sentTo?: string; isFailed?: boolean }>({});
  const sendTest = (): void => {
    setTest({ isBusy: true });
    notifications.sendTestEmail().then(sentTo => setTest({ sentTo }), () => setTest({ isFailed: true }));
  };
  const changeRule = (event: NotificationEvent, change: Partial<INotificationRule>): void => {
    if (rules) {
      form.change('notification_rules', { sendEmail, rules: { ...rules, [event]: { ...rules[event], ...change } } });
    }
  };

  const table = (title: string, icon: string, events: readonly NotificationEvent[]): React.ReactNode => rules && (
    <Section icon={icon} title={title} subtitle={format(strings.eventsOn, events.filter(event => rules[event].active).length, events.length)}>
      <ul className={styles.events} aria-label={title}>
        {events.map(event => {
          const [picture, tone] = LOOKS[event] ?? ['Ringer', 'marker'];
          const { active, message } = rules[event];
          return (
            <li key={event} className={active ? undefined : styles.eventOff}>
              <Tile icon={picture} tone={tone} />
              <div><strong>{eventText(event)}</strong><span className={styles.subtle}>{audienceText(event)}</span></div>
              <div className={styles.eventText}>
                {isStaffEvent(event) ? (
                  <DefaultButton text={message.trim() ? strings.textOwn : strings.textStandard} disabled={!active}
                    ariaLabel={format(strings.textEdit, eventText(event))} onClick={() => setEdited(event)} />
                ) : <span className={styles.subtle}>{strings.textFixed}</span>}
              </div>
              <TableSwitch label={format(strings.switchActive, eventText(event))} checked={active} onChange={value => changeRule(event, { active: value })} />
            </li>
          );
        })}
      </ul>
    </Section>
  );

  return (
    <>
      <p className={styles.hint}>{strings.notificationsHint} {strings.alertsLimit}</p>
      <SettingsForm form={form}>
        {() => (
          <div className={styles.messages}>
            <div className={styles.mail}>
            <Section icon="Mail" tone="info" title={strings.emailTitle}>
              <Toggle label={strings.emailSend} checked={sendEmail} inlineLabel
                onChange={(_event, value) => rules && form.change('notification_rules', { rules, sendEmail: !!value })} />
              <p className={styles.hint}>{strings.emailHint}</p>
              {notifications.canSendEmail && <DefaultButton text={strings.emailTest} disabled={test.isBusy} onClick={sendTest} />}
              {test.sentTo && <p role="status" className={styles.hint}>{format(strings.emailSent, test.sentTo)}</p>}
              {test.isFailed && <p role="alert" className={styles.hint}>{strings.emailFailed}</p>}
            </Section>
            </div>
            <div>
              {table(strings.groupTickets, 'Ticket', TICKET_EVENTS)}
              {table(strings.groupOthers, 'Library', OTHER_EVENTS)}
            </div>
          </div>
        )}
      </SettingsForm>
      {edited && rules && (
        <TextDialog event={edited} title={format(strings.textTitle, eventText(edited))} message={rules[edited].message}
          onClose={() => setEdited(undefined)}
          onApply={message => {
            changeRule(edited, { message });
            setEdited(undefined);
          }} />
      )}
    </>
  );
};

/** A switch in a table cell: its name comes from row and column. */
const TableSwitch: React.FC<{ label: string; checked: boolean; onChange: (checked: boolean) => void }> = ({ label, checked, onChange }) => (
  <Toggle ariaLabel={label} checked={checked} onChange={(_event, value) => onChange(!!value)} styles={{ root: { marginBottom: 0 } }} />
);
