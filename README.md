# cwg-mcp

[![CI](https://github.com/marvertin/cwg-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/marvertin/cwg-mcp/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/marvertin/cwg-mcp)](https://github.com/marvertin/cwg-mcp/releases/latest)
[![npm](https://img.shields.io/npm/v/cwg-mcp)](https://www.npmjs.com/package/cwg-mcp)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Neoficiální MCP server pro [CWG Kolekci](https://www.cwg-kolekce.eu/). Zpřístupní AI asistentům katalog CWG (a SWG, AWG, PWG…), sbírky a nabídky k výměně. Funguje v klientech, které umějí spustit místní server MCP, například v Claude nebo Codexu.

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

**Server musíš do své AI aplikace jednou přidat.** Sama ho nenajde a bez něj se bude snažit hledat na webu. Vyber si podle toho, co používáš:

- Claude Desktop: [otevři stažený soubor](#claude-desktop)
- ChatGPT na počítači: [jeden příkaz v terminálu](#chatgpt-na-počítači)
- Claude Code, Codex a další: [jeden příkaz](#claude-code-codex-a-další-klienti-mcp)
- chat na webu nebo v mobilu: nefunguje, server běží na tvém počítači

Claude Code a Codex to zvládnou i samy, stačí jim napsat:

> Přidej mi MCP server cwg podle návodu na https://github.com/marvertin/cwg-mcp

Po přidání aplikaci restartuj, založ nový chat a zkus: „Pomocí nástroje cwg zjisti, kdo nabízí cwg00045.“

### Claude Desktop

1. Stáhni `cwg-mcp.mcpb` z [posledního vydání](https://github.com/marvertin/cwg-mcp/releases/latest).
2. Otevři stažený soubor (nebo ho přetáhni do okna Claude Desktop) a potvrď instalaci.

Node.js instalovat nemusíš, Claude Desktop ho má v sobě. Na novou verzi přejdeš stejně: stáhni a otevři nový `cwg-mcp.mcpb`.

### ChatGPT na počítači

Vyzkoušeno na Macu s aplikací ChatGPT, která obsahuje Codex. Potřebuješ [Node.js](https://nodejs.org/) 20.3 nebo novější.

1. V terminálu spusť:

   ```sh
   N=$(dirname "$(which npx)")
   /Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex mcp add cwg --env PATH="$N:/usr/bin:/bin" -- "$N/npx" -y cwg-mcp
   ```

2. Aplikaci úplně ukonči (Cmd+Q) a znovu otevři.
3. Založ nový chat.

Když ChatGPT místo toho žádá o přístup k webu v prohlížeči, server nevidí. Zkontroluj, že příkaz prošel a že jsi aplikaci opravdu ukončil(a).

### Claude Code, Codex a další klienti MCP

Potřebuješ [Node.js](https://nodejs.org/) 20.3 nebo novější. Server se stáhne z npm sám při prvním spuštění.

Claude Code:

```sh
claude mcp add --scope user cwg -- npx -y cwg-mcp
```

Codex:

```sh
codex mcp add cwg -- npx -y cwg-mcp
```

Jiní klienti potřebují stejný příkaz s přenosem stdio. Mnozí ho čtou z konfigurace v tomto tvaru:

```json
{
  "mcpServers": {
    "cwg": { "command": "npx", "args": ["-y", "cwg-mcp"] }
  }
}
```

Na novou verzi přejdeš tak, že v příkazu místo `cwg-mcp` napíšeš `cwg-mcp@latest` a klienta restartuješ.

## Vývoj

Testy a skripty spouštějí TypeScript přímo, pro vývoj proto potřebuješ Node.js 24 nebo novější. Sestavený server běží i na Node.js 20.3.

```sh
git clone https://github.com/marvertin/cwg-mcp.git
cd cwg-mcp
npm ci
npm run typecheck
npm test          # testy s falešným API, bez internetu
npm run build
npm run smoke     # ostrá zkouška nad skutečným webem, potřebuje internet
npm run bundle    # vytvoří cwg-mcp.mcpb
```

Vlastní sestavení přidáš do klienta příkazem `node /cesta/k/cwg-mcp/dist/index.js`.

Server posílá na web nejvýš tři dotazy najednou. Dokumentace API: <https://www.cwg-kolekce.eu/api/v2/docs>.

Každý push a pull request do `main` projde v GitHub Actions typovou kontrolou, testy a sestavením balíčku. Pokyny pro AI agenty jsou v [AGENTS.md](AGENTS.md), přehled změn v [CHANGELOG.md](CHANGELOG.md).

### Vydání nové verze

1. Zvyš verzi na třech místech: `package.json` (příkazem `npm version 0.2.0 --no-git-tag-version`), `manifest.json` a `src/version.ts`. Sestavení balíčku jinak skončí chybou. `server.json` neměň, doplní ho workflow.
2. Přidej oddíl verze do `CHANGELOG.md`, použije se jako poznámky k vydání.
3. Spusť `npm run build && npm run smoke`.
4. Commitni a pushni změnu do `main`.
5. Vytvoř a pushni tag se stejnou verzí:

   ```sh
   git tag v0.2.0
   git push origin v0.2.0
   ```

Workflow `Release` pak vydá balíček na npm, sestaví `cwg-mcp.mcpb`, vytvoří GitHub Release s balíčkem a zveřejní novou verzi v [registru MCP serverů](https://registry.modelcontextprotocol.io/) jako `io.github.marvertin/cwg-mcp`.

## Licence

[MIT](LICENSE)
