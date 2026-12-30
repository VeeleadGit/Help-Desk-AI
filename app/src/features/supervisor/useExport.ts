import { downloadText, formatNumber, useAction, useMessages } from '../../components';
import { format, supervisorStrings as text } from '../../loc';
import type { IReport } from '../../services/contracts';

/** Set by the services for every report and export. */
const LIMIT = 20000;

/** Builds a CSV file and saves it. Tells the user when the file could not hold everything. */
export function useExport(): { isBusy: boolean; run: (fileName: string, build: () => Promise<Pick<IReport<string>, 'data' | 'isComplete'>>) => void } {
  const { isBusy, run } = useAction();
  const messages = useMessages();
  return {
    isBusy,
    run: (fileName, build) => {
      run(async () => {
        const { data, isComplete } = await build();
        downloadText(fileName, data);
        messages.show(isComplete ? { kind: 'success', text: text.exportDone } : { kind: 'warning', text: format(text.exportIncomplete, formatNumber(LIMIT)) });
      }).catch(() => undefined);
    }
  };
}
