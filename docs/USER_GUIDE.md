# TickerLens user guide

TickerLens helps you research a US company's stock without a finance
background. It shows the price, the key numbers and the latest news, explains
each term in plain words, and lets your own AI summarize and answer questions
with the source behind each claim.

To open or install TickerLens, see [INSTALL.md](../INSTALL.md).

TickerLens is for research and education. It never tells you what to buy or
sell, and AI answers can be wrong, so check the sources.

## The pages

The menu at the top of every page has:

| Menu item | What it is for |
| --------- | -------------- |
| **Research** | The home page: search for a company. |
| **Compare** | Put two or three companies side by side. |
| **Watchlist** | Companies you follow, with your own notes. |
| **Settings** | Connect your AI, change the text size, delete your data. |
| **Search…** | Quick search from anywhere. You can also press Ctrl+K (⌘K on a Mac) or `/`. |
| **Connect AI** | Goes to Settings to connect your AI. |
| **A A A** | Makes all text larger or smaller. |

## Find a company

1. On the home page, type a company name or ticker in the search box, for
   example `Apple` or `AAPL`. `$aapl` and lowercase work too.
2. Pick the company from the suggestions, or press Enter.

You can also click one of the **Popular** tickers under the search box. Search
covers about 5,600 companies listed on the NYSE and NASDAQ (no funds or ETFs).

## Read a company page

From top to bottom:

- **Header:** the price, today's and this week's change, when the figures were
  last updated, and where today's price sits in the past year's range. If
  TickerLens could not reach its data provider, a yellow note says the figures
  may be out of date.
- **Buttons:** **Add to watchlist**, **Compare**, **Ask AI about …** and
  **Export brief** (downloads a one-page summary you can keep).
- **Price chart:** pick **1W**, **1M**, **1Y** or **5Y**. **Compare with
  overall market** adds the S&P 500 for comparison. The $100, $1,000 and
  $10,000 buttons show what that amount, invested at the start of the chart,
  would be worth at its end. Click the chart and use the arrow keys to read
  each day's price, or choose **Show prices as a table**.
- **Key figures:** seven numbers such as market cap and the P/E ratio. Click
  any label to see what it means for this company, and **More financial
  details** for the rest.
- **How others view the company:** what analysts think, the last four profit
  reports, and similar companies.
- **Latest news:** click a headline to open the original article in a new tab.
  **Ask AI** next to an article asks your AI to explain it.

## Use the AI

The AI features need your own AI account. Connect it once in **Settings**:
see [Connect an AI](../INSTALL.md#connect-an-ai-optional) in the install
guide. TickerLens shares the page's figures and headlines with your AI so its
answers are about this company today.

- **AI Brief** (beside the company page): click **Summarize the news** for
  three to five short points about the latest news. Each point has a source
  tag; click it to see the article and open the original. The brief also
  lists strengths and concerns. Above it, even without an AI, a note says
  whether this week's price move is bigger than a typical week for the
  company.
- **Ask AI:** click **Ask AI about …** or the **Ask AI** tab. Pick a starter
  question such as **What does it do?** or type your own. **New conversation**
  starts over, and **Stop** stops an answer.
- **Compare with AI** (Compare page) and **Write today's briefing**
  (Watchlist) write a plain-English comparison or a daily summary of your
  companies.

The AI will not tell you to buy, sell or hold, and it does not predict prices.

## Compare companies

1. Open **Compare**, or click **Compare** on a company page.
2. Search for up to three companies, or pick a starter matchup such as
   **Apple vs. Microsoft**.
3. The chart shows each company's change from the same starting point, and the
   table compares everyday measures such as size, sales growth and how much
   the price swings. Click a row name to see what it means.
4. **Remove** takes a company out. **Compare your watchlist** fills the page
   from your watchlist.

## Keep a watchlist

1. Click **Add to watchlist** on a company page, or type a company in **Add a
   company** on the Watchlist page. A watchlist holds up to 20 companies.
2. Each company shows its price, today's and this week's moves, a small
   one-week chart, the date you added it and a box for your own notes.
3. Sort the list, tick two or three companies and choose **Compare selected**,
   or click **Remove** to take one off.
4. **Export JSON** saves a backup file of your list and notes; **Import JSON**
   brings it back, for example on another computer.

## Settings and your data

- **Connect your AI:** choose Claude, ChatGPT, Gemini or a ChatGPT plan. Pick
  **This tab only** on a shared computer.
- **Display:** the same text size buttons as in the header.
- **Your data:** your AI key, watchlist, notes and text size are saved only in
  this browser. TickerLens has no accounts and keeps none of it on a server, so
  your watchlist does not move to another browser unless you export and import
  it. **Delete all TickerLens data on this computer** removes everything.

## Good to know

- Prices and key figures refresh about every 15 minutes, news every hour. They
  are not live to the second.
- The preview site, https://tickerlens.pages.dev, uses made-up sample data and
  says so at the top of each page.
- Free AI plans have daily limits. If your AI says it is busy, wait a little
  or pick another model under **Advanced (optional)** in Settings.
