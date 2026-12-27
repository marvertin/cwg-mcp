/** Ostrá zkouška: spustí sestavený server přes stdio a zavolá nástroje nad skutečnou CWG Kolekcí. */
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const entry = process.argv[2] ?? 'dist/index.js';
const client = new Client({ name: 'cwg-mcp-smoke', version: '0' });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [entry] }));
try {
  const { tools } = await client.listTools();
  assert.equal(tools.length, 6);
  const call = async (name: string, args: Record<string, unknown>, expectError = false) => {
    const start = Date.now();
    const result = await client.callTool({ name, arguments: args });
    const first = (result.content as { type: string; text?: string }[])[0]?.text ?? '';
    console.log(`${name} ${Date.now() - start} ms, ${first.length} znaků: ${first.slice(0, 260)}\n`);
    assert.equal(result.isError ?? false, expectError, first);
    return expectError ? first : JSON.parse(first);
  };
  assert.equal((await call('get_cwg', { cat_no: 'cwg00045' })).items[0].id, 52);
  assert.ok((await call('search_cwg', { text: 'Plzeň', tags: ['Czech', 'Eventové'], limit: 3 })).total > 0);
  assert.equal((await call('search_cwg', { order: 'newest', official: true, limit: 2 })).items.length, 2);
  await call('get_cwg', { id: 859, include_owners: true });
  await call('list_tags', { category: 'type' });
  const collectors = await call('find_user', { name: 'team', limit: 100 });
  // Dvojici s malou nabídkou vybíráme za běhu, ať zkouška nezávisí na konkrétních lidech a nezatěžuje web.
  const [a, b] = collectors.items.filter((u: any) => !u.private && u.offered >= 5 && u.offered <= 300);
  assert.ok(a && b, 'nenašla se dvojice s malou nabídkou');
  const offers = await call('list_user_cwg', { user: a.name, list: 'offers', limit: 3 });
  assert.ok(offers.items[0].pieces >= 1);
  assert.ok((await call('list_user_cwg', { user: a.name, list: 'collection', limit: 1 })).total >= 0);
  const trade = await call('compare_trade', { user_a: a.name, user_b: b.name, limit: 3 });
  assert.equal(trade.directions[0].offers_total, offers.total);
  await call('list_user_cwg', { user: 'neexistuje_xyz_123', list: 'wants' }, true);
  await call('get_cwg', { id: 999999999 }, true);
  console.log('OK');
} finally {
  await client.close();
}
