import { assertResolvesPublic, checkUrl, isPublicIp } from './url-safety';

describe('checkUrl', () => {
  it.each([
    'https://example.com/about',
    'http://news.example.org/a?b=1',
    'https://8.8.8.8/',
    'https://[2606:4700:4700::1111]/',
    'https://shop.example:8443/p',
  ])('accepts public URL %s', (url) => {
    expect(checkUrl(url).ok).toBe(true);
  });

  it.each([
    ['ftp://example.com/file', 'scheme'],
    ['javascript:alert(1)', 'scheme'],
    ['file:///etc/passwd', 'scheme'],
    ['https://user:pass@example.com/', 'credentials'],
    ['http://localhost:3000/', 'localhost'],
    ['http://api.localhost/', 'localhost suffix'],
    ['http://intranet/', 'single-label host'],
    ['http://printer.local/', '.local'],
    ['http://metadata.google.internal/computeMetadata/v1/', 'metadata host'],
    ['http://127.0.0.1/', 'loopback'],
    ['http://127.1/', 'short loopback'],
    ['http://2130706433/', 'decimal loopback'],
    ['http://0x7f000001/', 'hex loopback'],
    ['http://0177.0.0.1/', 'octal loopback'],
    ['http://10.1.2.3/', 'private 10/8'],
    ['http://172.20.0.1/', 'private 172.16/12'],
    ['http://192.168.1.1/', 'private 192.168/16'],
    ['http://169.254.169.254/latest/meta-data/', 'cloud metadata'],
    ['http://100.64.0.1/', 'CGNAT'],
    ['http://0.0.0.0/', 'unspecified'],
    ['http://[::1]/', 'IPv6 loopback'],
    ['http://[::ffff:127.0.0.1]/', 'IPv4-mapped loopback'],
    ['http://[::ffff:a9fe:a9fe]/', 'IPv4-mapped metadata'],
    ['http://[fd00::1]/', 'IPv6 ULA'],
    ['http://[fe80::1]/', 'IPv6 link-local'],
    ['https://example.com:22/', 'unusual port'],
    ['not a url', 'garbage'],
  ])('rejects %s (%s)', (url) => {
    expect(checkUrl(url).ok).toBe(false);
  });

  it('rejects overly long URLs', () => {
    expect(checkUrl(`https://example.com/${'a'.repeat(3000)}`).ok).toBe(false);
  });
});

describe('isPublicIp', () => {
  it('classifies addresses', () => {
    expect(isPublicIp('1.1.1.1')).toBe(true);
    expect(isPublicIp('192.0.2.1')).toBe(false);
    expect(isPublicIp('2001:db8::1')).toBe(false);
    expect(isPublicIp('2002:7f00:0001::1')).toBe(false); // 6to4 wrapping 127.0.0.1
    expect(isPublicIp('64:ff9b::a00:1')).toBe(false); // NAT64 wrapping 10.0.0.1
    expect(isPublicIp('2a00:1450:4001::200e')).toBe(true);
  });
});

describe('assertResolvesPublic (DNS rebinding protection)', () => {
  const resolver = (map: Record<string, string[]>) => async (host: string) => {
    const result = map[host];
    if (!result) throw new Error('ENOTFOUND');
    return result;
  };

  it('accepts hosts that resolve only to public addresses', async () => {
    const check = await assertResolvesPublic(
      'https://good.example/',
      resolver({ 'good.example': ['93.184.215.14', '2606:2800:21f:cb07:6820:80da:af6b:8b2c'] }),
    );
    expect(check.ok).toBe(true);
  });

  it('rejects a public name that resolves to a private address', async () => {
    const check = await assertResolvesPublic(
      'https://rebind.example/',
      resolver({ 'rebind.example': ['93.184.215.14', '10.0.0.7'] }),
    );
    expect(check).toEqual({ ok: false, reason: expect.stringMatching(/private/) });
  });

  it('rejects unresolvable hosts', async () => {
    expect((await assertResolvesPublic('https://missing.example/', resolver({}))).ok).toBe(false);
  });

  it('applies syntax checks before resolving', async () => {
    const resolve = jest.fn();
    expect((await assertResolvesPublic('http://127.0.0.1/', resolve)).ok).toBe(false);
    expect(resolve).not.toHaveBeenCalled();
  });
});
