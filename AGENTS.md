# App Factory development agreement

- Mobile first; preserve iOS Safari usability, large touch targets and safe-area navigation.
- Never embed tokens or private account data in this public repository.
- Do not persist tokens or private API responses. No third-party scripts or telemetry.
- Use DOM textContent for API values, restrict API requests to api.github.com, and require explicit confirmation before writes.
- Keep token permissions minimal and never add destructive actions without explicit approval.
- Test syntax, API error paths, sign-out, mobile layout and regression behavior. Document unverified tests.
- Work in a branch and review PRs before merging.
