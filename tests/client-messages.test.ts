import { execFileSync } from 'node:child_process';
import { posix } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '@/messages/en.json';
import { CLIENT_NAMESPACES, pickMessages } from '@/lib/i18n/clientMessages';

/** Import, directive and translation lines of every tracked module, keyed by project path ("/components/x.tsx"). */
const sources = new Map<string, string>();
const lines = execFileSync(
  'git',
  ['grep', '-E', "^['\"]use client|useTranslations\\(|from ['\"]|import\\(", '--', 'app/*.ts', 'app/*.tsx', 'components/*.ts', 'components/*.tsx', 'lib/*.ts', 'lib/*.tsx'],
  { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
).split('\n');
for (const line of lines) {
  const split = line.indexOf(':');
  if (split < 0) continue;
  const path = `/${line.slice(0, split)}`;
  sources.set(path, `${sources.get(path) ?? ''}${line.slice(split + 1)}\n`);
}

function isClientModule(text: string): boolean {
  return /^['"]use client['"]/m.test(text);
}

function resolveImport(from: string, spec: string): string | undefined {
  if (!spec.startsWith('@/') && !spec.startsWith('.')) return undefined;
  const base = spec.startsWith('@/') ? spec.slice(1) : posix.join(posix.dirname(from), spec);
  return ['', '.ts', '.tsx', '/index.ts', '/index.tsx'].map((ext) => base + ext).find((path) => sources.has(path));
}

/** Namespaces read by client components and by every module they import. */
function clientNamespaces(): Set<string> {
  const queue = [...sources].filter(([, text]) => isClientModule(text)).map(([path]) => path);
  const seen = new Set(queue);
  const found = new Set<string>();
  for (const file of queue) {
    const text = sources.get(file) ?? '';
    for (const call of text.matchAll(/useTranslations\(([^)]*)\)/g)) found.add(call[1].trim().replace(/^['"]|['"]$/g, ''));
    for (const imported of text.matchAll(/(?:from |import\()['"]([^'"]+)['"]/g)) {
      const next = resolveImport(file, imported[1]);
      if (next !== undefined && !seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return found;
}

describe('messages sent to the browser', () => {
  it('cover every namespace a client component reads', () => {
    const used = [...clientNamespaces()];
    expect(used.length).toBeGreaterThan(20);
    expect(used.filter((ns) => !CLIENT_NAMESPACES.some((c) => ns === c || ns.startsWith(`${c}.`)))).toEqual([]);
  });

  it('are picked by path, without the server-only rest', () => {
    const picked = pickMessages(en);
    expect(picked.legal).toBeUndefined();
    expect(picked.history).toEqual({ rail: en.history.rail });
    expect(picked).toHaveProperty('ui.home.live', en.ui.home.live);
    expect(picked).not.toHaveProperty('ui.home.storyHero');
    expect(JSON.stringify(picked).length).toBeLessThan(JSON.stringify(en).length * 0.6);
  });

  it('every listed namespace exists', () => {
    for (const ns of CLIENT_NAMESPACES) expect(en, ns).toHaveProperty(ns);
  });
});
