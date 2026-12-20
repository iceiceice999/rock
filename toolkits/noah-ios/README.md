# Noah for iPhone

SwiftUI client for [Noah](https://avoado.si/noah). Requires iOS 17 or later. The XcodeGen spec uses the app identifier `si.avoado.noah` and iPhone-only destinations. Apple's existing registration and App Store name availability must be checked before signing.

## Build and verify

Run from this directory with Xcode 26 and XcodeGen available.

```sh
bash prepare.sh
open Noah.xcodeproj
bash verify.sh
bash Release/ship.sh check
```

The project resolves artwork from this repository's public brand and assigned-clips directories. The exported Noah-Xcode.zip already contains the generated project and media. Open the project directly when using that archive. The verification script builds the Release device target without signing, builds tests and a simulator app, runs the test journey on two available phone sizes and exports diagnostics and screenshots under Build/Export. It uses an isolated derived-data directory, so Finder metadata from synced folders cannot interfere with simulator signing. A simulator app is only suitable for Simulator.

## Shared computing

The app uses the existing Noah participant at /noah/shared-compute/embed?app=ios&v=1.0.0. Its isolated WKWebView sends only validated state to Swift. A visible foreground participant, power, thermal and unmetered Wi-Fi gates are required. The optional Control Center extension uses an authenticated OpenIntent on iOS 18+. Select the same signing team for Noah and NoahControl. An opt-in local notification can be invoked by the Charger personal automation. See SUPPORT.md for setup. Test on a physical phone for locked-device delivery, control dispatch, eSIM session, eligibility and server acceptance. Do not infer workload success from the participation preference.

## What runs where

- Discover uses the production anonymous directory, current topic ids, query, ordering and cursor pagination. Search submission, saved items, hiding a listing, recents, sharing, the filter bar, detail and navigation are native. The seed selection consists of labeled snapshots of public listings for an unavailable directory.
- The twelve small agents and three additional tools run in Swift. The local suggestions and parsers may differ from the Web implementation. They require no credentials. Timers pause in the background and stop on exit.
- Eve requests explicit confirmation for each transfer. A separate ephemeral session uses the existing guest session and scoped consultation APIs. Drafts and answers live in memory. The native chat does not automatically start a job. Cancel stops waiting locally and cannot recall a transmitted request.
- Web-specific features including account access, cloud execution, results, connected services and community remain in Safari Services. These Safari destinations do not expose cookies or JavaScript to the app. Web state, app bookmarks and native Eve sessions are separate. This client does not implement cloud purchase or entitlement logic.
- A local visibility filter supplements the server catalog. The report button opens an email draft. Review moderation coverage, content rights, privacy retention, geographic availability and any commerce linked from the browser before distribution.

## Submission

This is a manual-release workflow. It never accepts agreements or publishes an approved app. The CLI is [App Store Connect CLI](https://github.com/rudrankriyam/App-Store-Connect-CLI). No signing keys, Apple logins or review contact details belong in this repository.

With the correct authenticated team, the release operator can run `bash Release/ship.sh` followed by the appropriate action. Use `register` for a missing record, `metadata` after the policy and support pages are live, then `review-notes`. When no review detail exists, set CREATE_REVIEW_DETAIL=1 with the verified REVIEW_FIRST_NAME, REVIEW_LAST_NAME, REVIEW_PHONE and REVIEW_EMAIL environment values. Use `upload` with DEVELOPMENT_TEAM and an unused BUILD_NUMBER. Check the real screenshots before using `screenshots` with a locale-organized SCREENSHOTS directory and matching DISPLAY_TYPE. Complete Apple's product-specific ratings, category, privacy disclosures, content rights, copyright, price and territories in App Store Connect. Run `validate`, then `submit` with the same BUILD_NUMBER. The script filters by app, version, platform and build, sets manual release and calls the current review submission API through asc. Check the returned Apple status with `status`.

[Support](SUPPORT.md) · [Privacy](PRIVACY.md)

## Simulator debugging with MCP

Use a dedicated, booted iPhone Simulator and a Debug build. The server is compiled only for Debug Simulator builds without the PRODUCTION flag. It is opt-in per launch. Use a new secret for each session and avoid printing or storing it. The example assumes a single booted simulator.

```sh
bash prepare.sh
xcodebuild -project Noah.xcodeproj -scheme Noah -configuration Debug \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath "$PWD/Build/DerivedData" build
xcrun simctl install booted Build/DerivedData/Build/Products/Debug-iphonesimulator/Noah.app
export NOAH_MCP_TOKEN="$(openssl rand -hex 32)"
SIMCTL_CHILD_NOAH_MCP_TOKEN="$NOAH_MCP_TOKEN" xcrun simctl launch booted si.avoado.noah -LocalCatalog
python3 Scripts/check-debug-mcp.py
```

Point an MCP client at `http://127.0.0.1:18765/mcp` using `NOAH_MCP_TOKEN` as the bearer token. Keep Noah foregrounded. Use the HTTP POST transport with JSON responses, a Content-Length header and a maximum of 16 KiB of JSON. Browser origins other than the exact loopback origin are rejected. Only one simulator may use this port at a time. The smoke check resets the simulator fixtures.

1. Initialize, then use `tools/list` and `get_debug_state`. Copy the returned `instance_id` into every write. Read it again after relaunch or returning to the foreground.
2. Change `plugged`, `wifi`, `low_power` or `hot` using the four device tools. The compute panel uses the normal pause checks. Its web participant is disabled throughout this session.
3. Select a test response (`success`, `failure`, `timeout`) with `mock_agent_response`. Send a sample message through Eve in the simulator. The fixture returns local data, and each success advances an in-memory counter. Directory requests use the local fallback.
4. Call `simulate_worker_failure` and `restart_simulated_worker` to exercise the interruption. Read `get_job_checkpoint` to verify the counter survives. Use `simulate_approval_wait` to exercise the user confirmation dialog in Eve. The MCP client cannot grant approval. `reset_debug_state` clears only the fixture.

This local simulation does not read or modify cloud Work records. External web destinations opened separately in Safari are outside the fixture. To finish, terminate the simulator app and discard the token.

```sh
xcrun simctl terminate booted si.avoado.noah
unset NOAH_MCP_TOKEN
```
