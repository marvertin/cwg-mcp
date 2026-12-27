#!/usr/bin/env node
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { CwgApi } from './api.ts';
import { createServer } from './server.ts';

// Jeden klient pro všechny instance serveru: sdílí omezení souběhu i zapamatované štítky.
const api = new CwgApi();
// Standardní výstup patří protokolu, hlášení smí jen na chybový.
serveStdio(() => createServer(api), { onerror: e => console.error(e) });
