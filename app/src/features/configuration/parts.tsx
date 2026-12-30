import * as React from 'react';
import { Badge, ErrorMessage, InlineMessage } from '../../components';
import type { AppError } from '../../domain';
import { configurationStrings as strings } from '../../loc';

export const ActiveBadge: React.FC<{ isActive: boolean }> = ({ isActive }) => (
  <Badge tone={isActive ? 'success' : 'neutral'}>{isActive ? strings.active : strings.inactive}</Badge>
);

/** Failure inside a dialog. A conflict is explained in own words, because "reload" means closing this window. */
export const ItemError: React.FC<{ error: AppError | undefined; ruleTexts?: Record<string, string> }> = ({ error, ruleTexts }) => {
  if (!error) {
    return null;
  }
  return error.code === 'conflict' ? <InlineMessage kind="error">{strings.conflictItem}</InlineMessage> : <ErrorMessage error={error} ruleTexts={ruleTexts} />;
};
