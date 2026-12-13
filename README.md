# App Factory

Mobile-first GitHub product control center. No server, npm installation or external browser dependencies are required.

## Installation on iPhone

1. Enable GitHub Pages in repository Settings → Pages → Build and deployment → Source → GitHub Actions.
2. Run the "Validate and publish" workflow if no deployment starts automatically.
3. Open the published HTTPS URL in Safari and use Share → Add to Home Screen.

## Authentication

Create a fine-grained personal access token in your own GitHub account. Limit it to repositories you want to manage. Grant Actions read, Issues read, Pull requests read, and relevant security alert read permissions as needed; Issues write is optional. Metadata read is normally granted automatically. Never grant repository contents write or administrative permissions for this app.

Use only a trusted deployment, a short token expiry, and 2FA on GitHub. Tokens and live repository data are held in memory only, not persisted by the app. A compromised deployment could still access a session token. Disconnect after use and revoke any exposed token. Never commit tokens, private repository metadata, or real API responses to this public repository.

## Scope

Portfolio listing, latest Actions runs, per-repository alerts/rulesets where API access permits, issues and PR links, and optional confirmed issue creation. No automatic AI agent, release publishing, or repo administration. Missing API data is not zero alerts. No offline live-data access.

## Validation

The workflow checks JavaScript syntax, parses the manifest, verifies referenced files, and publishes only from main. Physical iPhone and authenticated live API tests are not covered by this workflow.
