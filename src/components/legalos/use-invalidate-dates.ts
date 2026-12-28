import { useQueryClient } from '@tanstack/react-query';
import { useFirm } from './firm-context';

export function useInvalidateDates(matterId?: string) {
  const queryClient = useQueryClient();
  const { firm } = useFirm();
  const firmId = firm?.id ?? '';
  return () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['crm', firmId, 'client'] }),
    matterId ? queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'matter-dates', matterId] }) : Promise.resolve(),
    queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'events'] }),
    queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'matters-without-date'] }),
  ]);
}
