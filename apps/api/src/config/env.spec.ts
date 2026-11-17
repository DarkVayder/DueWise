import { loadEnv } from './env';

describe('loadEnv', () => {
  const base = { DATABASE_URL: 'postgresql://x', SUPABASE_URL: 'https://p.supabase.co/' };

  it('applies defaults and normalises values', () => {
    const env = loadEnv({
      ...base,
      CORS_ORIGINS: 'http://a.test, http://b.test,',
      SUPABASE_JWT_SECRET: '  ',
    });
    expect(env.PORT).toBe(4000);
    expect(env.SUPABASE_URL).toBe('https://p.supabase.co');
    expect(env.CORS_ORIGINS).toEqual(['http://a.test', 'http://b.test']);
    expect(env.SUPABASE_JWT_SECRET).toBeUndefined();
    expect(env.SUPABASE_JWT_AUDIENCE).toBe('authenticated');
  });

  it('fails fast with a readable message when required values are missing', () => {
    expect(() => loadEnv({})).toThrow(/DATABASE_URL[\s\S]*SUPABASE_URL/);
  });
});
