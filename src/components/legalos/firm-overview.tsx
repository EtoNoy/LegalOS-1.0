import { Link } from '@tanstack/react-router';
import { useFirm } from './firm-context';
import { FirmOnboarding } from './firm-settings';
import { PageHeading, SectionHeading } from './primitives';
import { LiveRecords } from './live-records';
export function FirmOverview() {
  const { firm, role, profile } = useFirm();
  if (!firm) return <FirmOnboarding/>;
  return <><PageHeading title={firm.name} subtitle={`Welcome, ${profile?.full_name || 'colleague'}.`}/><div className="notice-band">{role==='owner'?'Firm Owner':role==='solicitor'?'Solicitor':'Staff'} · Active membership</div><SectionHeading title="Practice workspace"/><div className="firm-links"><Link to="/clients">Clients & CRM</Link><Link to="/matters">Matters</Link><Link to="/documents">Documents</Link><Link to="/settings">Firm settings</Link><Link to="/sample">Sample workspace</Link></div>{role==='owner'&&<LiveRecords kind="audit_events" title="Audit events"/>}</>;
}
