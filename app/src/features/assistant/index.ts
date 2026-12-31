import type * as React from 'react';
import { AssistantHost as Host } from './AssistantHost';

/** Panel of the assistant, shown by the shell. Owner: ai. */
export const AssistantHost: React.ComponentType<{ hasButton?: boolean }> = Host;
export { AskInstead, AssistantLauncher, AssistantTopics, useAssistantCommand } from './AssistantLauncher';
