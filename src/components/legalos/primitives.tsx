import { X, ArrowUpRight, ChevronRight } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { useEffect, useRef, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import type { Department, DirectoryRow } from '@/lib/legalos/data';

export function PageHeading({ title, subtitle, eyebrow, children }: { title: string; subtitle?: string; eyebrow?: string; children?: ReactNode }) {
  return <header className="page-heading"><div className="page-heading-copy">{eyebrow ? <span className="page-eyebrow">{eyebrow}</span> : null}<h1>{title}</h1>{subtitle ? <p>{subtitle}</p> : null}</div>{children ? <div className="heading-actions">{children}</div> : null}</header>;
}
export function SectionHeading({ title, subtitle, to, action = 'View all', children }: { title: string; subtitle?: string; to?: Department; action?: string; children?: ReactNode }) {
  return <div className="section-heading"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{to && <Link to={to} className="text-link">{action}<ChevronRight size={12}/></Link>}{children}</div>;
}
export function Status({ value }: { value: string }) {
  const normalised = value.trim().toLowerCase();
  const flaggedConflict = /\bconflict\b/.test(normalised)
    && /\b(flagged|found|potential|identified|confirmed)\b/.test(normalised);
  const style = /\b(overdue|rejected|declined|failed|blocked|expired|cancelled|error|suspended|disputed)\b/.test(normalised)
    || normalised === 'conflict' || flaggedConflict
    ? 'status-danger'
    : /\b(active|in progress|paid|received|completed|issued|approved|resolved)\b/.test(normalised)
      || ['clear', 'passed'].includes(normalised) || /\bconflict check (passed|clear)\b/.test(normalised)
      ? 'status-progress'
      : /\b(awaiting|pending|requested|new enquiry|review|incomplete|draft|unresolved|on hold|not started|not checked|not clear)\b/.test(normalised)
        ? 'status-warning'
        : 'status-neutral';
  return <span className={`status ${style}`}>{value}</span>;
}
export function Metric({ label, value, change, note, warning, icon }: { label: string; value: string; change: string; note: string; warning?: boolean; icon?: ReactNode }) {
  return <div className="stat"><div className="stat-label">{label}{icon}</div><div className="stat-number">{value}</div><div className="stat-comparison"><span className={warning ? 'attention' : 'positive'}>{warning ? '' : '↗ '}{change}</span><span>{note}</span></div></div>;
}
export function Modal({ title, children, onClose, wide = false }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement;
    ref.current?.focus();
    ref.current?.querySelector<HTMLElement>('input:not([type="hidden"]), textarea, select')?.focus();
    const listener = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
      if (event.key === 'Tab' && ref.current) {
        const elements = Array.from(ref.current.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href]'));
        const first = elements[0];
        const last = elements.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    document.addEventListener('keydown', listener);
    return () => {
      document.removeEventListener('keydown', listener);
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);
  return <div className="overlay" onClick={onClose}><div ref={ref} tabIndex={-1} className={`dialog-panel ${wide ? 'dialog-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} onClick={event => event.stopPropagation()}><div className="dialog-header"><h2>{title}</h2><Button variant="ghost" size="icon" aria-label="Close dialog" onClick={onClose}><X/></Button></div>{children}</div></div>;
}
export function RecordDetail({ row, onClose }: { row: DirectoryRow; onClose: () => void }) {
  return <Modal title={row.name} onClose={onClose}><p className="eyebrow">{row.id}</p><dl className="detail-list"><div><dt>Client / contact</dt><dd>{row.secondary}</dd></div><div><dt>Category</dt><dd>{row.category}</dd></div><div><dt>Status</dt><dd><Status value={row.status}/></dd></div><div><dt>Responsible solicitor</dt><dd>{row.owner}</dd></div><div><dt>Date</dt><dd className="mono">{row.date}</dd></div>{row.amount && <div><dt>Amount</dt><dd className="mono">{row.amount}</dd></div>}</dl><p className="sample-note">Sample record · No real client information is stored in this foundation.</p></Modal>;
}
export function RevenueChart({ period = '6 months' }: { period?: string }) {
  const labels = period === 'This year' ? ['Jan', 'Mar', 'May', 'Jul', 'Sep', 'Dec'] : ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const path = period === 'This year' ? 'M48 155 C85 145 92 157 138 132 S207 144 238 113 S306 115 338 83 S401 94 438 60 S493 81 542 36' : 'M48 153 C78 151 105 121 138 132 S194 151 238 110 S303 118 338 77 S400 96 438 55 S502 64 542 31';
  return <><svg className="revenue-chart" viewBox="0 0 560 220" role="img" aria-label={`Revenue trend for ${period}, increasing to $48,620`} preserveAspectRatio="none">{[40,80,120,160].map((y,index) => <g key={y}><line x1="48" y1={y} x2="548" y2={y} className="chart-grid"/><text x="0" y={y+3}>{['$60k','$45k','$30k','$15k'][index]}</text></g>)}<path d={`${path} L542 178 L48 178 Z`} className="chart-area"/><path d="M48 163 C90 163 109 155 138 158 S207 133 238 140 S304 125 338 137 S405 112 438 120 S502 101 542 108" className="chart-previous"/><path d={path} className="chart-main"/><circle cx="542" cy={period === 'This year' ? 36 : 31} r="3" fill="var(--primary)"/>{labels.map((label,index) => <text key={label} x={48+index*98} y="206" textAnchor="middle">{label}</text>)}</svg><div className="chart-legend"><span><i className="legend-line"/>Current period</span><span><i className="legend-line previous"/>Previous period</span></div></>;
}
export function ExportButton({ name, rows }: { name: string; rows: DirectoryRow[] }) {
  const download = () => { const data = [['Reference','Name','Client / contact','Category','Status','Solicitor','Date','Amount'], ...rows.map(row => [row.id,row.name,row.secondary,row.category,row.status,row.owner,row.date,row.amount ?? ''])]; const csv = data.map(row => row.map(value => `"${value.replaceAll('"','""')}"`).join(',')).join('\n'); const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' })); const a = document.createElement('a'); a.href = url; a.download = `legalos-${name}.csv`; a.click(); URL.revokeObjectURL(url); };
  return <Button variant="outline" size="sm" onClick={download}><ArrowUpRight/>Export</Button>;
}
