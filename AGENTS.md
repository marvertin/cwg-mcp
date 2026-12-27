# Pokyny pro AI agenty

MCP server (stdio, jen pro čtení) nad veřejným API CWG Kolekce. Co umí a jak se instaluje, je v README.md.

## Kde co je

- `src/api.ts` – klient API: souběh, časové limity, chyby
- `src/service.ts` – logika nástrojů a podoba odpovědí
- `src/server.ts` – registrace nástrojů, jejich popisy a schémata
- `test/fake.ts` – falešné API pro testy

## Pravidla

- Čeština: komentáře, hlášky, popisy nástrojů, dokumentace i commity. Názvy v kódu anglicky.
- Server zůstává jen pro čtení a bez přihlášení.
- Soukromé profily se nezobrazují. Když nejde ověřit, že je profil veřejný, ber ho jako soukromý.
- Web je cizí a malý: nejvýš tři dotazy najednou, žádné zbytečné stahování.
- `npm test` nesmí na internet. `npm run smoke` jde na skutečný web, spouštěj ho jen před vydáním nebo při změně práce s API.
- Standardní výstup patří protokolu MCP, hlášení piš přes `console.error`.
- Chyby určené uživateli jsou `CwgError` a mají poradit, co dál.
- Popisy nástrojů čte model: měň je uvážlivě a drž odpovědi malé.
- Node.js 24 spouští TypeScript přímo: importy s příponou `.ts`, žádné `enum` ani parametry konstruktoru s viditelností. Sestavený server musí běžet na Node.js 20.3.

## Než změnu odevzdáš

- `npm run typecheck && npm test`; při změně balíčku i `npm run bundle`.
- Nový nebo přejmenovaný nástroj zapiš i do `manifest.json` a tabulky v README.md, hlídá to test.
- Změnu viditelnou pro uživatele zapiš do CHANGELOG.md.

Postup vydání je v README.md. Vydávej jen na výslovný pokyn. `server.json` doplňuje workflow, ručně ho neměň ani nepublikuj.
