import { existsSync, readFileSync, writeFileSync } from 'node:fs';
if (!existsSync('.env.hosted.local'))
  throw new Error('Create .env.hosted.local using the fields in docs/RENDER.md.');
process.loadEnvFile('.env.hosted.local');
const values = {};
for (const key of [
  'EXPO_PUBLIC_SUPABASE_URL',
  'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  'EXPO_PUBLIC_API_URL',
]) {
  const value = process.env[key]?.trim();
  if (!value || value.startsWith('copy-')) throw new Error(`Missing ${key}`);
  if (key.endsWith('_URL')) {
    const url = new URL(value);
    if (
      url.protocol !== 'https:' ||
      url.hostname === 'localhost' ||
      /^\d+\.\d+\.\d+\.\d+$/.test(url.hostname)
    )
      throw new Error(`${key} must be a public HTTPS hostname`);
  }
  values[key] = value;
}
const health = await fetch(`${values.EXPO_PUBLIC_API_URL.replace(/\/$/, '')}/health`);
if (!health.ok || (await health.json()).service !== 'LoopSocial')
  throw new Error('The Render API health check failed.');
const auth = await fetch(`${values.EXPO_PUBLIC_SUPABASE_URL.replace(/\/$/, '')}/auth/v1/health`, {
  headers: { apikey: values.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY },
});
if (!auth.ok) throw new Error('Hosted Supabase health check failed.');
const config = JSON.parse(readFileSync('eas.json', 'utf8'));
config.build.friends = {
  distribution: 'internal',
  autoIncrement: true,
  android: { buildType: 'apk' },
  env: { EXPO_PUBLIC_APP_NAME: 'LoopSocial', ...values },
};
writeFileSync('eas.json', `${JSON.stringify(config, null, 2)}\n`);
console.log('Hosted services passed health checks. The friends APK profile is ready.');
