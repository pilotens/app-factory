# App Factory

Mobile-first GitHub product control center. No server, npm installation or external browser dependencies are required.

## Installation on iPhone

1. Enable GitHub Pages in repository Settings → Pages → Build and deployment → Source → GitHub Actions.
2. Run the "Validate and publish" workflow if no deployment starts automatically.
3. Open the published HTTPS URL in Safari and use Share → Add to Home Screen.

## Authentication

Create a fine-grained personal access token in your own GitHub account. Limit it to repositories you want to manage. Grant Actions read, Issues read, Pull requests read, and relevant security alert read permissions as needed; Issues write is optional. Metadata read is normally granted automatically. Never grant repository contents write or administrative permissions for this app.

Use only a trusted deployment, a short token expiry, and 2FA on GitHub. Live repository data is held in memory only. An optional encrypted credential vault stores the token and issue-write preference in browser storage using AES-256-GCM and PBKDF2-SHA256 (600,000 iterations, random salt and IV). A strong unique passphrase of at least 12 characters is required to unlock on every new session. The passphrase is never stored. Use Lock to preserve the vault, or Forget connection to remove it. GitHub Pages projects on the same host share an origin; use a strong passphrase and limited token scopes. Browser storage may be cleared by iOS. A compromised deployment could still access a session token. Disconnect after use and revoke any exposed token. Never commit tokens, private repository metadata, or real API responses to this public repository.

## Scope

Portfolio listing, latest Actions runs, per-repository alerts/rulesets where API access permits, issues and PR links, and optional confirmed issue creation. No automatic AI agent, release publishing, or repo administration. Missing API data is not zero alerts. No offline live-data access.

## Validation

The workflow checks JavaScript syntax, parses the manifest, verifies referenced files, and publishes only from main. Physical iPhone and authenticated live API tests are not covered by this workflow.

### iPhone Passwords / Face ID

After saving an encrypted connection, add a credential in Apple Passwords for `https://pilotens.github.io/app-factory/`, username `app-factory-vault`, password your vault passphrase (not the GitHub PAT). When unlocking, use Password AutoFill and authenticate via Face ID if prompted. Automatic save prompts and standalone PWA AutoFill behavior depend on iOS; manual entry in Passwords is the fallback. This is Password AutoFill, not a native biometric or passkey integration.

## Personal Operations v2

Eight independent domains plus an unclassified inbox. Registry preferences are local to the browser and account; only repository IDs, category IDs and active/paused state persist. Paused hides jobs from the operations overview, not GitHub schedules. Unknown projects remain unclassified. GitHub actions and issues are shown from live data. The only approved manual job in this version is the private CTI repository's `cti-collect.yml`; it requires Actions write, while private report reading requires Contents read. Use a fine-grained token restricted to relevant repositories; no Contents write or administration permissions are necessary. Notion and OpenAI integrations must be set up in private workers, never in the public frontend. Other domain-specific pipelines are not yet implemented.

## Personal Operations v2.1

Favorite apps are shown on the home screen. Configure a normal HTTPS launch URL (no userinfo, query or fragment) to open the deployed application directly. URLs and favorite flags are kept as device-local preferences alongside category IDs; never enter credentials or sensitive links. Domain cards show active repositories and latest observed unsuccessful workflows, not service availability. CTI reports can be opened from home and Data & AI; optional integration status is read from the report itself. No additional external service is contacted by the dashboard.

## Personal Operations v2.2

Data & AI includes a read-only CTI connection check that dispatches the private CTI repository's `cti-integration-check.yml` on main. Actions write is required for dispatch; the actual check reads Notion schema and OpenAI model metadata, never writes pages or generates content. Its last run is shown separately from collection results. GitHub worker credentials are distinct from ChatGPT app connections. Set them in the private CTI repository only. Settings includes an in-place reload control. GitHub Pages address, manifest identity and existing vault/registry storage keys are preserved; normal deployments do not require reinstalling the web app. Reloading ends the active in-memory session.

## Personal Operations v2.3

