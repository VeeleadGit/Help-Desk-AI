import * as React from 'react';
import type { AssistantController } from '../../ai/assistant/AssistantController';
import type { IAssistantState } from '../../ai/assistant/types';
import { useConfirm } from '../../components';
import { assistantStrings as strings, format } from '../../loc';
import { type ITicketDraft, offerTicketDraft, offerTicketFiles, readTicketDraft } from '../../services/ticketDraft';
import { useAi } from '../../shell/context';
import { useRouter } from '../../shell/router';

export function useAssistant(): { assistant: AssistantController; state: IAssistantState } {
  const { assistant } = useAi();
  const state = React.useSyncExternalStore(assistant.subscribe, assistant.getState);
  return { assistant, state };
}

function hasText(draft: ITicketDraft | undefined): draft is ITicketDraft {
  return !!draft && !!(draft.title.trim() || draft.descriptionHtml.trim());
}

/** Opens the ticket form with the conversation. A ticket that the user has already begun is never replaced without asking. */
export function useCreateTicket(assistant: AssistantController): () => Promise<void> {
  const router = useRouter();
  const confirm = useConfirm();
  return React.useCallback(async () => {
    const draft = await assistant.createTicketDraft({ questions: strings.draftQuestions, sources: strings.draftSources, files: strings.draftFiles });
    const begun = readTicketDraft();
    const isSame = begun?.title === draft?.title && begun?.descriptionHtml === draft?.descriptionHtml;
    // An open form asks by itself, because it also knows text that is not stored yet.
    const isFormOpen = router.location.path === '/tickets/new';
    const mayReplace = !!draft && (isFormOpen || !hasText(begun) || isSame || await confirm({
      title: strings.replaceDraftTitle, text: format(strings.replaceDraftText, begun.title.trim() || '\u2026'), confirmText: strings.replaceDraftConfirm,
      cancelText: strings.replaceDraftKeep
    }));
    if (!draft || mayReplace) {
      offerTicketFiles(assistant.getTicketFiles());
    }
    if (draft && mayReplace) {
      offerTicketDraft(draft);
    }
    assistant.close();
    router.navigate('/tickets/new');
  }, [assistant, confirm, router]);
}
