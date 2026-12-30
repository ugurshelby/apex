import type { Metadata } from 'next';
import { unstable_cache } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { SystemPageView } from '@/components/system/SystemPageView';
import type { SystemTranslator } from '@/components/system/SystemHeader';
import { getSystemReport } from '@/lib/health/report';
import { localizedAlternates } from '@/lib/seo';

export const revalidate = 900;

/** One report for both languages: a build reads ~95 Redis keys, each a billed command. */
const readSharedReport = unstable_cache(() => getSystemReport(), ['system-report'], { revalidate: 900 });

interface PageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'system.page' });
  const title = t('metaTitle');
  const description = t('metaDescription');

  return {
    title,
    description,
    alternates: localizedAlternates('/system', locale),
    openGraph: {
      title,
      description,
      url: locale === 'tr' ? '/tr/system' : '/system',
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
  };
}

export default async function SystemPage({ params }: PageProps) {
  const { locale } = await params;

  const [report, tRaw] = await Promise.all([
    readSharedReport(),
    getTranslations({ locale, namespace: 'system.page' }),
  ]);

  const t: SystemTranslator = (key, values) => tRaw(key, values);

  return <SystemPageView report={report} locale={locale} t={t} />;
}
