/**
 * Message namespaces that client components read. Only these are sent to the browser: the provider's messages are
 * serialized into every cached page several times (HTML, RSC payload, prefetch segments), so shipping the whole
 * catalogue made each ISR write far larger. `tests/client-messages.test.ts` walks the client module
 * graph and fails when a namespace is missing here.
 */
export const CLIENT_NAMESPACES = [
  'anthology',
  'consent',
  'footer',
  'history.rail',
  'nav',
  'system',
  'ui.circuit',
  'ui.common',
  'ui.glossary',
  'ui.grid',
  'ui.home.anthologyCard',
  'ui.home.countdown',
  'ui.home.live',
  'ui.home.schedule',
  'ui.machinery.card',
  'ui.media',
  'ui.news',
  'ui.pages.round',
  'ui.replay',
  'ui.season',
  'ui.status',
  'ui.table',
] as const;

type Tree = Record<string, unknown>;

function isTree(value: unknown): value is Tree {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pick(tree: Tree, paths: readonly string[][]): Tree {
  const entries = Object.entries(tree).flatMap(([key, value]): Array<[string, unknown]> => {
    const rest = paths.filter((path) => path[0] === key).map((path) => path.slice(1));
    if (rest.length === 0) return [];
    if (rest.some((path) => path.length === 0) || !isTree(value)) return [[key, value]];
    return [[key, pick(value, rest)]];
  });
  return Object.fromEntries(entries);
}

/** Copy of `messages` with only the given dotted paths. */
export function pickMessages(messages: Tree, paths: readonly string[] = CLIENT_NAMESPACES): Tree {
  return pick(
    messages,
    paths.map((path) => path.split('.')),
  );
}