The CTI report screen reads the automated `cti-results` report and the distinct, manually curated `reports/chatgpt-latest.json` on private CTI main, with separate provenance and statuses. The manual report can contain private Notion navigation links (only exact HTTPS app.notion.com page URLs). The public app never embeds workspace IDs, private data, or Notion credentials. The mobile token needs Contents read on CTI. Notion and GitHub worker access are separate; manual imports do not bypass the production activation gate.

## Personal Operations v2.4

The CTI run button explicitly requests public mode. This mode collects CISA KEV and writes a private report without Notion or OpenAI credentials. External enrichment remains separately gated in the CTI repository. Disabled external providers are expected in public mode, not failed integrations. The original installation and storage keys remain unchanged.

## Personal Operations v2.5

CTI displays independent source status, additional intelligence observations, and available CVSS/EPSS enrichment. GitHub collects public metadata only; analysis and Notion sync take place through ChatGPT's connected apps. Data & AI provides a copyable analysis prompt, not an automatic API call. No OpenAI/Notion API keys are needed. Existing installation and storage keys remain unchanged.

## Personal Operations v2.6

Cyber Intelligence now includes an editable prompt composer with scoped templates, explicit opt-in to publish results to Notion and App Factory, and clipboard handoff to ChatGPT. An optional ordinary ChatGPT conversation URL is saved locally per GitHub account; prompt text is kept only in the active app session and cleared on logout. The app does not send prompts via an undocumented URL or automatically submit messages into ChatGPT. Paste and send in ChatGPT; connector availability depends on the selected conversation. No API key, new installation or external prompt storage is required.

## Personal Operations v2.7

Cyber prompt composer remains visible even if the mobile GitHub token cannot access private CTI. The app probes the authenticated CTI repository directly when absent from the returned list, never bypasses permissions, and provides a diagnostic if it is unavailable. The Cyber view includes CTI even if local categorization differs. A same-origin public version.json check shows when a newer deployment exists; reloading is explicit and preserves the vault. Syncing data is distinct from updating app code.

## Personal Operations v2.8

CTI shows KEV and EPSS dates separately, catalog quality, evidence retrieval status and explicit reference correlation from the private evidence index. Individual analyst reviews are clearly separated from automated extraction. No prompt API keys or new installation.

## Personal Operations v2.9

CTI displays Talkback-first discovery, four complementary aggregators, candidate provenance, source status and deterministic review queue. Unknown dates remain unknown; discovery is not independent confirmation. No changes to app identity or storage.

## Personal Operations v3.0

The unified Intelligence Graph displays IOC candidates, official ATT&CK references and behavior hypotheses, group mentions, and historical source observations from the private CTI repository. Filter and drill down to document evidence. No automated blocking, attribution or external reputation claims. No new installation or AI credentials.

## Personal Operations v3.1

Cyber Intelligence includes a period-selectable CTI dashboard with daily archived reports (rolling 30 Swedish calendar days) and monthly summaries. Historical graphs read the selected snapshot, not the current graph. Analyst reports are loaded separately and visibly marked if missing or based on another run. Scheduled collector and ChatGPT tasks use existing private GitHub and Notion connections.

## Personal Operations v3.2

Daily detail uses the actual current Stockholm calendar month (28–31 days), not rolling 30 days. Monthly reports are retained and selected separately. During migration, older archive indexes remain readable and display their actual policy.

## Personal Operations v3.3

Opening private CTI from the repository cards opens the report dashboard directly. Repository administration remains a separate button. Reports can be refreshed without leaving the dashboard. Missing or inaccessible report sections show specific errors while available same-day data remains visible. Existing vault and installation unchanged.

## Personal Operations v3.4

CTI Notion reports have an independent card on Home, Apps and Data & AI even without GitHub authentication. The report database address is configured locally, never embedded in the public source. A strictly validated `#cti-notion=<32 hex page id>` setup link stores only the Notion page address and removes the fragment. Notion authenticates the user itself. The app does not fetch private Notion content or store Notion credentials. Manual AI prompt save targets Notion only. Private GitHub collection data remains a separate optional dashboard.

## Executive Control Center v4.0

