import { createRequire } from 'node:module';
import { isIP } from 'node:net';

const require = createRequire(import.meta.url);
const { loadEnvConfig } = require(require.resolve('@next/env', { paths: [require.resolve('next/package.json')] }));
loadEnvConfig(process.cwd(), false);

const required = [
  'NEXT_PUBLIC_API_URL',
  'NEXT_PUBLIC_FIREBASE_API_KEY',
  'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN',
  'NEXT_PUBLIC_FIREBASE_PROJECT_ID',
  'NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET',
  'NEXT_PUBLIC_FIREBASE_APP_ID',
];
const errors = required.filter(name => !process.env[name]?.trim()).map(name => name + ' is required.');
function isLocalAddress(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return true;
  if (isIP(host) === 4) {
    const [a, b] = host.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127);
  }
  return isIP(host) === 6 && (host === '::' || host === '::1' || /^f[cd]/.test(host) || /^fe[89ab]/.test(host) || host.startsWith('::ffff:'));
}
try {
  const url = new URL(process.env.NEXT_PUBLIC_API_URL || '');
  if (url.protocol !== 'https:' || url.username || url.password ||
      isLocalAddress(url.hostname) ||
      url.search || url.hash) throw new Error();
} catch {
  errors.push('NEXT_PUBLIC_API_URL must be a public HTTPS API URL.');
}
if (errors.length) {
  console.error('Production configuration failed:\n' + errors.join('\n'));
  process.exit(1);
}
console.log('Production frontend configuration validated.');
