# Contributing to Local AI

## Who can push to `main`

| Role | `main` |
|------|--------|
| **Owner / admins** (`sumesh-s-dev`) | Push and merge **directly** (branch rules do not apply to admins). |
| **Everyone else** | **No direct push to `main`.** Open a PR → owner **Approve** → merge. |

## Contributors (not owner)

1. Branch from `main`: `git checkout -b your-name/short-description`
2. Commit and push **your branch** (not `main`).
3. Open a PR into `sumesh-s-dev/local-ai` `main`.
4. Wait for **@sumesh-s-dev** approval (CODEOWNERS).
5. Merge after approval (owner can merge from GitHub UI).

## Owner quick path

```bash
git checkout main
git pull
# edit …
git commit -am "message"
git push origin main
```

## Before any push

```bash
npm install
npm run build
bash install-ide-extension.sh   # optional
```

## Forks

Fork → branch on your fork → PR into our `main`.