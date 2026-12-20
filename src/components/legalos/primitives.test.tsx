import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PageHeading, Status } from './primitives';

afterEach(cleanup);

describe('shared workspace visual primitives', () => {
  it('renders a clear page eyebrow, title, supporting context and actions', () => {
    render(
      <PageHeading eyebrow="MATTER MANAGEMENT" title="Matters" subtitle="Frontline Lawyers">
        <button type="button">Create matter</button>
      </PageHeading>,
    );

    expect(screen.getByText('MATTER MANAGEMENT')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Matters' })).toBeInTheDocument();
    expect(screen.getByText('Frontline Lawyers')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create matter' })).toBeInTheDocument();
  });

  it.each([
    ['Overdue', 'status-danger'],
    ['Rejected', 'status-danger'],
    ['Awaiting client', 'status-warning'],
    ['Pending review', 'status-warning'],
    ['In progress', 'status-progress'],
    ['Paid', 'status-progress'],
    ['Archived', 'status-neutral'],
    ['Inactive', 'status-neutral'],
    ['Unpaid', 'status-neutral'],
  ])('uses the semantic status treatment for %s', (value, className) => {
    render(<Status value={value} />);
    expect(screen.getByText(value)).toHaveClass('status', className);
  });
});
