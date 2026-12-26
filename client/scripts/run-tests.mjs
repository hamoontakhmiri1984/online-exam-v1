import { build } from 'esbuild';
import { readdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const testsDir = path.join(root, 'tests');
const outDir = path.join(root, '.test-dist');
const names = readdirSync(testsDir).filter((file) => file.endsWith('.test.ts'));
if (names.length === 0) {
  console.error('هیچ فایل تستی در client/tests پیدا نشد');
  process.exit(1);
}
const componentNames = names.filter((file) => file.endsWith('.component.test.ts'));
const logicNames = names.filter((file) => !file.endsWith('.component.test.ts'));

function componentMocksPlugin() {
  const normalize = (file) => path.resolve(file).replace(/\.(?:tsx?|jsx?)$/, '');
  const authMockPath = path.join(testsDir, 'mocks', 'authApi.mock.ts');
  const modules = new Map([
    [normalize(path.join(root, 'src', 'lib', 'apiClient')), 'export class ApiError extends Error {}'],
    [normalize(path.join(root, 'src', 'components', 'AppLayout', 'AppLayout')),
      "import { createElement, type ReactNode } from 'react';\nexport default function MockAppLayout({ title, children }: { title: string; children: ReactNode }) { return createElement('main', null, createElement('h1', null, title), children); }"],
    [normalize(path.join(root, 'src', 'components', 'GoogleAccess', 'GoogleAccess')),
      'export default function MockGoogleAccess() { return null; }'],
    [normalize(path.join(root, 'src', 'components', 'Modal', 'Modal')),
      "import { createElement, type ReactNode } from 'react';\ntype Props = { isOpen: boolean; label?: string; children: ReactNode };\nexport default function MockModal({ isOpen, label = 'پنجرهٔ گفتگو', children }: Props) { return isOpen ? createElement('div', { role: 'dialog', 'aria-modal': 'true', 'aria-label': label }, children) : null; }"],
    [normalize(path.join(root, 'src', 'components', 'CategorySelect', 'CategorySelect')),
      "import { createElement, type ChangeEvent } from 'react';\ntype Props = { value: string; onChange: (value: string) => void; label?: string; invalid?: boolean; errorId?: string };\nexport default function MockCategorySelect({ value, onChange, label = 'دسته‌بندی', invalid = false, errorId }: Props) { return createElement('label', null, label, createElement('select', { 'aria-label': label, 'aria-invalid': invalid, 'aria-describedby': invalid ? errorId : undefined, value, onChange: (event: ChangeEvent<HTMLSelectElement>) => onChange(event.target.value) }, createElement('option', { value: '' }, 'انتخاب کنید'), createElement('option', { value: 'عمومی' }, 'عمومی'))); }"],
    [normalize(path.join(root, 'src', 'components', 'PersianDatePicker', 'PersianDatePicker')),
      "import { createElement } from 'react';\ntype Props = { value: string; onChange: (value: string) => void };\nexport default function MockPersianDatePicker({ value, onChange }: Props) { return createElement('button', { type: 'button', 'aria-label': 'انتخاب تاریخ', onClick: () => onChange('2026-12-20') }, value || 'انتخاب تاریخ'); }"],
    [normalize(path.join(root, 'src', 'components', 'TimePicker', 'TimePicker')),
      "import { createElement, type ChangeEvent } from 'react';\ntype Props = { value: string; onChange: (value: string) => void; invalid?: boolean };\nexport default function MockTimePicker({ value, onChange, invalid = false }: Props) { return createElement('input', { type: 'text', 'aria-label': 'ساعت برگزاری به صورت HH:mm', 'aria-invalid': invalid, value, onChange: (event: ChangeEvent<HTMLInputElement>) => onChange(event.target.value) }); }"],
    [normalize(path.join(root, 'src', 'hooks', 'useExamFormModal')), 'export const DURATION_PRESETS = [10, 15, 30, 60];'],
  ]);
  return {
    name: 'component-test-module-mocks',
    setup(buildApi) {
      buildApi.onResolve({ filter: /.*/ }, (args) => {
        const resolved = normalize(path.resolve(args.resolveDir, args.path));
        if (resolved === normalize(path.join(root, 'src', 'api', 'authApi'))) return { path: authMockPath };
        if (modules.has(resolved)) return { path: resolved, namespace: 'component-test-mock' };
        return null;
      });
      buildApi.onLoad({ filter: /.*/, namespace: 'component-test-mock' }, (args) => ({
        contents: modules.get(args.path), loader: 'ts', resolveDir: root,
      }));
    },
  };
}

async function runGroup(files, componentTests = false) {
  if (files.length === 0) return 0;
  await build({
    entryPoints: files.map((file) => path.join(testsDir, file)),
    outdir: outDir,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outExtension: { '.js': '.cjs' },
    logLevel: 'error',
    jsx: 'automatic',
    define: { 'import.meta.env': '{}' },
    ...(componentTests ? {
      plugins: [componentMocksPlugin()],
      external: ['react', 'react/*', 'react-dom', 'react-dom/*', '@testing-library/react', 'happy-dom'],
    } : {}),
  });
  const filesToRun = files.map((file) => path.join(outDir, file.replace(/\.ts$/, '.cjs')));
  return spawnSync(process.execPath, ['--test', ...filesToRun], { stdio: 'inherit' }).status ?? 1;
}

rmSync(outDir, { recursive: true, force: true });
let status = 0;
try {
  status = await runGroup(logicNames);
  if (status === 0) status = await runGroup(componentNames, true);
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
process.exit(status);