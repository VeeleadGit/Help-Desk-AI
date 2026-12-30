import { errorText, type IMessage } from '../../components';
import { AppError, type IBulkResult, type ITicket } from '../../domain';
import { format, ticketDetailStrings as strings } from '../../loc';

/** `failed.message` of a bulk result holds the name of the broken rule when there is one. */
export function bulkErrorText(failure: IBulkResult['failed'][0]): string {
  return errorText(new AppError(failure.code, failure.message, { rule: failure.message }));
}

export function mergeMessage(primary: ITicket, result: IBulkResult): IMessage {
  const text = format(strings.mergeDone, result.succeeded.map(id => `HD-${id}`).join(', '), primary.number);
  if (result.failed.length === 0) {
    return { kind: 'success', text };
  }
  return {
    kind: 'error',
    text: `${result.succeeded.length > 0 ? `${text} ` : ''}${strings.mergePartly}`,
    details: result.failed.map(item => format(strings.bulkItemFailed, `HD-${item.id}`, bulkErrorText(item))).join(' ')
  };
}
