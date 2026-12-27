import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import GridPage from '@/app/[locale]/grid/page';
import { localizedAlternates } from '@/lib/seo';

/** Cached per URL, rebuilt at most every 10 minutes. */
export const revalidate = 2592000;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'ui.common' });
  const title = t('drivers');
  return {
    title,
    alternates: localizedAlternates('/drivers', locale),
  };
}

export default async function DriversIndexPage({ params }: { params: Promise<{ locale: string; year?: string }> }) {
  // The grid is always grouped by team.
  return GridPage({ params });
}
