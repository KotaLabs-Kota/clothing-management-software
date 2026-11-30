import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = path.join(root, 'artifacts', 'measurement-worker');
const result = spawnSync(
  process.execPath,
  [
    path.join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js'),
    'deploy',
    '--dry-run',
    '--config',
    path.join(root, 'workers/measurements/wrangler.toml'),
    '--outdir',
    out,
  ],
  { cwd: root, stdio: 'inherit', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } },
);
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status || 1);
const source = readFileSync(path.join(out, 'entry.js'), 'utf8').replace(
  /^\/\/# sourceMappingURL=.*$/gm,
  '',
);
const target = path.join(root, 'artifacts', 'kotalabs-measurements-worker.js');
writeFileSync(
  target,
  '// Prepared Cloudflare module Worker. Contains no credentials. Replace the complete Hello World code with this file.\n' +
    source,
);
console.log(
  `\nDashboard-ready Worker: ${target}\nNo Worker was deployed. Set its R2 binding and variables/secrets in Cloudflare before use.`,
);
