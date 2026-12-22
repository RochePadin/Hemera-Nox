# Hemera Nox

**Fragrance Beyond Time.**

Hemera Nox is a fragrance discovery and e-commerce portfolio project for the Philippines. Follow First Light, Rose Meridian and Amber Hour from dawn to midnight, or go straight to the catalog to find a bottle by scent, size and price.

The store runs locally with fictional fragrance houses, Philippine peso prices and simulated payments and shipping. It does not process real cards or send orders to a carrier. Use fictional customer details throughout.

## Explore the store

- **Discover** — Scroll through the HEMERA, ETERNAL and NOX collections as 3D bottles dissolve and reform. Reduced motion and static artwork keep the store usable without the animation.
- **Compare** — Answer five questions in the Fragrance Finder to see which bottles are in stock and why they match. Compare up to three fragrances by shared notes, intensity, available sizes and price.
- **Shop** — Build a guest cart, sign in to save favorites, apply a coupon and try prepaid or cash-on-delivery checkout. Follow delivery, review a purchase or request a partial return.
- **Operate** — Use the dashboard to manage products, stock, fulfillment, returns, reviews and sales. Super, Operations and Catalog profiles divide staff responsibilities.

## Run locally on Windows

Use PowerShell on Windows 10 or later (x64) with Git, Node.js 26 LTS, pnpm 12.29.0 and PostgreSQL 19 including its command-line tools. To keep another Node version for other projects, use the [project-local Node option](docs/Architecture.md#local-workflow). For a nonstandard PostgreSQL installation, set `PG_BIN` to its `bin` directory in the current shell.

Clone into a writable folder on the D drive and run each command in order. Start every new PowerShell session in the project root with `.\scripts\local.ps1` to keep temporary files and reports under `.local/`.

```powershell
git clone https://github.com/RochePadin/Hemera-Nox.git
Set-Location Hemera-Nox
.\scripts\local.ps1
pnpm.cmd install --frozen-lockfile
pnpm.cmd db:local
pnpm.cmd db:migrate
pnpm.cmd db:seed
pnpm.cmd dev
```

Open [the storefront](http://localhost:3000) or [try the Finder](http://localhost:3000/finder). Register a fictional customer to check out. For [the admin dashboard](http://localhost:3000/admin), sign in with the generated credentials in `.local/seed.env`.

**Keep local data private.** On first use, `db:local` creates a separate PostgreSQL cluster at `127.0.0.1:55432` and generates `.env.local` and local credentials. Let the script create these files. Never commit or share `.env.local` or `.local/`, which also holds the database and uploaded media.

Stop the web server with Ctrl+C, then run `pnpm.cmd db:stop` to stop the project database. To resume, run the local PowerShell script, `pnpm.cmd db:local` and `pnpm.cmd dev`.

### Optional presentation data

After seeding, run `.\scripts\media-tools.ps1` to download and verify the [local media tools](docs/Media.md) for uploads. Then run `pnpm.cmd db:demo` to add six more fragrances, sample customers, orders, reviews and coupons. These orders count toward dashboard totals. The first two accounts in the generated `.local/demo.json` are Operations and Catalog. Keep this file for repeat imports.

## Verification

GitHub Actions checks the lockfile, audits dependencies for high and critical advisories and runs `pnpm check` on pushes and pull requests to `main`. Dependabot checks packages and GitHub Actions weekly. Run the full database and browser suite locally before publishing changes.

Run checks one at a time. For the full suite and visual reports, stop the web server, leave the project database running, install the media tools and have Google Chrome available. Playwright uses port 3100. Database tests use the isolated `hemera_nox_test` database.

| Command                | What it checks                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------ |
| `pnpm.cmd check`       | ESLint, TypeScript and Vitest unit tests                                                   |
| `pnpm.cmd check:full`  | All of the above, PostgreSQL integration tests, a production build and Playwright journeys |
| `pnpm.cmd test:visual` | Responsive browser journeys with a local HTML report under `.local/reports/`               |

## Architecture and documentation

One Next.js App Router application serves the React storefront, dashboard and REST API. TypeScript services use Drizzle ORM and PostgreSQL transactions to keep orders and stock consistent. Better Auth manages sessions. The interface uses Tailwind CSS and Radix Primitives, with Three.js, React Three Fiber and GSAP for the bottle scenes.

- [Product requirements](docs/PRD.md) and [glossary](GLOSSARY.md)
- [Architecture overview](docs/Architecture%20essentials.md), [technical design](docs/Architecture.md) and [local workflow](docs/Architecture.md#local-workflow)
- [API contract](docs/API-Documentation.md), [local Scalar reference](http://localhost:3000/docs) and [local OpenAPI document](http://localhost:3000/api/v1/openapi.json)
- [Bottle artwork](docs/Portraits.md), [security guidelines](docs/Security-Guidelines.md) and [private vulnerability reporting](SECURITY.md)
