'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const workspaces = ['client', 'server'];
const manifests = workspaces.map((workspace) => ({
  workspace,
  manifest: JSON.parse(fs.readFileSync(path.join(root, workspace, 'package.json'), 'utf8')),
}));
const specs = manifests.map(({ manifest }) => manifest.dependencies?.xlsx);
if (specs[0] !== specs[1]) {
  throw new Error('Client and server must use the same vendored xlsx tarball');
}
const match = /^file:\.\.\/vendor\/xlsx-(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)\.tgz$/.exec(specs[0] || '');
if (!match) {
  throw new Error('Both workspaces must depend on file:../vendor/xlsx-<version>.tgz');
}
const version = match[1];
const relativeTarball = `vendor/xlsx-${version}.tgz`;
const tarballPath = path.join(root, relativeTarball);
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
if (entry?.version !== version || entry?.resolved !== `file:${relativeTarball}` || entry?.integrity !== expectedIntegrity) {
  throw new Error('package-lock.json must pin the vendored xlsx version/path with matching SHA-512 integrity');
}
for (const { workspace } of manifests) {
  if (lock.packages?.[workspace]?.dependencies?.xlsx !== specs[0]) {
    throw new Error(`${workspace} lockfile dependency must match its vendored xlsx manifest`);
  }
}
const manifestAndLock = [
  ...workspaces.map((workspace) => fs.readFileSync(path.join(root, workspace, 'package.json'), 'utf8')),
  fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'),
].join('\n');
if (/cdn\.sheetjs\.com/i.test(manifestAndLock)) {
  throw new Error('A build manifest or lockfile still references cdn.sheetjs.com');
}
console.log(`Vendored SheetJS xlsx@${version} SHA-512 and lockfile integrity verified.`);
