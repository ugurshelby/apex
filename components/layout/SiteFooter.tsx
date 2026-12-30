'use client';

import { Link } from '@/i18n/routing';
import { useLocale, useTranslations } from 'next-intl';
import { displayUpper } from '@/lib/i18n/caps';
import { reopenConsent } from '@/lib/consent';

const YEAR = new Date().getFullYear();

type ExploreLink =
  | { href: string; source: 'nav'; key: 'live' | 'season' | 'insights' | 'grid' | 'circuits' | 'machinery' | 'news' | 'anthology' | 'glossary' }
  | { href: string; source: 'footer'; key: 'system' };

const EXPLORE_LINKS: ExploreLink[] = [
  { href: '/live', source: 'nav', key: 'live' },
  { href: '/season', source: 'nav', key: 'season' },
  { href: '/insights', source: 'nav', key: 'insights' },
  { href: '/grid', source: 'nav', key: 'grid' },
  { href: '/circuits', source: 'nav', key: 'circuits' },
  { href: '/machinery', source: 'nav', key: 'machinery' },
  { href: '/news', source: 'nav', key: 'news' },
  { href: '/anthology', source: 'nav', key: 'anthology' },
  { href: '/tech-glossary', source: 'nav', key: 'glossary' },
  { href: '/system', source: 'footer', key: 'system' },
];

const LEGAL_LINKS: { href: string; footerKey: 'legalAbout' | 'legalMediaSources'; fallback: string }[] = [
  { href: '/about', footerKey: 'legalAbout', fallback: 'About' },
  { href: '/media-sources', footerKey: 'legalMediaSources', fallback: 'Media & Attributions' },
];

/** Editorial site footer — brand column, explore links, archive note. */
export function SiteFooter() {
  const tFooter = useTranslations('footer');
  const tNav = useTranslations('nav');
  const locale = useLocale();
  const tCommon = useTranslations('ui.common');

  return (
    <footer className="mt-20 border-t border-white/[0.1] bg-bg/90 pb-mobile-nav md:pb-0">
      <div className="mx-auto grid w-full max-w-[var(--container-max)] gap-10 px-5 py-14 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] md:gap-12 md:px-8 md:py-16 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)] lg:px-16">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <span
              className="font-condensed text-2xl font-700 tracking-tight text-text-hi"
              style={{ fontFamily: 'var(--font-condensed)', fontWeight: 700 }}
            >
              APEX
            </span>
            <span className="label-caps text-text-mid">{tFooter('archiveTagline')}</span>
          </div>
          <p className="max-w-md body-md text-text-mid">
            {tFooter('description')}
          </p>
          <p className="max-w-2xl body-sm text-text-low">
            {tFooter('disclaimer')}
          </p>
        </div>

        <div className="flex flex-col gap-4 md:items-end">
          <span className="label-caps text-text-mid">{tFooter('explore')}</span>
          <nav className="flex flex-wrap gap-x-5 md:justify-end" aria-label={tCommon('explore')}>
            {EXPLORE_LINKS.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="label-caps inline-flex min-h-8 items-center text-text-mid transition-colors hover:text-text-hi"
              >
                {displayUpper(l.source === 'nav' ? tNav(l.key) : tFooter(l.key), locale)}
              </Link>
            ))}
          </nav>
          <nav className="flex flex-wrap gap-x-5 md:justify-end" aria-label={tCommon('legal')}>
            {LEGAL_LINKS.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="label-caps inline-flex min-h-8 items-center text-text-low transition-colors hover:text-text-hi"
              >
                {tFooter(l.footerKey)}
              </Link>
            ))}
            <button
              type="button"
              onClick={reopenConsent}
              className="label-caps inline-flex min-h-8 items-center text-text-low transition-colors hover:text-text-hi"
            >
              {tFooter('analyticsSettings')}
            </button>
          </nav>
        </div>
      </div>

      <div className="border-t border-hairline">
        <div className="mx-auto flex w-full max-w-[var(--container-max)] flex-col gap-2 px-5 py-6 md:flex-row md:items-center md:justify-between md:px-8 lg:px-16">
          <p className="label-caps text-text-mid">
            © {YEAR} Apex F1 — {tFooter('archiveTagline')}
          </p>
          <div className="flex flex-col gap-1 md:items-end">
          <p className="data-tabular text-xs text-text-mid">
            {tFooter('builtFor')}
            <span className="mx-2 text-text-low">·</span>
            {tFooter('dataCredit')}:{' '}
            <a
              href="https://github.com/f1db/f1db"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-8 items-center underline decoration-white/30 underline-offset-4 transition-colors hover:text-text-hi"
            >
              F1DB
            </a>{' '}
            (CC BY 4.0)
          </p>
          <p className="data-tabular text-xs text-text-mid">
            {tFooter('dataSources')}:{' '}
            <a
              href="https://github.com/jolpica/jolpica-f1"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-8 items-center underline decoration-white/30 underline-offset-4 transition-colors hover:text-text-hi"
            >
              Jolpica F1
            </a>
            <span className="mx-2 text-text-low">·</span>
            <a
              href="https://openf1.org"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-8 items-center underline decoration-white/30 underline-offset-4 transition-colors hover:text-text-hi"
            >
              OpenF1
            </a>{' '}
            (CC BY-NC-SA 4.0)
          </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
