# cwg-mcp

[![CI](https://github.com/marvertin/cwg-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/marvertin/cwg-mcp/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/marvertin/cwg-mcp)](https://github.com/marvertin/cwg-mcp/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Neoficiální MCP server pro [CWG Kolekci](https://www.cwg-kolekce.eu/). Zpřístupní Claudovi a dalším klientům MCP katalog CWG (a SWG, AWG, PWG…), sbírky a nabídky k výměně.

Server jen čte veřejná data, nepřihlašuje se a nic nemění. S provozovatelem CWG Kolekce není nijak spojený.

Sbírky a seznamy uživatelů se soukromým profilem server nezobrazuje, stejně jako web.

<!-- mcp-name: io.github.marvertin/cwg-mcp -->

## Na co se můžeš ptát

- „Najdi eventová CWG z Plzně.“
- „Kdo nabízí cwg00045?“
- „Má uživatel X ve sbírce něco od Y?“
- „Co si můžeme vyměnit s uživatelem Z? V CWG Kolekci jsem W.“

## Nástroje

| Nástroj | Co dělá |
|---|---|
| `search_cwg` | hledá v katalogu podle názvu, štítků, zadavatele a data zveřejnění |
| `get_cwg` | detail podle id nebo katalogového čísla, kdo ho nabízí, na vyžádání kdo ho má |
| `list_user_cwg` | sbírka, nabídka, sháněná a nechtěná CWG uživatele |
| `find_user` | najde sběratele podle části jména |
| `compare_trade` | co si dva sběratelé mohou navzájem vyměnit |
| `list_tags` | štítky katalogu (země, původ, typ) |

## Instalace

### Claude Desktop

1. Stáhni `cwg-mcp.mcpb` z [posledního vydání](https://github.com/marvertin/cwg-mcp/releases/latest).
2. Otevři stažený soubor (nebo ho přetáhni do okna Claude Desktop) a potvrď instalaci.

Node.js instalovat nemusíš, Claude Desktop ho má v sobě.

### Claude Code a další klienti MCP

Potřebuješ Node.js 20 nebo novější. Server sestav ze zdrojů:

```sh
git clone https://github.com/marvertin/cwg-mcp.git
cd cwg-mcp
npm ci
npm run build
```

a přidej ho do klienta. V Claude Code:

```sh
claude mcp add --scope user cwg -- node /cesta/k/cwg-mcp/dist/index.js
```

Jiní klienti MCP potřebují stejný příkaz, `node /cesta/k/cwg-mcp/dist/index.js`, s přenosem stdio. Například v konfiguraci ve formátu JSON:

```json
{
  "mcpServers": {
    "cwg": { "command": "node", "args": ["/cesta/k/cwg-mcp/dist/index.js"] }
  }
}
```

## Vývoj

Testy a skripty spouštějí TypeScript přímo, pro vývoj proto potřebuješ Node.js 24 nebo novější. Sestavený server běží i na Node.js 20.

```sh
npm ci
npm run typecheck
npm test          # testy s falešným API, bez internetu
npm run build
npm run smoke     # ostrá zkouška nad skutečným webem, potřebuje internet
npm run bundle    # vytvoří cwg-mcp.mcpb
```

Server posílá na web nejvýš tři dotazy najednou. Dokumentace API: <https://www.cwg-kolekce.eu/api/v2/docs>.

Každý push a pull request do `main` projde v GitHub Actions typovou kontrolou, testy a sestavením.

### Vydání nové verze

1. Zvyš verzi ve všech třech místech: `package.json`, `manifest.json` a `VERSION` v `src/server.ts`. Sestavení balíčku jinak skončí chybou.
2. Commitni a pushni změnu do `main`.
3. Vytvoř a pushni tag se stejnou verzí:

   ```sh
   git tag v0.2.0
   git push origin v0.2.0
   ```

Workflow `Release` pak sestaví `cwg-mcp.mcpb`, vytvoří GitHub Release s balíčkem a zveřejní novou verzi v [registru MCP serverů](https://registry.modelcontextprotocol.io/) jako `io.github.marvertin/cwg-mcp`.

## Licence

[MIT](LICENSE)