The primary UI is a management dashboard, not repository admin. It reads a bounded authenticated presentation model from the owner's verified private `nexus-ops` repository, `main:dashboard/overview.json`. Notion remains authoritative for business tasks and reports; GitHub remains authoritative for code and collector artifacts. No direct Notion API key, public private-data embed, additional paid service, or new local storage of reports. Access requires the user's GitHub token to include read-only Contents for nexus-ops. The repository must exist, be private, and be explicitly authorized; a missing repo or missing permission is shown as a blocker, not empty success. App also uses authorized CTI archive metrics as fallback, clearly marked as collection-only. Reports refresh on sync, after foregrounding, and every five minutes during an unlocked foreground session. A 36-hour age warning and explicit errors distinguish stale snapshots. Full Notion pages remain linked. Deployment of the NEXUS integration requires owner approval under the NEXUS pilot protocol.

Snapshot schema: `appfactory.ceo.v1`, generated_at ISO datetime, projects [{name,domains,state,github,notion}], tasks [{id,title,status,owner,priority,url}], agents [{name,status,heartbeat,next,blockers,notion,github,url}], reports [{kind:daily|monthly|radar,period,title,summary,url,limitations,metrics:[{label,value}],bars:[{label,entries:[[name,number]],caption}],findings:[{title,assessment,confidence}]}], decisions [{title,description,url}], sources [{name,status,url}]. Keep private summary data minimized; exclude secrets, raw email, health/finance data, employer material and raw IOC values. Keep actual dates and source limitations. Never use public repository as data storage.

## App Factory v4.1 — optional trusted-device login

Superseded by v4.2 below. From Anslut, a user with a separately scoped read-only GitHub token may explicitly enable a seven-day persistent device session. Automatic restore after a full app close or reload uses AES-GCM with a non-extractable Web Crypto key in IndexedDB. A local non-secret marker must also be present. Explicit lock/logout revokes the marker synchronously and deletes the session record; other tabs lock on marker change. The session expires seven days after activation, does not slide automatically, and cannot perform POST requests through the app. A 401 invalidates the remembered session; transient sync errors do not. Existing password vault remains independent. This is a convenience option, not hardware-backed protection: malicious scripts on the shared origin can use the persisted key and recover the PAT. User must enforce read-only permissions in GitHub; the app cannot verify fine-grained PAT permissions. Do not enable on shared devices or for write-capable tokens. Browser storage eviction may require reconnecting. No token, key or private API response is published in the app source.

## App Factory v4.2 — automatic seven-day session

Every successful read-only login (new token or existing passphrase vault) starts a fixed seven-day device session. There is no activation button, checkbox or extra passphrase. Reopening, reloading, an iOS process exit and temporary network errors keep the session; reopening never extends it. Login is required again after expiry, explicit lock/logout, HTTP 401, or if the browser has cleared website data. This replaces the opt-in step in v4.1; the storage format and keys are unchanged, so an active v4.1 session keeps working until its original expiry.

Write access is never persisted. A login with write mode ("Skrivläge") stays in memory only, and the app refuses every POST unless write mode is active. Classic PATs that report write scopes through `X-OAuth-Scopes` are not persisted either. Fine-grained PATs do not report their permissions, so the app **cannot** verify that such a token is read-only: restrict it in GitHub.

Residual risk: the token is stored as AES-256-GCM ciphertext and its non-extractable key is in the same IndexedDB. Any script running on the shared origin `pilotens.github.io` (including other Pages projects there) can use that key and recover the token while the session exists. Without a passphrase there is no protection against someone who can open the app on an unlocked device. Use a short-lived, read-only, repository-limited token.

Browser integration test (synthetic credentials, mocked GitHub API): `node tests/browser/session.e2e.mjs` with Playwright and Chromium installed. It is not part of CI. Physical iPhone and WebKit are not covered.

## App Factory v5.0 — mobile-first control panel

Four destinations: **Hem** (what needs the owner, latest CTI, changes since the last visit, favourites), **Appar** (search, areas, launch, details, configuration), **Rapporter** (CTI by day or month, product radar, Notion, ChatGPT prompt) and **Drift** (NEXUS work queue, workflow runs, security, issues, data sources, separate GitHub/NEXUS/Notion status, write actions). Account, session and the single Notion address form are behind the account button.

