import { describe, expect, it } from 'vitest';
import { getTaskTemplateDueDate, taskWorkflowTemplates } from '@/lib/legalos/task-templates';

describe('task workflow templates', () => {
  it('provides distinct, populated administrative starter checklists', () => {
    expect(taskWorkflowTemplates.length).toBeGreaterThanOrEqual(3);
    expect(new Set(taskWorkflowTemplates.map(template => template.id)).size).toBe(taskWorkflowTemplates.length);
    for (const template of taskWorkflowTemplates) {
      expect(template.title.trim()).not.toBe('');
      expect(template.tasks.length).toBeGreaterThan(0);
      expect(template.tasks.every(task => task.title.trim() && Number.isInteger(task.dueDays) && task.dueDays >= 0)).toBe(true);
    }
  });

  it('calculates due dates at the end of the selected local calendar day', () => {
    const due = new Date(getTaskTemplateDueDate('2026-12-13', 2));
    expect(due.getFullYear()).toBe(2026);
    expect(due.getMonth()).toBe(11);
    expect(due.getDate()).toBe(15);
    expect(due.getHours()).toBe(23);
    expect(due.getMinutes()).toBe(59);
  });

  it('rejects invalid dates and negative or fractional offsets', () => {
    expect(() => getTaskTemplateDueDate('2026-02-30', 1)).toThrow();
    expect(() => getTaskTemplateDueDate('not-a-date', 1)).toThrow();
    expect(() => getTaskTemplateDueDate('2026-12-13', -1)).toThrow();
    expect(() => getTaskTemplateDueDate('2026-12-13', 1.5)).toThrow();
  });

  it('includes criminal defence checklists that record dates and people', () => {
    const opening = taskWorkflowTemplates.find(template => template.id === 'criminal-defence-opening');
    expect(opening).toBeDefined();
    expect(opening?.tasks.some(task => /conflict check/i.test(task.title))).toBe(true);
    expect(opening?.tasks.some(task => /court date/i.test(task.title))).toBe(true);
    expect(taskWorkflowTemplates.some(template => template.id === 'court-appearance-prep')).toBe(true);
    expect(taskWorkflowTemplates.some(template => template.id === 'matter-finalisation')).toBe(true);
  });
});
