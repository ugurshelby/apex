import { REPO_URL } from '@/lib/legal-mail';
import type { SystemTranslator } from './SystemHeader';

export interface VerifiedFailureRow {
  readonly id: 'dbFallback' | 'openf1Budget' | 'llmGuard' | 'redisDown' | 'mediaLicense';
  readonly testPath: string;
}

/**
 * Five failure behaviours directly confirmed in both production code and
 * existing repository unit tests.
 */
export const VERIFIED_FAILURE_ROWS: readonly VerifiedFailureRow[] = [
  { id: 'dbFallback', testPath: 'tests/f1-read-fallback.test.ts' },
  { id: 'openf1Budget', testPath: 'tests/live-budget.test.ts' },
  { id: 'llmGuard', testPath: 'tests/news-rewrite-guard.test.ts' },
  { id: 'redisDown', testPath: 'tests/system-report.test.ts' },
  { id: 'mediaLicense', testPath: 'tests/media-license.test.ts' },
] as const;

interface SystemFailureModesProps {
  t: SystemTranslator;
}

function rowCopy(
  t: SystemTranslator,
  id: VerifiedFailureRow['id'],
): { cause: string; system: string; visitor: string } {
  switch (id) {
    case 'dbFallback':
      return {
        cause: t('breaks.rows.dbFallback.cause'),
        system: t('breaks.rows.dbFallback.system'),
        visitor: t('breaks.rows.dbFallback.visitor'),
      };
    case 'openf1Budget':
      return {
        cause: t('breaks.rows.openf1Budget.cause'),
        system: t('breaks.rows.openf1Budget.system'),
        visitor: t('breaks.rows.openf1Budget.visitor'),
      };
    case 'llmGuard':
      return {
        cause: t('breaks.rows.llmGuard.cause'),
        system: t('breaks.rows.llmGuard.system'),
        visitor: t('breaks.rows.llmGuard.visitor'),
      };
    case 'redisDown':
      return {
        cause: t('breaks.rows.redisDown.cause'),
        system: t('breaks.rows.redisDown.system'),
        visitor: t('breaks.rows.redisDown.visitor'),
      };
    case 'mediaLicense':
      return {
        cause: t('breaks.rows.mediaLicense.cause'),
        system: t('breaks.rows.mediaLicense.system'),
        visitor: t('breaks.rows.mediaLicense.visitor'),
      };
  }
}

export function SystemFailureModes({ t }: SystemFailureModesProps) {
  return (
    <section aria-labelledby="system-breaks-heading" className="border-t border-hairline pt-10">
      <div className="mb-5">
        <p className="label-caps text-text-low">{t('breaks.eyebrow')}</p>
        <h2 id="system-breaks-heading" className="headline-md mt-1 uppercase text-text-hi">
          {t('breaks.title')}
        </h2>
        <p className="body-sm mt-1.5 max-w-2xl text-text-mid">{t('breaks.subtitle')}</p>
      </div>

      <div className="-mx-5 overflow-x-auto px-5 md:mx-0 md:px-0">
        <table className="w-full min-w-[680px] border-collapse text-left">
          <thead>
            <tr className="border-b border-hairline font-mono text-[11px] uppercase tracking-[0.08em] text-text-low">
              <th scope="col" className="w-[22%] py-3 pr-4 font-semibold">
                {t('breaks.colCause')}
              </th>
              <th scope="col" className="w-[32%] py-3 pr-4 font-semibold">
                {t('breaks.colSystem')}
              </th>
              <th scope="col" className="w-[26%] py-3 pr-4 font-semibold">
                {t('breaks.colVisitor')}
              </th>
              <th scope="col" className="w-[20%] py-3 font-semibold">
                {t('breaks.colProof')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {VERIFIED_FAILURE_ROWS.map((row) => {
              const copy = rowCopy(t, row.id);
              const href = `${REPO_URL}/blob/main/${row.testPath}`;
              return (
                <tr key={row.id} data-failure-row={row.id} className="align-top">
                  <th scope="row" className="body-sm py-4 pr-4 font-semibold text-text-hi">
                    {copy.cause}
                  </th>
                  <td className="body-sm py-4 pr-4 text-text">{copy.system}</td>
                  <td className="body-sm py-4 pr-4 text-text-mid">{copy.visitor}</td>
                  <td className="py-4">
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] items-center font-mono text-xs text-text-hi underline decoration-hairline underline-offset-4 transition-colors hover:decoration-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-hi"
                    >
                      {row.testPath}
                    </a>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
