# TickerLens release notes

## Version 1.0.0, Final Release (December 2026)

TickerLens is a stock research website for beginner and intermediate
investors. It turns market data, key figures and company news into
plain-language research, and shows the source behind each AI claim. To open
or install it, see [INSTALL.md](INSTALL.md); to learn the features, see the
[user guide](docs/USER_GUIDE.md).

### What it does

- **Search** about 5,600 companies on the NYSE and NASDAQ by name or ticker,
  from the home page or with quick search (Ctrl+K or ⌘K).
- **Company page:** price, today's and this week's change, the past year's
  range, and seven key figures that explain themselves when clicked. More
  financial details, analyst views, the last four profit reports and similar
  companies.
- **Price chart** for 1 week to 5 years, with an S&P 500 comparison, an
  "if you had invested" calculator, keyboard reading and a table view.
- **Latest news,** each article naming its publisher and linking to the
  original story.
- **Unusual-move note:** says whether this week's price move is bigger than a
  typical week for the company, worked out from its price history.
- **AI Brief:** your own AI summarizes the latest news in three to five
  points, each with a source you can open, plus up to two strengths and two
  concerns drawn from the same articles.
- **Ask AI:** a chat about the company. Your AI gets the page's figures and
  headlines and is asked to name the headlines it uses.
- **Compare** two or three companies on one chart and in a plain-English
  table, with an optional AI comparison.
- **Watchlist** with live prices, small charts, your notes, sorting, a daily
  AI briefing and backup to a file.
- **Your own AI:** Claude, ChatGPT or Gemini with your API key, or a ChatGPT
  plan sign-in. Keys stay in your browser.
- **Easy to read:** three text sizes, a layout that works on phones, and a
  disclaimer on every AI feature. TickerLens never gives buy, sell or hold
  advice.

### New since the Beta Release (November 20)

- Redesigned company page with the extra figures, analyst views, profit
  reports, similar companies, chart tools and Export brief.
- The AI chat now answers from the page's own figures and headlines (Beta
  defect D1). The AI Brief adds strengths and concerns, and the page notes
  unusually large weekly moves.
- New Compare page and a watchlist dashboard with a daily AI briefing.
- News shows the outlet that wrote each story instead of "Yahoo".
- When the data provider cannot be reached, the company page now says the
  figures may be out of date (Beta defect D2).
- The Ask AI page names Gemini as well as Claude and ChatGPT (Beta defect D4).
- **One-command install on any computer:** `docker compose up -d --build`
  now runs TickerLens at http://localhost:8080 with only a free Finnhub key.
  The HTTPS setup for a public server is a separate, optional file.
- An install guide for non-technical users, a user guide and these notes.

### Known limitations

These are the places where this release falls short of what we planned:

- **Jargon in AI text (Should story US-11):** terms in AI answers are not
  underlined with a definition. The AI is told to explain any finance term in
  plain words instead, and the key figures have their own explanations.
- **Community sentiment (Could story US-18)** from Reddit was not built.
- **Watchlist size:** the planned limit of 20 companies is not in this
  release.
- **Free AI plans** can be busy or hit daily limits, especially Gemini's free
  tier. Waiting a moment or choosing another model in Settings helps.
- **You need your own AI account** for the AI features. Paid keys cost a few
  cents per question.
- **ChatGPT plan sign-in is experimental.** It relies on an unofficial route
  and may stop working. It needs the live site or your own copy, not the
  preview site.
- **The preview site** (https://tickerlens.pages.dev) shows made-up sample
  data only.
- **Market data is delayed** by up to 15 minutes for prices and figures and
  an hour for news. It comes from Finnhub's free plan (60 requests a minute)
  and from Yahoo Finance, which is unofficial and can limit requests.
- **US stocks only:** companies on the NYSE and NASDAQ, no ETFs or funds.
- **The "may be out of date" note** shows on the company page only, not on
  the Watchlist or Compare pages.
- **Running your own copy** needs Docker and a Finnhub key, and the site is
  open only on that computer unless you set up the HTTPS proxy.

### Upgrading a server that uses the HTTPS proxy

The HTTPS proxy moved from `docker-compose.yml` to `docker-compose.https.yml`.
Before running `docker compose up -d --build` on such a server, add this line
to its `.env` (see `.env.example`):

```env
COMPOSE_FILE=docker-compose.yml:docker-compose.https.yml
```

The proxy keeps its certificates. The frontend is now also published on
`127.0.0.1:8080` on that server; set `TICKERLENS_PORT` in `.env` if that port
is taken.

### For developers

- Version 1.0.0 of the frontend and of the three Python services.
- CI also checks that both Compose setups are valid.
- The Python services are checked for errors only, not yet formatted to
  Google's 80-column style.
