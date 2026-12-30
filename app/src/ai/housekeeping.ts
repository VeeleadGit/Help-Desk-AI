import type { IDataContext } from '../data/contracts';
import type { IServices } from '../services/contracts';

const DAY_MS = 86400000;

/**
 * Empties stored question texts that are older than the setting allows. The backend cannot write to SharePoint, so the browser
 * of a supervisor does it, at most once a day for the whole site. The configuration keeps the time of the last run.
 */
export async function removeOldQuestions(services: IServices, data: Pick<IDataContext, 'aiConnection'>, now: Date): Promise<boolean> {
  if (services.users.getActiveRole() !== 'supervisor') {
    return false;
  }
  const [{ storeQuestions }, { lastRunAt }] = await Promise.all([
    services.configuration.get('aibot_settings'), services.configuration.get('ai_text_cleanup')
  ]);
  if (lastRunAt && now.getTime() - Date.parse(lastRunAt) < DAY_MS) {
    return false;
  }
  // A helpdesk that never stored a question needs no run. After switching storage off, the old texts still have to go.
  if (!storeQuestions && !lastRunAt && !(await data.aiConnection.read('connection'))) {
    return false;
  }
  await services.aiLog.cleanUp(now.toISOString());
  return true;
}
