import { lookup } from 'node:dns/promises';
import { request as http, type IncomingMessage } from 'node:http';
import { request as https } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { Readable } from 'node:stream';

const blocked = new BlockList();
for (const cidr of [
  '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8',
  '169.254.0.0/16', '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24',
  '192.88.99.0/24', '192.168.0.0/16', '198.18.0.0/15', '198.51.100.0/24',
  '203.0.113.0/24', '224.0.0.0/3', '168.63.129.16/32',
  '192.31.196.0/24', '192.52.193.0/24', '192.175.48.0/24',
]) {
  const [address, prefix] = cidr.split('/');
  blocked.addSubnet(address, Number(prefix));
}

const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
blocked.addSubnet('2001::', 23, 'ipv6');
blocked.addSubnet('2001:db8::', 32, 'ipv6');
blocked.addSubnet('2002::', 16, 'ipv6');
blocked.addSubnet('3fff::', 20, 'ipv6');

function isPublic(address: string) {
  if (isIP(address) === 4) return !blocked.check(address);
  if (isIP(address) !== 6 || address.includes('%')) return false;
  // Only ordinary global unicast. Excludes mapped, NAT64 and local addresses.
  return globalV6.check(address, 'ipv6') && !blocked.check(address, 'ipv6');
}

async function resolveHost(host: string) {
  // Serverless hosts often have no IPv6 route, and only one address is dialled: try IPv4 first.
  return (await lookup(host, { all: true, order: 'ipv4first' })).map(row => row.address);
}

type ProbeInit = Pick<RequestInit, 'headers' | 'method' | 'signal' | 'redirect'>;
type Transport = (url: URL, init: ProbeInit, address: string) => Promise<Response>;

function toResponse(res: IncomingMessage, method: string | undefined): Response {
  const headers = new Headers();
  for (let i = 0; i < res.rawHeaders.length; i += 2) {
    const [key, value] = res.rawHeaders.slice(i, i + 2);
    headers.append(key, value);
  }
  const status = res.statusCode ?? 502;
  const empty = method === 'HEAD' || [204, 205, 304].includes(status);
  const response = new Response(
    empty ? null : Readable.toWeb(res) as ReadableStream<Uint8Array>,
    { headers, status },
  );
  if (empty) res.resume();
  return response;
}

// A fresh socket and a pinned lookup preserve the original Host and TLS name
// without a second DNS query. Only GET/HEAD image probes are supported.
export const pinnedFetch: Transport = (url, init, address) => new Promise((resolve, reject) => {
  const request = url.protocol === 'https:' ? https : http;
  const req = request(url, {
    agent: false,
    family: isIP(address),
    lookup: (_host, options, done) => {
      if (options.all) done(null, [{ address, family: isIP(address) }]);
      else done(null, address, isIP(address));
    },
    method: init.method,
    signal: init.signal ?? undefined,
    headers: Object.fromEntries(new Headers(init.headers)),
  }, res => {
    // A throw in this callback would be uncaught and end the whole process:
    // Response rejects statuses such as 999, Headers rejects malformed names.
    try {
      resolve(toResponse(res, init.method));
    } catch (error) {
      res.destroy();
      reject(error instanceof Error ? error : new Error('Invalid response'));
    }
  });
  req.on('error', reject);
  req.end();
});

interface Options {
  maxRedirects?: number;
  timeoutMs?: number;
  resolve?: typeof resolveHost;
  fetch?: Transport;
}

function checkedUrl(raw: string, base?: URL) {
  const url = new URL(raw, base);
  // WHATWG URL silently converts decimal, hex and octal spellings to IPv4.
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password ||
      url.port || isIP(url.hostname) === 4) {
    throw new Error('Disallowed image URL');
  }
  return url;
}

export async function safeFetch(input: string | URL, init: ProbeInit = {}, {
  maxRedirects = 4, timeoutMs = 5000, resolve = resolveHost, fetch = pinnedFetch,
}: Options = {}): Promise<Response> {
  if (!Number.isSafeInteger(maxRedirects) || maxRedirects < 0) throw new RangeError('Invalid redirect limit');
  const method = init.method?.toUpperCase() ?? 'GET';
  if (method !== 'HEAD' && method !== 'GET') throw new Error('Invalid probe method');
  const deadline = AbortSignal.timeout(timeoutMs);
  const signal = init.signal ? AbortSignal.any([deadline, init.signal]) : deadline;
  const aborted = new Promise<never>((_, reject) => {
    signal.addEventListener('abort', () => { reject(signal.reason instanceof Error ? signal.reason : new Error('Aborted')); }, { once: true });
  });
  // A refused address returns before any race listens, so the later timeout must not surface as unhandled.
  aborted.catch(() => undefined);
  let url = checkedUrl(String(input));
  const headers = new Headers(init.headers);
  headers.delete('host');
  for (let hop = 0; ; hop++) {
    signal.throwIfAborted();
    const host = url.hostname.replace(/^\[|\]$/g, '');
    const addresses = isIP(host) ? [host] : await Promise.race([resolve(host), aborted]);
    if (!addresses.length || !addresses.every(isPublic)) throw new Error('Non-public destination');
    signal.throwIfAborted();
    const response = await Promise.race([
      fetch(url, { method, signal, redirect: 'manual', headers: new Headers(headers) }, addresses[0]),
      aborted,
    ]);
    const location = response.headers.get('location');
    if (!location || ![301, 302, 303, 307, 308].includes(response.status)) return response;
    await response.body?.cancel();
    if (hop >= maxRedirects) throw new Error('Too many redirects');
    const next = checkedUrl(location, url);
    if (next.origin !== url.origin) {
      for (const key of [...headers.keys()]) {
        if (!['accept', 'range', 'user-agent'].includes(key)) headers.delete(key);
      }
    }
    url = next;
  }
}
