const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const wranglerPath = path.join(root, 'wrangler.jsonc');
const baseConfig = JSON.parse(fs.readFileSync(wranglerPath, 'utf8'));

const d1Id = (process.env.CLOUDFLARE_D1_DATABASE_ID || '').trim();
const d1Name = (process.env.CLOUDFLARE_D1_DATABASE_NAME || 'sur-sangrah-db').trim();

let configArg = [];
let tempConfigPath = null;

if (d1Id) {
  baseConfig.d1_databases = [
    {
      binding: 'DB',
      database_name: d1Name,
      database_id: d1Id,
    },
  ];
  tempConfigPath = path.join(root, '.wrangler.deploy.jsonc');
  fs.writeFileSync(tempConfigPath, JSON.stringify(baseConfig, null, 2));
  configArg = ['-c', '.wrangler.deploy.jsonc'];
  console.log(`Deploying with D1 binding "DB" -> ${d1Name} (${d1Id.slice(0, 8)}...)`);
} else {
  console.log('Deploying without D1 binding (set CLOUDFLARE_D1_DATABASE_ID to enable Central D1 Cloud).');
}

const extraArgs = process.argv.slice(2);
const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const res = spawnSync(npxCmd, ['wrangler', 'deploy', ...configArg, ...extraArgs], {
  cwd: root,
  stdio: 'inherit',
  env: process.env,
});

if (tempConfigPath && fs.existsSync(tempConfigPath)) {
  fs.unlinkSync(tempConfigPath);
}

process.exit(res.status ?? 1);
