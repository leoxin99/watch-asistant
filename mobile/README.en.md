[简体中文](README.md)　·　**English**

# Wrist · 腕记

Check sleep and activity, inspect a workout down to one set, and log an estimated meal from a photo. Start on iPhone. Pair the WeChat Mini Program only if you want to see your records there.

![Today, Training and Trends in an offline preview with synthetic data](docs/Overview.png)

This is a **development source package**. The interface is in Simplified Chinese. The screenshots above use the WeChat templates with synthetic records. The iPhone app uses SwiftUI, HealthKit and SceneKit. The native Mini Program uses WXML, WXSS and WebGL. Both run the same local analysis engine and can connect to one optional private service.

## Open the hosted dashboard

[Try Wrist in your browser](https://xinlei99.com/wrist/). It starts with simulated records. Open the source menu to load a single-person Watch Assistant archive into tab memory. Export an encrypted copy before closing the tab. The public demo does not connect to wearables or upload meal pictures. On iPhone, use Share → Add to Home Screen.

## Pick a starting point

| Goal | What to open | Requirements |
| --- | --- | --- |
| Try it offline | `Wrist-Demo.html` from the download | Unzip and open in a browser with JavaScript enabled. The six-page preview resets on reload and has no real photos or pairing |
| See your watch data | `ios/Wrist.xcodeproj` | Mac, Xcode, signing with HealthKit support and iPhone on iOS 17+ |
| Run the Mini Program demo | Import the **whole mobile directory** in WeChat DevTools | The root contains `project.config.json`. A real AppID is needed for device integration |
| Sync across devices | Pair the two clients with the same private profile | Your own HTTPS origin, WeChat request domain and privacy declarations |
| Recognize a meal in WeChat | [Deploy the CloudBase function](docs/CLOUDBASE.md) | A Mini Program AppID, a CloudBase environment and one hosted vision provider |
| Use recognition on both clients | Enable a provider on your private service | Qwen, DeepSeek, GLM or Boohee access and an approved use case |

The development bundle includes an offline preview and a [local model cost calculator](docs/vision-cost.html). The [Boohee calculator](docs/cost.html) starts without a guessed price. See [provider pricing, methodology and privacy](docs/VISION.md).

## iPhone in two steps

1. Keep the folder together. With a current stable Xcode, open the project, choose the **Wrist** target and a unique bundle identifier, set your Team in **Signing & Capabilities**, then check HealthKit and Background Delivery. Select the **Wrist** scheme, connect your iPhone and run.
2. Check that the watch has synced to Apple Health on the phone. In Wrist, tap the watch icon → **连接 Apple 健康** and choose the data types to share with the app. Pull down on Today to refresh after unlocking.

Reading and analysis work locally with no server or API key. HealthKit can include other authorized sources alongside Apple Watch. Delivery is scheduled by iOS. A locked device, missing permissions, offline use or watch sync delays can affect freshness. The app requests read access only. Alternatively import a single Watch Assistant JSON snapshot with **导入个人手表归档**. Use a single source at a time. This app does not change the existing Garmin schedule.

## Private service for two devices

Run the following commands inside `mobile/` on your private server with Python 3.12. Use a dedicated non-root account. Keep the profile ID in a private place. Each `init` creates a new profile.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r service/requirements.txt
OWNER="$(python -m service init)"
printf '%s\n' "$OWNER"
python -m service serve
```

Run a trusted HTTPS reverse proxy in front of `127.0.0.1:8787`. Adapt [service/Caddyfile](service/Caddyfile) to your own registered domain. Keep request bodies, headers and access logs out of diagnostics. Configure this origin as a WeChat `request` legal domain and complete platform privacy declarations. In another terminal with the same account, working directory and virtual environment, restore `OWNER` to the ID printed earlier.

```sh
python -m service pair "$OWNER" ios https://wrist.example.org
python -m service pair "$OWNER" wechat https://wrist.example.org
```

Replace the example domain. Each command outputs a full line for one platform, valid for ten minutes and a single redemption. In each client's watch menu, paste its own line, check the origin and confirm. On iPhone, independently enable **同步到个人服务器与微信**. Check that both profile suffixes match. Pull down in WeChat and verify the cutoff date. WeChat can edit meals and training notes. Only the phone can publish a watch archive. A paired phone can also use photo recognition while archive sharing is off.

Each profile is for one person. Repeat `init` for each additional person. The server stores encrypted payloads and operational metadata under `~/.wrist-mobile` by default. The server operator has decryption access. Store the master key separately for production, for example by passing `--keyfile /absolute/private/path/master.key` before **every** subcommand starting with `init`. Keep the key and backups outside all repositories. A lost key cannot be recovered. Revoke a client with `python -m service revoke "$OWNER" wechat` or substitute `ios`. Pausing sync retains existing copies. Use **删除服务器档案及所有配对** on iPhone to erase the server profile and revoke both clients. Local copies and independent backups require separate removal.

## Standalone WeChat meal logging

Import the folder with `project.config.json`. The demo runs without keys. For real meals use your own Mini Program AppID, select its CloudBase environment and create a server-only `wrist_quota` collection. Deploy `cloudfunctions/wristMeal` with cloud dependency installation, no HTTP trigger, and a Node.js 18+ runtime. Use `index.main`, a 35-second timeout and 512 MB if available. Disable request and response payload logging.

On the server, set `WRIST_APP_ID` and choose exactly one provider with `WRIST_PROVIDER`. Use `qwen` with `DASHSCOPE_API_KEY` (Beijing), `deepseek` with `DEEPSEEK_API_KEY` or `glm` with `ZHIPU_API_KEY`. Leave `WRIST_ALLOWED_IDS` empty until each trusted user copies their enrollment hash from the watch menu under **启用微信云识餐**. Add the approved hashes as a comma-separated list and check access again. Never ship a key in a client. Default limits apply to submitted photos, including failures, and are independent of the private service limits.

The standalone diary uses memory or opt-in WeChat encrypted storage. It does not sync watch records. Leaving this mode clears this device's saved meals after confirmation. Validate on real devices and check privacy, legal and platform requirements before publishing.

## Meals, training and trends

For the shared HTTPS service choose one provider, for example `python -m service serve --enable-photo --provider qwen`. The service reads a key from the environment or a hidden terminal prompt. Keep `cloudfunctions/wristMeal/foods.json` and `vision.json` alongside the service even when not running CloudBase. Only exact matches to 20 single-food names use reference nutrients from USDA FoodData Central. Other values are estimates. Missing values stay missing. The legacy Boohee option is described next.

![Meal recognition, portion adjustment and local recomputation](docs/Meal.png)

After checking [Boohee's terms](https://api.boohee.com/open-interface/v1/string/market_page?title=boohee_ai_service) and price in [the console](https://ai.boohee.com/console/), restart the service with `python -m service serve --enable-photo --daily 6 --monthly 100 --global-monthly 200 --checks 6`. Enter the key at the hidden prompt or inject `BOOHEE_API_KEY` on the server only. One explicit photo submission can trigger up to six detail queries. Verify separate query charges and quotas. `python -m service usage` reports local monthly attempt totals. No live paid recognition has been verified in this build.

Use **拍照记餐** to photograph one person's meal. Confirm before sending a redrawn photo to the server and the named provider. Review the meal slot and ingredients. Enter total net grams only if known. The app rescales energy, protein, carbohydrates, fat and dietary fiber locally. Unknown nutrients stay unknown. The image cannot establish oil content, portions or medical suitability. Read [the provider privacy policy](https://api.boohee.com/open-interface/v1/string/market_page?title=boohee_ai_privacy) before submitting.

![Inspect the source, correct a single set, and verify the total](docs/Training.png)

Review individual workouts, pulse, pace when applicable and the muscle diagram. Add sets when Apple Health only supplies a session total. Adjust a single set or an entire group without overwriting the source. Tap a date on a 7, 28 or 90 day chart. The app uses Asia/Shanghai days. The sleep baseline excludes the current night. Activity summaries use completed days. The early versus late strength comparison requires at least five valid nights in each group. Associations are descriptive. Missing readings never imply a rest day.

## Development

- `ios/` contains SwiftUI, HealthKit, local storage and Swift tests. Keep `miniprogram/` beside it since Xcode copies the bundled engine, mesh and demo meal from there.
- `shared/` contains calculations and conflict resolution. Rebuild with `python3 scripts/bundle.py` using esbuild 0.25.12.
- `service/` contains the optional API, encrypted storage and photo adapter. `tests/` and `scripts/` provide synthetic checks, local TLS integration and the preview builder.
- Install `tests/requirements.txt` and esbuild 0.25.12 plus miniprogram-compiler 0.2.3 for development. Run `bash scripts/check.sh`. On a Mac run `bash scripts/check-apple.sh` for an unsigned simulator build. Real HealthKit permissions, WeChat devices, API billing and submission reviews remain release checks.

[Setup](docs/SETUP.md) · [Costs](docs/PRICING.md) · [Analysis](docs/METHODS.md) · [Privacy](docs/PRIVACY.md) · [Validation](docs/VALIDATION.md) (Chinese)

Original code is under [MIT](LICENSE). See [notices](NOTICE.md) for adapted BodyParts3D material, external services and other licenses.
