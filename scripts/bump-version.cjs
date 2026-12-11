#!/usr/bin/env node
/**
 * Synchronized version & native build-number manager for Sur Sangrah.
 * Usage:
 *   node scripts/bump-version.cjs patch    -> bumps 1.1.0 -> 1.1.1, build + 1
 *   node scripts/bump-version.cjs minor    -> bumps 1.1.0 -> 1.2.0, build + 1
 *   node scripts/bump-version.cjs major    -> bumps 1.1.0 -> 2.0.0, build + 1
 *   node scripts/bump-version.cjs 1.2.5    -> sets exact version 1.2.5, build + 1
 */
const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const pkgPath = path.join(rootDir, 'package.json');
const appPath = path.join(rootDir, 'app.json');

const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const app = JSON.parse(fs.readFileSync(appPath, 'utf8'));

const current = String(app.expo?.version || pkg.version || '1.0.0').trim();
const [majStr = '1', minStr = '0', patStr = '0'] = current.split('.');
let major = Number.parseInt(majStr, 10) || 1;
let minor = Number.parseInt(minStr, 10) || 0;
let patch = Number.parseInt(patStr, 10) || 0;

const arg = (process.argv[2] || 'patch').trim();
let nextVersion = current;
if (arg === 'major') {
  nextVersion = `${major + 1}.0.0`;
} else if (arg === 'minor') {
  nextVersion = `${major}.${minor + 1}.0`;
} else if (arg === 'patch') {
  nextVersion = `${major}.${minor}.${patch + 1}`;
} else if (/^\d+\.\d+\.\d+$/.test(arg)) {
  nextVersion = arg;
} else {
  console.error(`Invalid argument "${arg}". Use major, minor, patch, or X.Y.Z.`);
  process.exit(1);
}

const currentBuild = Number(
  app.expo?.android?.versionCode || app.expo?.ios?.buildNumber || 1
);
const nextBuild = currentBuild + 1;

pkg.version = nextVersion;
app.expo.version = nextVersion;
app.expo.ios = app.expo.ios || {};
app.expo.ios.buildNumber = String(nextBuild);
app.expo.android = app.expo.android || {};
app.expo.android.versionCode = nextBuild;

fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
fs.writeFileSync(appPath, `${JSON.stringify(app, null, 2)}\n`, 'utf8');

console.log(`Updated Sur Sangrah to v${nextVersion} (Build #${nextBuild}) in package.json & app.json.`);
console.log(`To build & publish Android APK + iOS IPA: git tag v${nextVersion} && git push origin v${nextVersion}`);
