import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import { Pool } from '@/components/Pool';

export const dynamic = 'force-dynamic';

interface HomeProps {
  searchParams: Promise<{ q?: string | string[] }>;
}

export default async function Page({ searchParams }: HomeProps) {
  const user = await getSessionUser();
  if (!user) redirect('/login');

  const params = await searchParams;
  const initialQuery = typeof params.q === 'string' ? params.q : '';
  return <Pool userName={user.name} initialQuery={initialQuery} />;
}
