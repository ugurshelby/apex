import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Next leaves the packages on its own list out of the bundle and loads them with
 * require() at runtime. Vercel's functions cannot require() an ES module, while
 * local Node 24 can, so such a package passes every other check and then fails
 * in production (sync-news, jsdom 27). Loading them with the feature off shows it here.
 */
const list = readFileSync('node_modules/next/dist/lib/server-external-packages.jsonc', 'utf8');
// The list is JSON with comment lines and a trailing comma.
const external = JSON.parse(list.replace(/^\s*\/\/.*$/gm, '').replace(/,(\s*\])/g, '$1')) as string[];
const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { dependencies: Record<string, string> };
const used = Object.keys(pkg.dependencies).filter((name) => external.includes(name));

describe('packages Next loads with require() at runtime', () => {
  it('finds the list', () => {
    expect(external).toContain('jsdom');
    expect(used).toContain('sharp');
  });

  it.each(used)('%s loads without require(esm)', (name) => {
    const run = () =>
      execFileSync(process.execPath, ['--no-experimental-require-module', '-e', `require(${JSON.stringify(name)})`], {
        stdio: 'pipe',
      });
    expect(run).not.toThrow();
  }, 30_000);
});
