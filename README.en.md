[简体中文](README.md)　/　[**English**](README.en.md)　 · 　[MIT](LICENSE)

# Watch Assistant

Review sleep, exercise and changes in resting heart rate on a phone. Each installation serves one person and one source, either **Garmin China** or **Apple Health**. The dashboard and statistics run on your own server. The interface currently uses Chinese.

<img src="docs/dashboard.png" alt="Synthetic seven-day activity log, sleep chart and personal baseline" width="100%">

## Visit the aurora cabin

[Download this project as a ZIP](https://github.com/leoxin99/watch-asistant/archive/refs/heads/main.zip), extract it, then open **`fjord/index.html`** in a WebGL browser. The two travellers have simulated records. The game works offline without setup or API credentials.

<p><img src="fjord/cabin.webp" width="49%" alt="Two travellers wearing watches, a holographic display and a ginger cat by the stove"> <img src="fjord/harbor.webp" width="49%" alt="A white folded roof and a fishing boat under the aurora"></p>

- Tap a traveller, watch or the centre projector to browse days and seven-day trends. Tap the floor to move, drag to orbit and pinch to zoom. Pet the cat and look for three golden stars across both scenes.
- Open 档案 (records) to import your Watch Assistant `archive.json`. The second traveller can display a different file. Both are visible to anyone with access to the open window. Local imports and renames reset on reload.
- For current readings on a phone, deploy the private service below. Add `https://your-host/fjord` to the home screen. Opening the projection, returning to the foreground or selecting refresh reads the stored summary under the dashboard's existing access protection. Only the first slot updates automatically. Full details stay on the original dashboard.
- To share a single offline demo file, run `python fjord.py ../Tromso.html` from the project root. Rename it to `index.html` for static hosting. Never publish a personal snapshot.

[Personal snapshots, compact JSON and privacy](docs/fjord.md) · [Choosing a host and setting up Cloudflare DNS (Chinese)](docs/hosting.zh.md)

## Two steps to a phone dashboard

Use an always-on Linux host with Docker and Compose v2. Point a domain to the host and allow inbound TCP 80 and 443 for HTTPS. Substitute your hostname below. For a laptop trial, see [Local use](#local-use).

**1. Initialize on a private server terminal.** For Garmin, enter a [Garmin China personal API key](https://developer.garmin.com/gc-developer-program/personal/personal-api/) at the hidden prompt. For Apple, change `garmin` to `apple` in the last line.

```sh
git clone https://github.com/leoxin99/watch-asistant.git
cd watch-asistant
sh deploy.sh garmin watch.example.com
```

**2. Open the HTTPS address on your phone.** Sign in as `watch` with the generated password. Save it in your password manager and choose Add to Home Screen in Safari or your Android browser. Allow a few minutes for certificate issuance. Garmin starts at noon in Beijing or immediately if first launched after noon. Apple users also need the one-time permission setup below.

### Automatic Apple Watch imports

Sync the watch to Apple Health on iPhone. iOS requires on-device permission. This integration uses the third-party [Health Auto Export](https://help.healthyapps.dev/en/health-auto-export/automations) app. Automation features may require a paid plan.

1. Grant access to the desired sleep, step, heart rate, resting heart rate and workout data. Configure a REST API automation with POST and JSON at `https://watch.example.com/apple`. Set the `Authorization` header to `Bearer YOUR_UPLOAD_TOKEN` using the separate token generated during deployment.
2. Select daily aggregation with Summarize Data enabled for health metrics and Workouts v2 for workouts. If necessary, configure two rules with the same URL. Include the past seven days and test once manually. Verify HTTP 200 and the dashboard dates. Background delivery depends on iOS scheduling, battery, lock state and device sync. [JSON specification](https://help.healthyapps.dev/en/health-auto-export/export-format)

Repeated uploads merge by day or workout ID. Native ZIP and automated JSON exports use different workout identifiers. Use separate data directories for those workflows to avoid duplicates.

## What you can explore

<img align="right" src="docs/mobile.png" alt="Mobile insights with synthetic measurements" width="230">

- Tap any record or a bar in the 28-day sleep chart. Navigate by week or jump to a date.
- Compare the past three resting heart rates with a personal baseline from the preceding 28 days. See the values and a review prompt after three consecutive elevated readings.
- Inspect the rank correlation between sleep duration and resting heart rate on the wake date. It requires at least 21 valid pairs in 42 days. This exploratory association cannot establish cause.
- Review running laps, strength sets and available Garmin details. Long sessions retain their original values alongside an estimate or review flag.

Both screenshots use synthetic data. [Methods and papers](docs/analysis-methods.md) · [Data quality](docs/data-quality.md)

<br clear="right">

## Sync and privacy

| Component | Behavior |
| --- | --- |
| Garmin | Sync to Garmin Connect first. The server runs once daily at 12:00 Beijing time, covering seven complete days, today's sleep, missed dates and outstanding gaps. A started day is skipped on restart. |
| Apple | The iPhone pushes daily sleep, steps, heart rate range, resting heart rate and v2 workouts. Missing dates remain unknown. |
| Weekly dashboard | The visible page checks the server version every minute and on return to the foreground. A change reloads the dashboard. |
| Storage | Configuration and health records reside under `/data` in the private `watch-data` Docker volume. HTTPS protects transit. Use host disk and backup encryption for storage. Host administrators can read the files. Viewers can access full history and potentially location traces. |

Choose a single source per installation to avoid counting mirrored workouts twice. GitHub hosts source, documentation and synthetic screenshots. The service needs no OpenAI API key, email relay or GitHub Actions. Keep private configuration, exports and generated HTML out of public repositories. Optional Codex private Pages store summaries in the selected account.

## Local use

Use Python 3.12 and choose one source. The default directory is `~/.watch-assistant`. Set `WATCH_DIR` to choose another private location outside the repository.

```sh
python -m pip install -r requirements.txt
python watch.py garmin
python watch.py sync
python watch.py serve
```

For Apple, install the same dependencies, select Health → profile → Export All Health Data on iPhone and copy the ZIP to your computer.

```sh
python watch.py apple
python watch.py import /path/to/export.zip
python watch.py serve
```

Open `http://127.0.0.1:8787` as `watch`. Find the password in the private directory's `config.json`. The ZIP importer selects records with Watch in their source or device information, assigns sleep segments beginning at or after 18:00 to the next date and removes overlapping intervals. Review naps, shifts and multiple devices. The app uses Beijing dates and preserves Garmin device-local workout starts. Local service stops when the computer is off.

## Operations

- Check `docker compose ps` and `docker compose logs --tail 30 watch`. Review `sync.pending` in the server's `/data/archive.json` for gaps. Unresolved dates carry into the next noon run.
- Back up the volume before updating. Run `git pull --ff-only` then `docker compose up -d --build`. Use `docker compose restart` for a restart. Removing the data volume deletes its credentials and records.
- The [original Chinese guide](docs/local-guide.zh.md) covers offline scripts, optional FIT data, Windows and email migration.
