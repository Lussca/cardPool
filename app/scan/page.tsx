import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import { Scanner } from '@/components/Scanner';

export const dynamic = 'force-dynamic';

export default async function ScanPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  return <Scanner userName={user.name} />;
}
