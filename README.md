# Runway

Runway is a treasury check for a Solana wallet or Squads vault. It prices holdings, counts stablecoin runway in months, and drafts a liquidity-capped rebalance a wallet can sign.

Every displayed figure comes from an API response or from arithmetic on those figures. A missing figure is shown as "Not available" with the reason.

## Live demo

https://runway-sammy-codes-projects.vercel.app

The deployment is production because Vercel assigns a project's first deployment to production. Cron jobs run on that production deployment. There is no separate preview URL yet.

## Demo video

Not recorded.

## Features

- Paste a Solana address and load holdings, USD value, stablecoin share, and allocation.
- Set runway, concentration, liquidity, and price-impact rules. Breaches are plain sentences with the figures and the source.
- Draft a rebalance into USDC. Sells are capped by a Jupiter quote or, when no quote exists, by top-pool liquidity labeled estimated.
- Sign a Jupiter swap with a connected wallet, or create a Squads v4 proposal when the address is the multisig account.
- Run check now, keep a timeline in the browser, and register the address for a daily Vercel cron.
- Optional Telegram alert when a scheduled check finds a new breach message.
- Optional explanation that may only repeat numerals already present in the check JSON.

No demo-treasury button is on the page. A demo address was not provided.

## How CoinGecko is used

Calls go through `/app/api/*` and server code. The browser never receives `COINGECKO_API_KEY`. The Pro base URL is `https://pro-api.coingecko.com/api/v3`. The key is sent as the header `x-cg-pro-api-key`. Responses are cached in memory for 45 seconds. HTTP 429 and 500, 502, 503, and 504 are retried with backoff. Bodies are checked with Zod.

| Feature | Endpoint |
| --- | --- |
| SOL price on the home page, and SOL in the RPC fallback | `GET /simple/price` with `ids=solana`, `vs_currencies=usd`, `include_last_updated_at=true` |
| Wallet balances, first choice | `GET /onchain/wallets/{address}/balances` with `networks=solana` |
| Token USD prices in the RPC fallback | `GET /onchain/simple/networks/solana/token_price/{addresses}` |
| Top-pool liquidity for the plan cap | `GET /onchain/networks/solana/tokens/{address}/pools` (first pool, `reserve_in_usd`) |

USDC is the Circle mint `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`. USDT is the Solana mint on CoinGecko coin `tether`, `Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB`. Other mints count as stable only when the user adds them. Stablecoins use the CoinGecko price, not a hardcoded 1 USD.

## How Solana is used

- Wallet connect uses wallet-standard adapters through `@solana/wallet-adapter-react` with an empty wallet list, so Phantom, Solflare, and Backpack appear when the browser extension registers. The deprecated `@solana/wallet-adapter-backpack` package is not installed.
- If the CoinGecko wallet endpoint fails, balances are read with `getBalance` and `getParsedTokenAccountsByOwner` for SPL Token `TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA` and Token-2022 `TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb`. Amounts use raw units and decimals.
- A plan step can request Jupiter `GET https://api.jup.ag/swap/v2/order`. The connected wallet signs the versioned transaction. The server submits it with `POST https://api.jup.ag/swap/v2/execute`. `priceImpact` is read as percentage points.
- Squads v4 uses `@sqds/multisig`. The program id from that package is `SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf`. Detection parses the address as a multisig account. A member can build `vaultTransactionCreate` and `proposalCreate` for vault index 0. The outer transaction is signed in the wallet and sent with `sendRawTransaction`.

## Architecture

```mermaid
flowchart LR
  browser[Browser]
  app[Next.js routes]
  cg[CoinGecko Pro]
  rpc[Solana RPC]
  jup[Jupiter Swap API v2]
  squads[Squads v4 program]
  openai[OpenAI chat completions]
  telegram[Telegram sendMessage]
  browser --> app
  app --> cg
  app --> rpc
  app --> jup
  app --> squads
  app --> openai
  app --> telegram
```

The policy check and the rebalance planner are pure functions. Routes load holdings, then call those functions. The optional model receives only that JSON.

## Local setup

PowerShell, from a clone of this folder:

```powershell
cd runway
npm install
Copy-Item .env.example .env.local
notepad .env.local
npm run dev
```

Put values in `.env.local` only. Open http://localhost:3000 and http://localhost:3000/api/health.

On this machine port 3000 is already used, so the app is run with:

