export type MatterTimeEntryLike = {
  id: string;
  description: string;
  duration_minutes: number;
  work_date: string;
  billable: boolean;
  created_at: string;
};

export type MatterTimeBillingFilter = 'all' | 'billable' | 'non_billable';

export function filterMatterTimeEntries<T extends MatterTimeEntryLike>(
  entries: T[],
  options: { search?: string; billing?: MatterTimeBillingFilter; from?: string; to?: string } = {},
): T[] {
  const term = options.search?.trim().toLocaleLowerCase() ?? '';
  return entries
    .filter(entry => {
      if (term && !entry.description.toLocaleLowerCase().includes(term)) return false;
      if (options.billing === 'billable' && !entry.billable) return false;
      if (options.billing === 'non_billable' && entry.billable) return false;
      if (options.from && entry.work_date < options.from) return false;
      if (options.to && entry.work_date > options.to) return false;
      return true;
    })
    .sort((a, b) => b.work_date.localeCompare(a.work_date) || b.created_at.localeCompare(a.created_at));
}

export function summarizeMatterTimeEntries(entries: MatterTimeEntryLike[]) {
  return entries.reduce((summary, entry) => ({
    totalMinutes: summary.totalMinutes + entry.duration_minutes,
    billableMinutes: summary.billableMinutes + (entry.billable ? entry.duration_minutes : 0),
    nonBillableMinutes: summary.nonBillableMinutes + (entry.billable ? 0 : entry.duration_minutes),
    entryCount: summary.entryCount + 1,
  }), { totalMinutes: 0, billableMinutes: 0, nonBillableMinutes: 0, entryCount: 0 });
}
