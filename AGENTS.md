# App Factory development agreement

- Mobile first; preserve iOS Safari usability, large touch targets and safe-area navigation.
- Never embed tokens or private account data in this public repository.
- Never persist plaintext tokens or private API responses. The optional credential vault may persist only authenticated ciphertext and required cryptographic metadata; never store the passphrase. No third-party scripts or telemetry.
- Use DOM textContent for API values, restrict API requests to api.github.com and, for sign-in only, the relay configured in sso.json (also listed in the CSP), and require explicit confirmation before writes.
- Keep token permissions minimal and never add destructive actions without explicit approval.
- Test syntax, API error paths, sign-out, mobile layout and regression behavior. Document unverified tests.
- Work in a branch and review PRs before merging.
