import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import { Pool } from '@/components/Pool';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  return <Pool userName={user.name} />;
}
