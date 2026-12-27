/**
 * `?season=` variant of the driver page: the proxy rewrites `/drivers/<id>?season=<year>` here, so the page reads the season from
 * params instead of searchParams and stays cacheable. Public links keep
 * the query form; the canonical URL stays the base page.
 */
export { default, generateMetadata } from '../../page';

export const revalidate = 2592000;

export function generateStaticParams() {
  return [];
}
