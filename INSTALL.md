# Installing TickerLens

TickerLens is a website for researching US stocks in plain English. You can
use it online with nothing to install, or run your own copy on your computer.
Pick one of the options below. For a tour of the features, see the
[user guide](docs/USER_GUIDE.md).

TickerLens is for research and education. It does not give investment advice.

## Option 1: Use it online (nothing to install)

| Site | Data | Address |
| ---- | ---- | ------- |
| Live site | Real market data | **[Team to add the team server's HTTPS address]** |
| Preview site | Made-up sample data, for a quick look | https://tickerlens.pages.dev |

Open the address in a current version of Google Chrome or Mozilla Firefox, on
a computer or a phone. To get the AI news summary and the chat, connect your
own AI (see [Connect an AI](#connect-an-ai-optional) below).

## Option 2: Run it on your own computer

This takes about 15 minutes the first time, most of it waiting for downloads.
You type a few commands; each one is shown below for Windows, macOS and Linux.

### What you need

- A computer with Windows 10 or 11, macOS, or Linux, with about 3 GB of free
  disk space and an internet connection.
- **Docker Desktop**, free for personal and educational use. It runs the
  parts of TickerLens for you.
- A free **Finnhub** account, which supplies company figures and news.

### Step 1: Install Docker Desktop

1. Download Docker Desktop from https://www.docker.com/products/docker-desktop/
   and install it. On a Mac, pick the download that matches your chip (Apple
   or Intel). On Windows, let the installer set up WSL 2 if it asks, and
   restart if it asks. On Linux you can install Docker Engine with the
   Compose plugin instead.
2. Open Docker Desktop and wait until it says the engine is running. Leave it
   open while you use TickerLens.

### Step 2: Download TickerLens

1. Go to https://github.com/tickerlens-rpi/tickerlens.
2. Click the green **Code** button, then **Download ZIP**.
3. Unzip the file. You get a folder such as `tickerlens-main`. Put it
   anywhere you like, for example in Documents.

If you use git, `git clone https://github.com/tickerlens-rpi/tickerlens.git`
does the same.

### Step 3: Get a free Finnhub key

1. Sign up at https://finnhub.io/register.
2. Your **API key** is shown on your Finnhub dashboard. Copy it. You will paste
   it in the next step. The free plan is enough.

### Step 4: Open a terminal in the TickerLens folder

- **Windows:** open the folder in File Explorer, click the address bar at the
  top, type `powershell` and press Enter.
- **macOS:** open **Terminal** (in Applications, then Utilities), type `cd`
  followed by a space, drag the folder into the Terminal window and press
  Enter.
- **Linux:** right-click inside the folder and choose **Open in Terminal**.

Type each command below into this window and press Enter.

### Step 5: Save your Finnhub key

Make your own settings file, `.env`, from the example and open it:

| Windows (PowerShell)          | macOS                    | Linux                    |
| ----------------------------- | ------------------------ | ------------------------ |
| `Copy-Item .env.example .env` | `cp .env.example .env`   | `cp .env.example .env`   |
| `notepad .env`                | `open -e .env`           | `nano .env`              |

In the file, paste your key right after `FINNHUB_API_KEY=` so the line looks
like `FINNHUB_API_KEY=abc123yourkey`, with no spaces. Then save and close the
file. You can leave everything else as it is. Keep this file private: it holds
your key.

### Step 6: Start TickerLens

```bash
docker compose up -d --build
```

The first time, this downloads and builds everything, which takes about 5 to
10 minutes. It is done when you get the prompt back and the last lines say
`Started`.

### Step 7: Open it

Go to **http://localhost:8080** in your browser. Type a company such as
Apple in the search box. The first time you open a company it can take up to
half a minute while TickerLens fetches its data; after that it is quick.

Only this computer can open the site. To share it with others, a server needs
the HTTPS setup in [proxy/README.md](proxy/README.md).

### Stopping, starting again and removing

Run these in a terminal in the TickerLens folder (Step 4):

| To do this | Run |
| ---------- | --- |
| Stop TickerLens | `docker compose stop` |
| Start it again later | `docker compose up -d` (Docker Desktop must be open) |
| Check that it is running | `docker compose ps` (five services, each `Up`) |
| Remove it completely | `docker compose down --rmi all`, then delete the folder |

Saved market data is kept in the `database/data` folder inside the TickerLens
folder. On Linux, deleting that folder may need `sudo`.

### Updating to a newer version

If you used `git clone`, run these in the TickerLens folder:

```bash
git pull
docker compose up -d --build
```

If you downloaded the ZIP, the new version comes in a new folder. Docker can
hold only one TickerLens folder at a time, so remove the old one first:

1. In a terminal in your current TickerLens folder, run `docker compose down`.
   This stops TickerLens and removes it from Docker. Your files stay.
2. Download and unzip the new version (Step 2).
3. Copy your `.env` file from the old folder into the new one. It is hidden
   on a Mac (press Cmd+Shift+. in Finder to show it) and on Linux (press
   Ctrl+H).
4. Open a terminal in the new folder (Step 4) and run
   `docker compose up -d --build`.
5. Once the new version works, you can delete the old folder.

The new folder starts without saved market data, so each company is a little
slower the first time you open it. Your watchlist, notes and AI connection
are saved in your browser, so they stay.

## Connect an AI (optional)

The AI news summary, the chat and the AI briefings use your own AI account.
TickerLens runs no AI of its own and never sees your key: it is saved only in
your browser.

1. Click **Connect AI** at the top of any page (or open **Settings**).
2. Under **Which AI do you use?**, pick one:
   - **Gemini** (Google): free up to a daily limit. Sign in at
     https://aistudio.google.com with a Google account, choose **Create API
     key**, and copy it.
   - **Claude** (Anthropic) or **ChatGPT** (OpenAI): pay as you go, usually a
     few cents per question. Settings shows the steps to get a key.
   - **ChatGPT plan**: sign in with an existing ChatGPT plan instead of a key.
     This is experimental and works only on the live site or your own copy,
     not on the preview site.
3. Paste the key, choose **Remember on this computer** (or **This tab only**
   on a shared computer) and click **Connect**.

Set a monthly spending limit with your AI provider if you use a paid key. To
remove the key and everything else TickerLens saved in this browser, use
**Delete all TickerLens data on this computer** at the bottom of Settings.

## If something goes wrong

| What you see | What to do |
| ------------ | ---------- |
| `docker: command not found`, `'docker' is not recognized`, or `Cannot connect to the Docker daemon` | Docker Desktop is not installed or not running. Open it, wait until the engine is running, and try again. |
| `required variable FINNHUB_API_KEY is missing a value` | The key is not saved in `.env`. Repeat Step 5. Check that the file is named exactly `.env`, not `.env.txt`. |
| `port is already allocated` or `address already in use`, naming port 8080 | Another program uses port 8080. In `.env`, change `TICKERLENS_PORT=8080` to `TICKERLENS_PORT=8081`, run `docker compose up -d`, and open http://localhost:8081. |
| The same error naming port 8000, 8001 or 8002 | Another program (often a developer tool) uses that port. Close it and run `docker compose up -d` again. |
| `The container name "/scrapper-container" is already in use` (or another name ending in `-container`) | Another TickerLens folder is still set up in Docker, usually the old one after an update. Run `docker compose down` in that folder, then try again. If that folder is gone, open Docker Desktop, go to **Containers** and delete the old TickerLens group (named after its folder, such as `tickerlens-main`). |
| The page opens, but key figures or news "could not be loaded" | The Finnhub key is wrong or has hit its limit of 60 requests a minute. Check the key in `.env`, wait a minute, and reload. `docker compose logs scrapper` shows the details. |
| "These figures may be out of date" | TickerLens could not reach its data provider, so it shows the last figures it saved. Reload later. |
| The AI says it is busy or over its limit | Free AI plans have limits. Wait a little and try again, or pick another model under **Advanced (optional)** in Settings. |
| Anything else | `docker compose logs` shows what each part of TickerLens is doing. Restarting Docker Desktop and running `docker compose up -d` fixes most problems. |

## For developers

To work on the code (run the frontend with hot reload, run the tests, or call
the API directly), see the [README](README.md) and the README in each service
folder.
