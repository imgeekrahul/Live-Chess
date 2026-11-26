# 12 — Security, Privacy & Legal

## Security checklist

**HTTP / API**
- [ ] HTTPS everywhere (HSTS); WebSockets over `wss://`.
- [ ] Helmet security headers; strict **Content-Security-Policy** (allow only own origin, API/WS origin, CDN; `worker-src` for Stockfish worker; `wasm-unsafe-eval` in `script-src` is required for WebAssembly).
- [ ] CORS limited to our web origin(s).
- [ ] Rate limiting per IP on REST (e.g. 120 req/min) and on socket events (subscribe spam).
- [ ] Validate every input with Zod (ids, query params, search length ≤ 100 chars).
- [ ] Parameterized queries only (Prisma does this; be careful in raw SQL for search).
- [ ] Max socket subscriptions per connection (~20); max connections per IP (~10).
- [ ] Socket.IO `maxHttpBufferSize` small (e.g. 10 KB) — clients only send tiny messages.
- [ ] Error responses never leak stack traces in production.
- [ ] Dependencies scanned (`npm audit`, Dependabot/Renovate).
- [ ] Secrets (Lichess token, DB passwords) in the hosting platform's secret store, never in git or the frontend bundle.

**External data is untrusted**
- [ ] Player names, event names and PGN comments are rendered as **text**, never as HTML (React escapes by default — never use `dangerouslySetInnerHTML` on feed data).
- [ ] Event links from feeds validated as `https://` URLs before rendering as `<a href>`.
- [ ] Limit PGN size accepted per game (e.g. 1 MB) to avoid memory blowups.

**Infrastructure**
- [ ] Postgres and Redis not publicly reachable; Redis with password/TLS.
- [ ] Cloudflare (or similar) in front for DDoS protection and caching.
- [ ] Backups: daily Postgres snapshots, tested restore.

**Admin (when added)**
- [ ] Separate admin routes with authentication (e.g. hide an event, mark featured, fix player names) — protected by SSO/2FA, IP-restricted if possible.

## Privacy

- v1 has **no accounts** → minimal personal data. "Followed players" live in `localStorage`.
- Use a privacy-friendly analytics tool (Plausible/Umami) — avoids heavy cookie consent banners in many jurisdictions; check GDPR/local law for your audience (e.g. India's DPDP Act, EU GDPR).
- Don't log full IP addresses longer than needed for abuse prevention.
- If accounts are added later: hashed passwords (argon2/bcrypt) or OAuth, privacy policy, data deletion on request.

## Legal / licensing

| Topic | Guidance |
|-------|----------|
| **Chess moves themselves** | Generally considered facts and not copyrightable in many jurisdictions, but **live broadcast rights** for some elite events are contractually sold by organizers. Prefer sources that are clearly allowed to redistribute (e.g. Lichess broadcasts) and honour any broadcast delay. |
| **Lichess data** | Free API; follow their API terms and rate limits; attribute "lichess.org" and link back to source games. Their game database is released under CC0, but check terms for broadcast content. |
| **Chess.com** | Use only their Published-Data API as documented; no scraping; don't use their name/logo in a way that implies affiliation. |
| **Branding** | Use our own name, logo and design. Don't copy chess.com's look, assets or name. |
| **Piece sets & boards** | Use openly licensed piece SVGs (e.g. the "cburnett" set is CC BY-SA — requires attribution and share-alike for the images) or commission/draw our own. Track the licence of each asset in `ASSETS.md`. |
| **Libraries** | chess.js (BSD-2), react-chessboard (MIT) are permissive. **chessground and Stockfish are GPL-3.0** — understand obligations before shipping them. Decision: chessground not used (D-14); Stockfish shipped as a separate unmodified file with its licence + source links (D-61). |
| **Player photos / flags** | Flags are fine (open icon sets); player photos need a licence (Wikimedia Commons with attribution, or organizer permission). |
| **Terms & Privacy pages** | Publish both, plus an About page listing data sources. |