```powershell
npx next dev -p 3001
```

## Environment variables

Names only. Set them in `.env.local` or in the Vercel project environment. Do not commit values.

| Name | Required | Purpose |
| --- | --- | --- |
| `COINGECKO_API_KEY` | Yes, for prices | CoinGecko Pro header `x-cg-pro-api-key` |
| `SOLANA_RPC_URL` | No | Server RPC. Defaults to `https://api.mainnet-beta.solana.com` |
| `NEXT_PUBLIC_SOLANA_CLUSTER` | No | Label in the header |
| `NEXT_PUBLIC_SOLANA_RPC_URL` | No | Browser RPC. Leave empty to use the public mainnet endpoint |
| `CRON_SECRET` | Yes, for the cron | Compared with `Authorization: Bearer`. Use 16 or more characters |
| `JUPITER_API_KEY` | No | Optional `x-api-key` on Jupiter. Keyless quotes work at a lower rate |
| `OPENAI_API_KEY` | No | Enables `POST /api/explain` |
| `TELEGRAM_BOT_TOKEN` | No | With the chat id, alerts on a new breach |
| `TELEGRAM_CHAT_ID` | No | Integer chat id or `@username` |

## Tests

```powershell
npm test
```

Vitest covers the policy engine, the rebalance planner, the Jupiter impact cap, cron bearer checks, timeline list rules, and rejection of explanation numerals that are not in the check JSON.

## Limitations and fallbacks

- There is no demo address. The landing page does not invent one.
- A pasted vault address cannot be confirmed. The documented Squads vault-check URL returned HTTP 403. Detection works when the address is the multisig account itself. Wallet signing and JSON export remain available.
- No Jupiter swap has been broadcast from this project, and no Squads proposal has been created on chain. Both flows wait for a member wallet to sign.
- The cron is `GET /api/cron` at `0 12 * * *` UTC. On the Hobby plan Vercel runs a cron at most once a day and may invoke it any time from 12:00:00 through 12:59:59 UTC. Requests without the bearer secret get 401. Cron jobs run on production deployments, not on a preview deployment.
- Registered treasuries are stored in gitignored `data/agent.json`. Vercel does not keep that file, so a hosted cron has nothing to re-check until a treasury is registered on that server.
- Telegram is skipped when either Telegram variable is unset. A repeat of the same breach messages does not send another alert.
- The explanation is skipped when `OPENAI_API_KEY` is unset. If the model writes a numeral that is not in the check JSON, the prose is discarded and the screen says it is not available.
- Some tokens have no USD price. Native SOL's top-pool request has returned HTTP 404, so that liquidity stays "Not available". Unpriced rows are left out of concentration rather than priced as zero.
- Public RPC can rate-limit. A keyed `SOLANA_RPC_URL` is optional and stays on the server.

## Screenshots

![Home, with the SOL price and the CoinGecko lockup](docs/screenshots/home.png)

![Treasury holdings, policy breaches, and attribution](docs/screenshots/treasury.png)

![Rebalance plan](docs/screenshots/plan.png)

![Treasury page at a phone width](docs/screenshots/treasury-mobile.png)

## Attribution

"Data provided by CoinGecko" links to https://www.coingecko.com/en/api and sits beside the official lockup from the brand kit, `public/brand/coingecko-lockup.svg`. Screens that use on-chain data also show "On-chain data provided by GeckoTerminal" and `public/brand/geckoterminal-lockup.svg`, linking to https://www.geckoterminal.com. The sample images on the attribution guide are not used. Runway does not claim a partnership with CoinGecko.

## Before every commit

From this folder. The command should print nothing.

```powershell
git diff --cached | Select-String -Pattern 'COINGECKO_API_KEY\s*=\s*\S+','OPENAI_API_KEY\s*=\s*\S+','TELEGRAM_BOT_TOKEN\s*=\s*\S+','TELEGRAM_CHAT_ID\s*=\s*\S+','CRON_SECRET\s*=\s*\S+','JUPITER_API_KEY\s*=\s*\S+','x-cg-pro-api-key\s*[:=]\s*\S+','x_cg_pro_api_key\s*=\s*\S+','sk-[A-Za-z0-9]'
```

There are no commits yet, so `git log` has no history to scan. Do not commit `.env.local` or `data/agent.json`.

## License

MIT. See [LICENSE](LICENSE).
