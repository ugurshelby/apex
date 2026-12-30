import { expect, it, vi } from 'vitest';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { pinnedFetch, safeFetch } from '@/lib/security/safeFetch';

const resolve = () => Promise.resolve(['93.184.216.34']);
const url = 'https://image.example/';
it.each(['file:///foo', 'https://a:b@example.org', 'http://example.org:8080', 'http://2130706433', 'http://0x08080808', 'http://[::1]'])('rejects %s', async target => {
  const fetch = vi.fn();
  await expect(safeFetch(target, {}, { resolve, fetch })).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();
});

it.each(['127.0.0.1','169.254.169.254','100.64.0.1','10.0.0.1','192.0.2.1','224.0.0.1','::ffff:808:808','64:ff9b::1','2002::1','2001:db8::1','fc00::1','fe80::1','ff02::1'])('blocks mixed DNS with %s', async ip => {
  const fetch = vi.fn();
  await expect(safeFetch(url, {}, { resolve: async () => [...await resolve(), ip], fetch })).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();
});

it('checks each redirect and strips private headers', async () => {
  const fetch = vi.fn((_url: URL, init: RequestInit) => {
    expect(init.redirect).toBe('manual');
    return Promise.resolve(Response.redirect('https://cdn.example/'));
  });
  await expect(safeFetch(url, { headers: { Authorization: 'fixture', Cookie: 'fixture', 'X-Key': 'fixture' } },
    { resolve, fetch, maxRedirects: 1 })).rejects.toThrow();
  expect(fetch).toHaveBeenCalledTimes(2);
  expect([...new Headers(fetch.mock.calls[1][1].headers).keys()]).toEqual([]);
});

it('checks the redirect destination before connecting', async () => {
  const fetch = vi.fn(() => Promise.resolve(Response.redirect('http://metadata.example/')));
  await expect(safeFetch(url, {}, { resolve: host => host === 'metadata.example' ? Promise.resolve(['169.254.169.254']) : resolve(), fetch })).rejects.toThrow();
  expect(fetch).toHaveBeenCalledOnce();
});

it('includes DNS in the timeout', async () => {
  await expect(safeFetch(url, {}, { resolve: () => new Promise(() => {}), timeoutMs: 10 })).rejects.toThrow(/timeout/i);
});

it('pins the validated address and preserves HEAD across a relative redirect', async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: '/photo' } }))
    .mockResolvedValueOnce(new Response(null, { status: 200 }));
  const result = await safeFetch(url, { method: 'HEAD' }, { resolve, fetch });
  expect(result.ok).toBe(true);
  expect(fetch).toHaveBeenLastCalledWith(new URL('/photo', url), expect.objectContaining({
    method: 'HEAD', redirect: 'manual',
  }), '93.184.216.34');
});

it('leaves no unhandled rejection behind when a refused address outlives its timeout', async () => {
  const unhandled = vi.fn();
  process.on('unhandledRejection', unhandled);
  try {
    await expect(safeFetch('http://[::1]/a.png', {}, { timeoutMs: 20 })).rejects.toThrow('Non-public');
    await new Promise(resolve => setTimeout(resolve, 80));
    expect(unhandled).not.toHaveBeenCalled();
  } finally {
    process.off('unhandledRejection', unhandled);
  }
});

it('rejects a status the Response class refuses instead of crashing the process', async () => {
  const server = createServer((_req, res) => { res.writeHead(999).end(); });
  await new Promise<void>(done => { server.listen(0, '127.0.0.1', done); });
  try {
    const { port } = server.address() as AddressInfo;
    const target = new URL(`http://image.example:${String(port)}/`);
    await expect(pinnedFetch(target, { method: 'GET' }, '127.0.0.1')).rejects.toThrow(RangeError);
  } finally {
    server.close();
  }
});
