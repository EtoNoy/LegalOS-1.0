import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { supabase } from '@/integrations/supabase/client';
import { FirmProvider } from '@/components/legalos/firm-provider';
import { Workspace } from '@/components/legalos/workspace';
import { workspaceQuery } from '@/lib/legalos/firm-queries';
export const Route = createFileRoute('/_authenticated')({
  ssr: false,
  beforeLoad: async () => { const { data, error } = await supabase.auth.getUser(); if (error || !data.user) throw redirect({ to: '/auth' }); },
  loader: ({ context }) => context.queryClient.ensureQueryData(workspaceQuery),
  component: () => <FirmProvider><Workspace><Outlet/></Workspace></FirmProvider>,
});
