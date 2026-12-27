import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { createServer } from '../src/server.ts';
import { fake } from './fake.ts';

async function connect() {
  const f = fake({ Alfa: { offered: [1, 2, 3], collected: [4] }, Beta: { offered: [4, 5] } });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '0' });
  await createServer(f.api).connect(serverSide);
  await client.connect(clientSide);
  const call = async (name: string, args: Record<string, unknown>) => {
    const result = await client.callTool({ name, arguments: args });
    return { isError: result.isError ?? false, text: (result.content as { text: string }[])[0]!.text };
  };
  return { client, call, ...f };
}

test('nástroje souhlasí s manifestem i README a jsou jen pro čtení', async () => {
  const { client } = await connect();
  const { tools } = await client.listTools();
  const names = tools.map(t => t.name).sort();
  const manifest = JSON.parse(readFileSync('manifest.json', 'utf8'));
  assert.deepEqual(manifest.tools.map((t: { name: string }) => t.name).sort(), names);
  const readme = [...readFileSync('README.md', 'utf8').matchAll(/^\| `(\w+)` \|/gm)].map(m => m[1]).sort();
  assert.deepEqual(readme, names);
  for (const t of tools) assert.equal(t.annotations?.readOnlyHint, true, t.name);
  await client.close();
});

test('každý nástroj přes protokol vrátí platný JSON', async () => {
  const { client, call } = await connect();
  for (const [name, args] of Object.entries({
    search_cwg: { text: 'x', tags: ['Czech'] },
    get_cwg: { id: 1, include_owners: true },
    list_user_cwg: { user: 'Alfa', list: 'offers' },
    find_user: { name: 'alf' },
    compare_trade: { user_a: 'Alfa', user_b: 'Beta', limit: 2 },
    list_tags: {},
  })) {
    const { isError, text } = await call(name, args);
    assert.equal(isError, false, `${name}: ${text}`);
    assert.equal(typeof JSON.parse(text), 'object');
  }
  await client.close();
});

test('chyby přes protokol: srozumitelná hláška a isError, neplatný vstup se na web nedostane', async () => {
  const { client, call, queries } = await connect();
  assert.deepEqual(await call('get_cwg', {}), { isError: true, text: 'Zadej právě jedno z id a cat_no.' });
  assert.match((await call('list_user_cwg', { user: 'Alf', list: 'offers' })).text, /Podobná jména/);
  const invalid = await call('search_cwg', { limit: 1000 }).catch(() => ({ isError: true }));
  assert.equal(invalid.isError, true);
  assert.equal(queries.length, 0);
  await client.close();
});

test('jméno pro registr MCP souhlasí v package.json, server.json i README', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  const server = JSON.parse(readFileSync('server.json', 'utf8'));
  assert.equal(pkg.mcpName, server.name);
  assert.equal(server.packages.find((p: { registryType: string }) => p.registryType === 'npm').identifier, pkg.name);
  assert.ok(readFileSync('README.md', 'utf8').includes(`mcp-name: ${server.name}`));
});
