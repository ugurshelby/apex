import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { InsightsPageView } from '@/components/insights/InsightsPageView';
import type { InsightsTranslator } from '@/components/insights/types';
import { driverCar } from '@/lib/insights/load';
import { localizedAlternates } from '@/lib/seo';

export const dynamic = 'force-static';

interface PageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'insights' });
  const [first, last] = driverCar.meta.seasons;
  const seasons = last - first + 1;
  const title = t('meta.title');
  const description = t('meta.description', { seasons });

  return {
    title,
    description,
    alternates: localizedAlternates('/insights', locale),
    openGraph: {
      title,
      description,
      url: locale === 'tr' ? '/tr/insights' : '/insights',
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
  };
}

export default async function InsightsPage({ params }: PageProps) {
  const { locale } = await params;

  const tRaw = await getTranslations({ locale, namespace: 'insights' });
  const t: InsightsTranslator = (key, values) => tRaw(key, values);

  return <InsightsPageView data={driverCar} locale={locale} t={t} />;
}
