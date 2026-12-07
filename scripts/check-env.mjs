import { existsSync } from 'node:fs';
if (existsSync('.env')) process.loadEnvFile('.env');
const required = ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY'];
const missing = required.filter((key) => !process.env[key] || process.env[key].includes('copy-'));
if (missing.length) {
  console.error(
    `Missing configuration: ${missing.join(', ')}. Copy .env.example to .env and follow README.md.`,
  );
  process.exitCode = 1;
} else {
  const response = await fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/auth/v1/health`, {
    headers: { apikey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY },
  }).catch(() => null);
  if (!response?.ok) {
    console.error(
      'Supabase Auth is unreachable. Check the URL, key, network and local Docker services.',
    );
    process.exitCode = 1;
  } else console.log('Supabase Auth is reachable. No credentials were printed.');
}