- "Needs you" is ordered: registered decisions, blocked tasks, reviews owned by someone who is not a registered agent, failed runs, then that person's own P0 tasks. Nothing is inferred beyond the snapshot and GitHub.
- A report date is always one of: analysed, collected but not analysed, no report, or not readable (no access/offline/read error).
- Reports and tasks render before workflow runs are fetched. Background updates keep the view, focus, scroll and open sections, and wait while a dialog is open or text is being typed.
- "Dölj från översikten" replaces "pausad". It never stopped GitHub jobs; stored preferences are unchanged.
- "Sedan sist" stores only the time of the last visit (`app-factory:last-visit-v1`). No report or task content is persisted.
- Back (swipe or browser) closes an open report first, then returns to the previous view and position.
- App address, manifest, icon and all existing storage keys are unchanged.

Tests: `node --test tests/*.test.cjs`, and with Playwright/Chromium `node tests/browser/session.e2e.mjs` and `node tests/browser/ui.e2e.mjs`.

## App Factory v5.1 — approve work start

**Real approvals are not switched on.** The private side does not exist yet: `docs/nexus-approval.md` lists what it must do and what is missing. Until then the app shows what waits and links to the task in Notion.

- **Hem** lists up to two tasks under "Väntar på ditt godkännande"; **Drift → Arbetskö** lists all of them. The detail view shows who does the work, scope, expected result, consequences, unmet dependencies and the Notion page, and whether it concerns work start or review of a result. Only work start can be approved.
- This needs an optional `approval` object per task in the overview. Without it the app says that approval is unknown and links to Notion. It never guesses.
- Running, blocked, approved and finished tasks have no approve button. A task changed after approval asks again.
- "Godkänt i Notion" appears only after a confirmation for the same request, task and version. Lost connections and timeouts are shown as "Inget svar ännu".
- Approving needs a separate fine-grained token, typed or filled in for each decision. It is held only while the request is sent and is never stored. The seven-day session stays read-only. As with the session, a script on the shared origin `pilotens.github.io` could read a token while it is typed.
- Approval covers work start only, never purchases, messages, permissions, merge or publication.

Tests: `node tests/browser/approval.e2e.mjs` runs the flow in Chromium against a synthetic decision service (`tests/browser/approval-service.mjs`). It proves nothing about the real workflow, GitHub Actions, Notion, WebKit or a physical iPhone.

## NEXUS-024 — read times and a tidy decision view (local proposal on 5.0)

Builds on 5.0 (`e3fc468`) and keeps the read-only mode. Nothing from draft PR 21 that approves work or needs write access is included.

- **Three separate times.** The work queue shows when the overview was compiled and when this app read it; the CTI line shows when the collection was made. An overview under 36 hours old is only "recent": the app says that status is confirmed in Notion, never that it is current. Over 36 hours it is marked old.
- **Which collection a report analysed.** A report may carry `source_generated_at` (optional, schema stays `appfactory.ceo.v1`). Without it, the app reads a version stamp written in the report's own captions ("insamlingsversion …", "rapportversion …"). If a newer collection exists for the same day, the date reads "Äldre insamling analyserad, nyare data finns", with both times. If the version is unknown, it reads "Analys finns, källversion okänd". Counts from two collections are never added.
- **Unknown stays unknown.** If the overview could not be read (or the last refresh failed), a collected day reads "Insamlat, analysläge okänt", not "ej analyserat".
- **One prompt per page.** A decision and a task with the same Notion page become one prompt. The decision's reviewed text is shown as written; the task only adds `id · status · owner` on its own line, so newer task data cannot replace it. Several reports for one date are all listed; a later one never replaces another.
- **Replaced revisions.** For task IDs ending in `-R<n>`, the highest number is the active revision. Older revisions are never prompts and appear in the work queue under "Historik, ersatta revisioner" with what replaced them.
- **Review material.** The work queue lists the overview's `sources` under "Underlag och granskningspaket", with links (Notion pages and github.com only).

