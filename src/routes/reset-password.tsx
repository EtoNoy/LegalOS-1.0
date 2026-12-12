import { createFileRoute } from '@tanstack/react-router';
import { AuthScreen } from '@/components/legalos/auth-screen';
import { pageHead } from '@/lib/legalos/data';
export const Route = createFileRoute('/reset-password')({ head: () => pageHead('Reset password', 'Set a new password for your LegalOS account.'), component: () => <AuthScreen recovery/> });
