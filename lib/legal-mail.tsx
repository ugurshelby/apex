import type { ReactNode } from 'react';

/**
 * Single pre-launch placeholder contact address across the site (replaced with
 * the monitored mailbox in Phase 16.1).
 */
export const CONTACT_EMAIL = 'contact@apexstats.example';

/** Public repository URL for technical and attribution inquiries. */
export const REPO_URL = 'https://github.com/ugurshelby/apex';

/** Rich-text tag renderer for `<mail>address</mail>` in legal and about copy. */
export function mailTag(chunks: ReactNode) {
  const address = typeof chunks === 'string' ? chunks : Array.isArray(chunks) ? chunks.join('') : '';
  return (
    <a className="text-text-hi underline decoration-accent underline-offset-4" href={`mailto:${address}`}>
      {chunks}
    </a>
  );
}
