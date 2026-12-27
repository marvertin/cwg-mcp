# cwg-mcp

Neoficiální MCP server pro [CWG Kolekci](https://www.cwg-kolekce.eu/). Zpřístupní Claudovi a dalším klientům MCP katalog CWG (a SWG, AWG, PWG…), sbírky a nabídky k výměně.

Server jen čte veřejná data, nepřihlašuje se a nic nemění. S provozovatelem CWG Kolekce není nijak spojený.

Sbírky a seznamy uživatelů se soukromým profilem server nezobrazuje, stejně jako web.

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

**Claude Desktop:** otevři soubor `cwg-mcp.mcpb` a potvrď instalaci. Node.js není potřeba instalovat.

**Claude Code** (potřebuje Node.js 20 nebo novější), po sestavení ze zdrojů:

```sh
claude mcp add --scope user cwg -- node /cesta/k/cwg-mcp/dist/index.js
```

## Vývoj

```sh
npm ci
npm run typecheck
npm test          # testy s falešným API
npm run build
npm run smoke     # ostrá zkouška nad skutečným webem, potřebuje internet
npm run bundle    # vytvoří cwg-mcp.mcpb
```

Server posílá na web nejvýš tři dotazy najednou. Dokumentace API: <https://www.cwg-kolekce.eu/api/v2/docs>.
