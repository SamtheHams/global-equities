# Global Equities Command Centre: setup

You do this once. It takes about 15 minutes of clicking, then roughly an hour of waiting for the first run.

## What goes where

After unzipping `global-equities.zip` you have:

| Item | Where it goes in the repo |
|---|---|
| `package.json` | top level |
| `README.md` | top level |
| `scripts` folder (8 files) | `scripts/` |
| `site-src` folder (4 files) | `site-src/` |
| `data` folder (1 file, `sp500.csv`) | `data/` |
| `daily.yml.txt` | **not uploaded as it is.** You paste its text into a new file in step 4 |

Do not rename files or move the scripts to the top level.

## Steps

**1. Create the repo.** Go to https://github.com/new. Repository name: `global-equities`. Choose **Public**. Tick nothing else. Press **Create repository**.

**2. Turn on the two settings. Do this before anything runs.**
- **Settings → Actions → General**, scroll to **Workflow permissions**, choose **Read and write permissions**, press **Save**.
- **Settings → Pages**, under **Build and deployment**, set **Source** to **GitHub Actions**.

**3. Upload the files.** On the repo's **Code** tab, press **uploading an existing file** (or **Add file → Upload files**). Open the unzipped folder, select `package.json`, `README.md`, `scripts`, `site-src` and `data`, and drag them all into the browser window together. Leave out `daily.yml.txt`. Wait for the list to show names like `scripts/fetch.mjs`, then press **Commit changes**.

**4. Add the schedule file.** **Add file → Create new file**. In the name box type exactly:

    .github/workflows/daily.yml

Each `/` you type makes a folder. Open `daily.yml.txt` in Notepad or TextEdit, select all, copy, paste it into the large box, and press **Commit changes**. The first line must be `name: Update dashboard`, with nothing above it.

**5. Add your contact email for the SEC (recommended).** **Settings → Secrets and variables → Actions → New repository secret**. Name: `SEC_CONTACT_EMAIL`. Secret: your email address. The SEC asks automated users to identify themselves. A secret is not visible to the public. Without it, 5-year growth and 5-year valuation bands for US stocks stay NA or short.

Two optional secrets add more second-source checks, both with free keys: `FRED_API_KEY` (index closes, https://fred.stlouisfed.org/docs/api/api_key.html) and `ALPHAVANTAGE_KEY` (Mag 7 and SPY closes, 8 of its 25 free requests a day).

**6. First run.** **Actions** tab → **Update dashboard** → **Run workflow** → **Run workflow**. Leave the tick box empty. The first run downloads everything and can take 60 to 90 minutes. Later runs are much shorter.

**7. Open the page.** When the run shows a green tick, your dashboard is at:

    https://YOUR-USERNAME.github.io/global-equities/

Bookmark it. It updates after each run with nothing for you to do.

## If something goes wrong

| What you see | What to do |
|---|---|
| Red cross at "Save the data to the repo" | Step 2, workflow permissions, was missed. Fix it and run again |
| Red cross at "deploy" or "configure-pages" | Step 2, Pages source, was missed. Fix it and run again |
| `Cannot find module .../scripts/fetch.mjs` | The scripts were uploaded to the top level. They must be inside `scripts/` |
| "Invalid workflow file" | Something was pasted above `name: Update dashboard` in `daily.yml` |
| Many `FAIL` lines with 429 or "Too Many Requests" | Yahoo is limiting GitHub's servers. Wait a few hours and run again. The old page stays up and the next run continues where this one stopped |
| Some stocks show NA | Open the **Sources** page of the dashboard. It lists what failed and why |

## Good to know

- GitHub starts scheduled runs late when it is busy, sometimes by hours. The page always shows the date of the close it is using. Bars from a session that is still open are thrown away, so a late or early run never shows a half-day price as a close.
- `data/_summary.json` has rows, last date and any error for every ticker.
- `data/snapshots/` gets one file per trading day from the first run onwards. Do not delete it: the forward backtest depends on it.
- Your rules, notes and decisions are stored in your browser, not in the repo. Use **Back up or move my rules** on the Stock analysis page to copy them.
- To change the European list, edit `scripts/universe.mjs`. The S&P 500 list refreshes itself weekly.

## Licensing: please read

- Yahoo has no official free data service. `yahoo-finance2` is an unofficial tool, and Yahoo's terms restrict automated collection, commercial use and redistribution without permission. A public repo and a public page also make the data visible to others. Treat this as personal research. For work or client use, get a licensed feed and ask your compliance team first.
- The S&P 500 list comes from Wikipedia by way of github.com/datasets/s-and-p-500-companies (CC BY-SA 4.0).
- SEC, US Treasury and ECB figures are official public data.
- Nothing here is investment advice.
