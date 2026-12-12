import { createFileRoute } from '@tanstack/react-router';
import { AuthScreen } from '@/components/legalos/auth-screen';
import { pageHead } from '@/lib/legalos/data';
export const Route = createFileRoute('/auth')({ head: () => pageHead('Sign in', 'Securely access your LegalOS firm workspace.'), component: AuthScreen });
