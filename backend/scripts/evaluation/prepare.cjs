// Run from backend. Never print configuration values or change the local .env.
require('dotenv/config');
const { spawnSync } = require('node:child_process');
const { ConnectionString } = require('mongodb-connection-string-url');
const env = process.env;
const mode = process.argv[2] || 'check';
if (!['check', 'seed'].includes(mode)) throw Error('Choose check or seed');
function run(command) {
  const result = spawnSync(
    process.execPath,
    [__dirname + '/run.cjs', command, '2026-12-15'],
    { stdio: 'inherit' },
  );
  if (result.status !== 0) process.exit(1);
}
run('check');
let ok = true;
function check(name, pass) {
  console.log(pass ? 'OK' : 'Check', name);
  if (!pass) ok = false;
}
let db;
try {
  db = new ConnectionString(env.MONGODB_URI).pathname;
} catch {}
check('MONGODB_URI targets /sp1_evaluation', db === '/sp1_evaluation');
check(
  'STRIPE_SECRET_KEY test mode',
  /^sk_test_.+/.test(env.STRIPE_SECRET_KEY || ''),
);
check('PLATFORM_CURRENCY is EGP', env.PLATFORM_CURRENCY === 'EGP');
check('FXRATES_API_KEY configured', !!env.FXRATES_API_KEY);
check('JWT_SECRET configured', !!env.JWT_SECRET);
if (!ok) {
  console.error('Fix backend/.env first. No connection attempted.');
  process.exit(1);
}
if (mode === 'seed') {
  run('seed');
  console.log(
    'Seed committed. If verification or FX fails, rerun just that command.',
  );
  run('verify');
  run('fx');
}
