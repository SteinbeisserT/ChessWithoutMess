# Mitternachts-Salon — Schach

Ein ruhiges, edles Schachspiel für den Browser mit Stockfish (WASM, single-threaded, ohne COOP/COEP-Header), lokalem Zweispielermodus und sicherem Online-Multiplayer über Supabase. Bereit für **GitHub Pages**.

## Funktionen

- **Gegen 5 Bots**: Lina (450), Tarek (850), Maren (1250), Victor (1650) und Klara (2150) — mit geometrischen SVG-Porträts, realistischen Fehlern über MultiPV-Auswahl, Farbwahl, Zug-Rücknahme und Tipp.
- **Lokal zu zweit**: Zwei Spieler an einem Gerät, optionales automatisches Drehen des Bretts.
- **Online mit Freunden**: Raum erstellen, Einladungslink (`#/join/CODE`) teilen und sofort zusammen spielen.
- **Online-Schnellsuche**: Automatische Paarung mit Gegnern gleicher Zeitkontrolle.
- **Regeln & Komfort**: Rochade, en passant, Umwandlung, Matt, Patt, dreifache Stellungswiederholung, 50-Züge-Regel, ungenügendes Material, Uhren (`1+0`, `3+2`, `5+0`, `10+0`, unbegrenzt), Drag-and-Drop & Klick-zum-Ziehen, Premoves, Zugliste mit Rückblick, geschlagene Figuren, Materialvorteil, PGN-Export, Remis, Aufgeben, Revanche.
- **Design & Zugänglichkeit**: „Mitternachts-Salon“-Farbwelt, lokal eingebundene Schriften (*Fraunces* & *Inter*), cburnett-Figuren in Elfenbein und Tintenblau, warmes Holzklacken (stummschaltbar), Deutsch/Englisch, Tastatursteuerung (Pfeiltasten + Enter, `U`, `F`, `H`, `M`, `Esc`), `prefers-reduced-motion`.

---

## Was du selbst einrichten musst (Anfänger-Anleitung)

### 1. Lokal starten & testen

```bash
npm install
npm run dev
```

Tests ausführen:

```bash
npm run lint     # TypeScript-Prüfung (strict)
npm test         # Vitest Unit-Tests
npm run build    # Produktions-Build
npm run test:e2e # Playwright E2E-Tests (nach npm run build)
```

---

### 2. Supabase einrichten (für Online-Multiplayer)

Ohne Supabase funktionieren Bots und lokales Spiel sofort. Für Online-Spiele:

1. **Konto & Projekt anlegen**: Gehe auf [supabase.com](https://supabase.com), erstelle ein kostenloses Projekt (Region z. B. *Frankfurt*).
2. **Anonyme Anmeldung aktivieren**:
   - Im Dashboard: **Authentication → Providers → Anonymous Sign-Ins → Enable** einschalten und speichern.
3. **Datenbank-Migration ausführen**:
   - Im Dashboard: **SQL Editor → New query**.
   - Den gesamten Inhalt von `supabase/migrations/0001_init.sql` einfügen und auf **Run** klicken.
   - Dadurch werden die Tabellen `games` und `matchmaking_queue`, strenge **Row-Level-Security-Regeln** (nur Lesen für Beteiligte, keine direkten Client-Schreibrechte) sowie **Realtime** eingerichtet.
4. **Edge Function `chess-action` deployen**:
   Installiere die Supabase CLI (oder nutze den Dashboard-Editor unter **Edge Functions**):
   ```bash
   npx supabase login
   npx supabase link --project-ref DEINE_PROJECT_REF
   npx supabase functions deploy chess-action
   ```
   Optional (empfohlen für Produktion): Setze deine GitHub-Pages-URL als erlaubte CORS-Origin:
   ```bash
   npx supabase secrets set ALLOWED_ORIGIN="https://DEIN-USER.github.io"
   ```
   *(Hinweis: `SUPABASE_URL`, `SUPABASE_ANON_KEY` und `SUPABASE_SERVICE_ROLE_KEY` werden von Supabase automatisch in der Edge Function bereitgestellt. Der **Service-Role-Key** gehört niemals ins Frontend!)*
5. **Öffentliche Zugangsdaten kopieren**:
   - Im Dashboard: **Project Settings → API** → kopiere:
     - **Project URL** (`VITE_SUPABASE_URL`)
     - **anon public key** (`VITE_SUPABASE_ANON_KEY`)

---

### 3. GitHub Pages Deployment

1. Repository auf GitHub anlegen und den Code auf Branch `main` pushen.
2. In GitHub: **Settings → Pages → Source** auf **GitHub Actions** umstellen.
3. In GitHub: **Settings → Secrets and variables → Actions → Variables → New repository variable** anlegen:
   - `VITE_SUPABASE_URL` → deine Supabase Project URL
   - `VITE_SUPABASE_ANON_KEY` → dein öffentlicher Supabase Anon Key
4. Bei jedem Push auf `main` prüft `.github/workflows/deploy.yml` automatisch Typen und Unit-Tests, setzt `VITE_BASE_PATH` passend zum Repository-Namen und veröffentlicht die App auf GitHub Pages.

---

## Sicherheit

- Online-Züge werden ausschließlich serverseitig in der Supabase Edge Function `chess-action` mit `chess.js` geprüft.
- Zugrecht, Zeitverbrauch und Spielende werden vom Server berechnet — Clients können die `games`-Tabelle durch RLS nicht direkt verändern.
- Im Frontend liegen nur die öffentlichen Supabase-Build-Variablen (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`).

## Lizenz

Veröffentlicht unter der **GNU General Public License v3.0 (GPL-3.0)** — siehe `LICENSE` und `THIRD_PARTY_NOTICES.md`.
