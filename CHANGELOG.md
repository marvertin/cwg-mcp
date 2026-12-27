# Změny

## 0.1.2 – 2026-12-27

- Server je i na npm: v Claude Code, Codexu a dalších klientech stačí `npx -y cwg-mcp`, nic se nemusí sestavovat.

## 0.1.1 – 2026-12-27

- `compare_trade`: výsledek se dá číst po stránkách (`offset`, `next_offset`), najednou vypíše nejvýš 100 CWG v každém směru. Dřívějších 500 dělalo odpovědi, které klienti ořezávali.
- Porovnání se na 5 minut pamatuje, další stránky se tak nestahují z webu znovu. Krátká volání už nečekají, až dlouhé porovnání skončí.
- Po chybě webu nebo po zrušení volání už server neposílá zbývající dotazy.
- Štítek, který je ve více kategoriích (třeba „Neznámý“), už tiše nezúží výsledek. Server požádá o upřesnění, například `origin:Neznámý`.
- Server se webu hlásí i svou verzí.
- Nejnižší podporovaná verze Node.js je 20.3.
- Návod pro Codex a další klienty, postup aktualizace, licence přímo v balíčku.

## 0.1.0 – 2026-12-27

- První vydání: hledání v katalogu, detail CWG, seznamy uživatele, hledání sběratelů, porovnání pro výměnu a štítky.
