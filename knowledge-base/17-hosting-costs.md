# 17 — Hosting: minimum launch cost (Vercel vs AWS vs GCP)

Written 2026-11-28, revised the same day: **launch only, bare minimum**. Growth/scale scenarios, developer time and optional extras were removed at the owner's request (startup: only the initial cost matters).

**Estimates, not quotes.** List prices for a US region as found on 2026-11-28. Taxes (sales tax / VAT / GST) are not included.

## 1. What we run at launch

Launch traffic: ~5 k visits/month, ≤ 100 viewers at once, ~10 GB/month data out.

```
Browsers ──HTTPS + WebSocket──▶ web (static site) + api (Fastify + Socket.IO)
                                        ▲
                                        │ in-memory store (ROLE=all) or Redis
                                        │
                                 worker (1 process) ──▶ lichess.org (free API)
```

At this size the whole app fits in **one Node process** (`ROLE=all`, in-memory store; this is what we tested locally). Redis is only needed when api and worker run separately, as on Vercel.

## 2. Cheapest setup per provider (per month)

| Provider | Minimum setup | Line items | Monthly |
|----------|---------------|------------|--------:|
| **Vercel** | As already configured: web + api Function + worker Daemon + Redis | Pro plan $20 (includes $20 usage credit) · api ~$5–15 · worker ~$7–10 · Redis free tier (30 MB) · transfer inside the included 1 TB | **~$20–28** |
| **AWS** | One Lightsail VM (1–2 GB) running everything, behind its built-in HTTPS | VM $7 (1 GB) or $12 (2 GB), public IPv4 and 2–3 TB transfer included · TLS free | **~$7–12** |
| **GCP** | One Compute Engine VM running everything, site on Firebase Hosting | e2-micro free tier ($0, 1 GB, us-central1/east1/west1) or e2-small ~$12 · external IPv4 ~$3 · Firebase Hosting free tier | **~$0–15** |

Vercel's free Hobby plan is $0 but **non-commercial only**, so a company must use Pro.

## 3. Domain (generic name, none chosen yet)

| Item | Price |
|------|------:|
| `.com` domain | ~$10–20/yr (average **~$15/yr**) |
| DNS | Free (Vercel, Cloudflare); Route 53 $0.50/mo; Cloud DNS $0.20/mo |
| TLS certificate | Free on all three |

## 4. First-year total (hosting + domain)

| | Vercel | AWS (Lightsail) | GCP (VM) |
|-|-------:|----------------:|---------:|
| Hosting, 12 months | ~$240–336 | ~$84–144 | ~$0–180 |
| Domain | ~$15 | ~$15 | ~$15 |
| **Year 1** | **~$255–350** | **~$100–160** | **~$15–195** |

## 5. The trade-off in one line each

- **Vercel (~$20–28/mo):** ready now (`vercel.json`, D-99). No server to look after, and previews come with every push.
- **AWS Lightsail (~$7–12/mo):** cheapest predictable bill. We would run one server ourselves (updates, restarts, HTTPS) and it has no autoscaling. The code needs no change (`ROLE=all`).
- **GCP VM (~$0–15/mo):** can be free on the e2-micro tier, but 1 GB RAM is tight. Same one-server trade-offs as Lightsail.

Sources:
- [Vercel pricing](https://vercel.com/pricing)
- [Vercel Pro plan](https://vercel.com/docs/plans/pro-plan)
- [Vercel Daemons limits](https://vercel.com/docs/daemons/limits)
- [Cloud Run / GCP pricing](https://cloud.google.com/run/pricing)
- AWS Lightsail and GCP Compute Engine free-tier pricing pages; typical registrar prices for `.com`.
