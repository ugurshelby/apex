export interface PermanentRedirectRule {
  source: string;
  destination: string;
  permanent: true;
}

/**
 * Permanent 308 redirects collapsing the four retired standalone legal pages
 * into the single `/about` showcase notice across both EN (prefixless) and TR.
 */
export const LEGAL_REDIRECTS: readonly PermanentRedirectRule[] = [
  { source: '/disclaimer', destination: '/about', permanent: true },
  { source: '/privacy', destination: '/about#privacy', permanent: true },
  { source: '/terms', destination: '/about', permanent: true },
  { source: '/dmca', destination: '/about#contact', permanent: true },
  { source: '/tr/disclaimer', destination: '/tr/about', permanent: true },
  { source: '/tr/privacy', destination: '/tr/about#privacy', permanent: true },
  { source: '/tr/terms', destination: '/tr/about', permanent: true },
  { source: '/tr/dmca', destination: '/tr/about#contact', permanent: true },
];
