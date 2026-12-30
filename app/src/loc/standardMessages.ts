import { type NotificationTexts, STANDARD_TEXTS } from '../rules/notificationTexts';
import { defineStrings } from './define';

/** Standard texts of notifications, for translation. The English source stands in `src/rules/notificationTexts.ts`. Keys: the event. Owner: spfx. */
export const standardMessageStrings = defineStrings('standardMessages', { ...STANDARD_TEXTS });

/** The texts in the active language, in the form that `planNotifications` expects. */
export function standardMessages(): NotificationTexts {
  return standardMessageStrings;
}
