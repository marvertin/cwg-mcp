/** Sestaví balíček cwg-mcp.mcpb pro Claude Desktop: jen dist a běhové závislosti. */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync } from 'node:fs';

const version = (file: string) => JSON.parse(readFileSync(file, 'utf8')).version;
const { VERSION } = await import('../src/version.ts');
if (version('package.json') !== VERSION || version('manifest.json') !== VERSION) {
  throw new Error('Verze v package.json, manifest.json a src/version.ts se liší.');
}
const stage = 'build/mcpb';
rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
for (const f of ['dist', 'manifest.json', 'package.json', 'package-lock.json', 'README.md', 'LICENSE']) cpSync(f, `${stage}/${f}`, { recursive: true });
execFileSync('npm', ['ci', '--omit=dev', '--ignore-scripts', '--silent'], { cwd: stage, stdio: 'inherit' });
execFileSync('npx', ['mcpb', 'pack', stage, 'cwg-mcp.mcpb'], { stdio: 'inherit' });
