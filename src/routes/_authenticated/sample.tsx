import { useState } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import { Button } from '@/components/ui/button';
import { Overview } from '@/components/legalos/overview';
import { Directory } from '@/components/legalos/directory';
import { pageHead } from '@/lib/legalos/data';
export const Route = createFileRoute('/_authenticated/sample')({head:()=>pageHead('Sample workspace','Review synthetic LegalOS records without changing firm information.'),component:Sample});
function Sample(){const [tab,setTab]=useState<'overview'|'clients'|'matters'|'documents'|'payments'>('overview');return <><div className="notice-band">Sample workspace · Fictional records only. Changes are not saved.</div><div className="section-tabs">{(['overview','clients','matters','documents','payments'] as const).map(t=><Button variant="ghost" key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t[0]?.toUpperCase()}{t.slice(1)}</Button>)}</div>{tab==='overview'?<Overview/>:<Directory key={tab} kind={tab}/>}</>;}
