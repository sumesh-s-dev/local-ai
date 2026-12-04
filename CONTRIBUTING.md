# Contributing to Local AI

## `main` is protected

**No direct pushes or merges to `main`.** All changes go through a pull request.

1. Branch from `main`: `git checkout -b your-name/short-description`
2. Commit your work.
3. Open a PR on GitHub: **sumesh-s-dev/local-ai**
4. Wait for **at least one approving review** (maintainer approval).
5. Merge via GitHub after approval (squash or merge commit — your choice on the PR).

Branch protection on `main`:

- Pull request required before merge
- 1 approving review required
- Stale reviews dismissed on new pushes
- Conversation must be resolved before merge
- Force push and branch delete disabled
- Rules apply to admins too (`enforce_admins`)

## Local build before opening a PR

```bash
npm install
npm run build
bash install-ide-extension.sh   # optional smoke test in Cursor/VS Code
```

## Forks

Fork the repo, push to your fork, open a PR **into** `sumesh-s-dev/local-ai` `main`.