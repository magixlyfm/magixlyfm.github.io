# Magixly FM — Vlastní živé rádio

Živé online rádio bez reklam s DJ přechody do rytmu (backend u každé písničky najde tempo, doby a tóninu v `backend/analyze.cjs`, přechod naplánuje `backend/mix.cjs` a zahraje ho `frontend/src/djEngine.ts`; na počítači s backendem musí být `ffmpeg`), vlastními sweepery Magixly, synchronizovanými texty a hlasováním v reálném čase o další skladbě. Hudbu vybírá program podle dne a hodiny a tak, aby každá písnička navazovala na předchozí rokem, stylem i náladou (`backend/programme.cjs`) z katalogu tisíců skladeb od 80. let po dnešní žebříčky (`backend/catalog.json`, znovu ho sestaví `node backend/build-catalog.cjs`) a z vlastního výběru v `backend/songs.json`.

## Jak to běží na internetu

- **Web** (tenhle repozitář) je na GitHub Pages. Po každém nahrání do větve `main` ho sestaví a nasadí `.github/workflows/deploy-pages.yml`. V Settings → Pages musí být Source: GitHub Actions.
- **Rádio** (`backend/`, na GitHub se nenahrává) běží na počítači, zapíná se souborem `SPUST-RADIO.bat`. Ven ho zpřístupní Tailscale Funnel (`ZVEREJNI-RADIO.bat`) na stálé adrese. Pro jiný počítač je připravená složka `notebook/Magixly-Radio` s návodem.
- Adresu rádia web zná z proměnné `RADIO_SERVER` (Settings → Secrets and variables → Actions → Variables). Po změně web znovu nasaď (Actions → Run workflow).

## Texty písniček

Backend si každou písničku jednou poslechne (`backend/listen.py`), najde text, který se v ní opravdu zpívá, a celý ho posune tak, aby slabiky seděly na nástupy hlasu. Databáze bere v pořadí LRC.red, BetterLyrics, NetEase, KuGou; Musixmatch a LRCLIB jen když v nich správný text není. Potřebuje Python s balíčky `faster-whisper` a `demucs` (`pip install faster-whisper demucs`) a `ffmpeg`; s grafickou kartou trvá písnička asi 15 sekund. Bez nich rádio hraje dál, jen s původním časováním textů. Výsledky jsou v `backend/cache/words` a `backend/cache/lyrics`.

## Správa písniček

Na adrese webu s `#admin` na konci (nebo přes Nastavení → Správa písniček) jde po přihlášení hledat, přidávat, odebírat a přesouvat písničky mezi oblíbenými a normálními. Nahoře je vidět, co hraje a co bude další. Jde tam přeskočit písničku všem a u každé písničky v rádiu zvolit „Pustit jako další“ (má přednost před hlasováním). Posluchači přeskakovat nemůžou. Heslo se volí při prvním otevření na počítači, kde běží backend. Když ho zapomeneš, smaž `backend/admin.json`, restartuj backend a zvol nové. Změny jsou v `backend/library.json`.

## Zabezpečení

Backend poslouchá jen na tomhle počítači (`127.0.0.1`), ven se dostane přes `start-tunnel.bat`. Pro domácí síť ho spusť s proměnnou `HOST=0.0.0.0`. Omezení počtu požadavků, hlasů a pokusů o heslo jsou v `backend/guard.cjs`, `backend/server.cjs` a `backend/admin.cjs`. Soubor `backend/admin.json` nikam nenahrávej.
