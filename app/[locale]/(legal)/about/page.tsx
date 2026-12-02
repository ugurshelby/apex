import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/routing';
import { LegalPage } from '@/components/legal/LegalPage';
import { CONTACT_EMAIL, REPO_URL, mailTag } from '@/lib/legal-mail';
import { localizedAlternates } from '@/lib/seo';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'legal.about' });
  return {
    title: t('metaTitle'),
    description: t('metaDescription'),
    alternates: localizedAlternates('/about', locale),
  };
}

export default async function AboutPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'legal.about' });
  const tl = await getTranslations({ locale, namespace: 'legal' });

  return (
    <LegalPage
      eyebrow={t('eyebrow')}
      title={t('title')}
      intro={t('intro')}
      updated={t('updated')}
      updatedLabel={tl('updatedLabel')}
      sections={[
        {
          id: 'showcase',
          title: t('s1Title'),
          body: (
            <>
              <p>{t('s1p1')}</p>
              <p>{t('s1p2')}</p>
            </>
          ),
        },
        {
          id: 'independence',
          title: t('s2Title'),
          body: (
            <>
              <p>{t('s2p1')}</p>
              <p>{t('s2p2')}</p>
            </>
          ),
        },
        {
          id: 'sources',
          title: t('s3Title'),
          body: (
            <>
              <p>{t('s3p1')}</p>
              <p>
                {t.rich('s3p2', {
                  media: (chunks) => (
                    <Link
                      href="/media-sources"
                      className="text-text-hi underline decoration-accent underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      {chunks}
                    </Link>
                  ),
                })}
              </p>
            </>
          ),
        },
        {
          id: 'ai',
          title: t('s4Title'),
          body: (
            <>
              <p>{t('s4p1')}</p>
              <p>{t('s4p2')}</p>
            </>
          ),
        },
        {
          id: 'privacy',
          title: t('s5Title'),
          body: (
            <>
              <p>{t('s5p1')}</p>
              <p>{t('s5p2')}</p>
              <p>{t('s5p3')}</p>
            </>
          ),
        },
        {
          id: 'contact',
          title: t('s6Title'),
          body: (
            <>
              <p>
                {t.rich('s6p1', {
                  email: CONTACT_EMAIL,
                  mail: mailTag,
                  repo: (chunks) => (
                    <a
                      href={REPO_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-text-hi underline decoration-accent underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      {chunks}
                    </a>
                  ),
                })}
              </p>
              <p>{t('s6p2')}</p>
            </>
          ),
        },
      ]}
    />
  );
}
