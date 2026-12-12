import { queryOptions } from '@tanstack/react-query';
import { getWorkspace } from './firm.functions';
export const workspaceQuery = queryOptions({ queryKey: ['workspace'], queryFn: () => getWorkspace(), staleTime: 0 });