Tests: `tests/decisions.test.cjs` (synthetic data shaped like the 18 December overview: seven prompts on six pages before, five after), the 167/168-hour boundary in `tests/session.test.cjs`, and new browser scenarios in `tests/browser/ui.e2e.mjs` and `tests/browser/session.e2e.mjs`. Physical iPhone and WebKit are still not tested.

## App Factory v5.2 — sign in with GitHub (no token to type)

When `sso.json` names a relay, Settings shows **Logga in med GitHub**. The app shows an eight-character code and opens github.com/login/device; you paste the code and approve (GitHub Mobile asks for confirmation if github.com needs you to sign in). The app then receives a read-only user token from a GitHub App you own. The token lasts 8 hours and is renewed automatically with its refresh token; the pair is sealed in the same encrypted seven-day session as before. Lock ends it on the device. Writing (creating issues, approving work) still needs a token typed in below, as before.

GitHub's sign-in endpoints cannot be called from a web page (no CORS), so a tiny relay is needed. `worker/sso-relay.mjs` is a Cloudflare Worker (free plan) that only forwards the three device-flow calls with the app's public client ID. It holds no secret, stores nothing, and answers only `ALLOWED_ORIGIN`.

One-time setup:

1. github.com/settings/apps/new: any name, homepage `https://pilotens.github.io/app-factory/`, **Webhook off**, **Enable Device Flow on**, keep *Expire user authorization tokens* on. Repository permissions, all **Read-only**: Actions, Contents, Issues, Pull requests, Metadata, Dependabot alerts, Code scanning alerts, Secret scanning alerts. Create, note the **Client ID**, then *Install App* on the repositories App Factory should show. No client secret or private key is needed.
2. dash.cloudflare.com (free account): Workers & Pages → Create → Worker, paste `worker/sso-relay.mjs`, deploy. Under Settings → Variables add `CLIENT_ID` (step 1) and `ALLOWED_ORIGIN=https://pilotens.github.io`.
3. Put the worker URL (e.g. `https://app-factory-sso.<name>.workers.dev`) in `sso.json` as `relay`, and add the same origin to `connect-src` in the CSP of `index.html`.

Tests: `node --test tests/*.test.cjs` covers the relay and grant parsing; `node tests/browser/sso.e2e.mjs` covers sign-in, renewal, a 401 retry, decline, cancel, lock and a 320 px layout with a mocked relay. Not covered: a real GitHub App, a deployed worker and a physical iPhone.

## App Factory v5.3 — unlock with Face ID

After any read-only sign-in (token or GitHub sign-in), Settings shows **Face ID → Använd Face ID**. The app creates a passkey for `pilotens.github.io` in iCloud Keychain (Face ID once or twice) and asks it for a WebAuthn PRF value. HKDF turns that value into an AES-256-GCM key that exists only in memory; the sign-in is re-encrypted with it and the plain seven-day session is deleted. From then on, opening the app shows **Lås upp med Face ID** (Safari may prompt right away), for 30 days from when Face ID was turned on. A renewed GitHub sign-in token is re-sealed with the key held in memory.

- **Stronger than the seven-day session.** That session's key is usable by any script on the origin; the Face ID key cannot be produced without Face ID on this device. Only ciphertext, the credential ID and a random PRF salt are stored.
- **Lock** (Lås appen) keeps Face ID; the next open needs Face ID. **Logga ut och glöm**, **Stäng av Face ID**, a new sign-in, an expired period or GitHub answering 401 delete the Face ID sign-in. The passkey itself stays in Passwords (App Factory) and can be removed there.
- **Read-only only.** Write mode is still never stored.
- **Requirements.** iOS/iPadOS 18 or later (WebAuthn PRF for iCloud Keychain passkeys) and the real HTTPS address. Where PRF is missing the app says so and keeps the seven-day session.

Tests: `tests/faceid.test.cjs` (key derivation, 30-day period, tamper and wrong-key checks) and `node tests/browser/faceid.e2e.mjs` (Chromium virtual authenticator with PRF: turn on, reopen and unlock, lock, cancel, sign out, turn off, new sign-in, write mode, no-PRF device, 320 px with 200 % text). Not covered: Safari/WebKit, a physical iPhone and real Face ID.
