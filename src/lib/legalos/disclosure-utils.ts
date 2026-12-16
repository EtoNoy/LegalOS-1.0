export type DisclosureStatus = 'requested' | 'part_received' | 'received' | 'not_available' | 'not_required';
export type DisclosureLike = { status: DisclosureStatus; due_on: string | null };

export function isDisclosureOutstanding(status: DisclosureStatus) {
  return status === 'requested' || status === 'part_received';
}

export function isDisclosureOverdue(item: DisclosureLike, today: string) {
  return isDisclosureOutstanding(item.status) && !!item.due_on && item.due_on < today;
}

export function getDisclosureSummary<T extends DisclosureLike>(items: T[], today: string) {
  return {
    total: items.length,
    outstanding: items.filter(item => isDisclosureOutstanding(item.status)).length,
    received: items.filter(item => item.status === 'received').length,
    overdue: items.filter(item => isDisclosureOverdue(item, today)).length,
  };
}

export function localDateKey(date = new Date()) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}
