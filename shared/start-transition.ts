import { isStartedStatus, normalizeStatusCategory } from './verdict';

export interface StatusChange {
  field?: string;
  fieldId?: string;
  to?: string | null;
}

export interface StatusSnapshot {
  id?: string;
  category?: string;
}

/**
 * True only when this update moved the work item into In Progress from some other category.
 * Moving between two In Progress statuses does not count. A comment or edit does not count.
 */
export function enteredStartedStatus(input: {
  changes: readonly StatusChange[];
  currentCategory?: string;
  statuses?: readonly StatusSnapshot[];
}): boolean {
  const change = input.changes.find((item) => item.fieldId === 'status' || item.field === 'status');
  if (!change) {
    return false;
  }
  if (!isStartedStatus(normalizeStatusCategory(input.currentCategory))) {
    return false;
  }

  const previous = previousCategory(change.to ?? null, input.statuses ?? []);
  if (previous && isStartedStatus(previous)) {
    return false;
  }
  return true;
}

function previousCategory(newStatusId: string | null, statuses: readonly StatusSnapshot[]) {
  const previous = statuses.find((status) => status.id !== undefined && status.id !== newStatusId);
  return previous ? normalizeStatusCategory(previous.category) : undefined;
}
