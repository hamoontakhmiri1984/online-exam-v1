'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const tarballPath = path.join(root, 'vendor', 'xlsx-0.20.3.tgz');
const expectedIntegrity = fs.readFileSync(`${tarballPath}.sha512`, 'utf8').trim();
if (!/^sha512-[A-Za-z0-9+/]+={0,2}$/.test(expectedIntegrity)) {
  throw new Error('Vendored xlsx checksum file must contain one SHA-512 SRI value');
}
const actualIntegrity = `sha512-${crypto.createHash('sha512').update(fs.readFileSync(tarballPath)).digest('base64')}`;
if (actualIntegrity !== expectedIntegrity) {
  throw new Error(`Vendored xlsx tarball SHA-512 mismatch. Expected ${expectedIntegrity}, received ${actualIntegrity}`);
}

const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
const entry = lock.packages?.['node_modules/xlsx'];
if (entry?.version !== '0.20.3' || entry?.resolved !== 'file:vendor/xlsx-0.20.3.tgz' || entry?.integrity !== expectedIntegrity) {
  throw new Error('package-lock.json must pin xlsx 0.20.3 to the verified local tarball with matching integrity');
}
for (const workspace of ['client', 'server']) {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, workspace, 'package.json'), 'utf8'));
  const lockSpec = lock.packages?.[workspace]?.dependencies?.xlsx;
  if (manifest.dependencies?.xlsx !== 'file:../vendor/xlsx-0.20.3.tgz' || lockSpec !== 'file:../vendor/xlsx-0.20.3.tgz') {
    throw new Error(`${workspace} must depend on the root vendored xlsx tarball`);
  }
}
const manifestAndLock = [
  fs.readFileSync(path.join(root, 'client', 'package.json'), 'utf8'),
  fs.readFileSync(path.join(root, 'server', 'package.json'), 'utf8'),
  fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'),
].join('\n');
if (/cdn\.sheetjs\.com/i.test(manifestAndLock)) {
  throw new Error('A build manifest or lockfile still references cdn.sheetjs.com');
}
console.log('Vendored SheetJS xlsx@0.20.3 SHA-512 and lockfile integrity verified.');
