#!/usr/bin/env bash
# Creates a public GitHub repo from this folder and turns on GitHub Pages.
# Requires: git and the GitHub CLI (gh) signed in with `gh auth login`.
set -euo pipefail
cd "$(dirname "$0")"
REPO="${1:-naturva}"
USER_NAME="$(gh api user --jq .login)"
[ -d .git ] || git init -b main
git add -A
git commit -m "Naturva web prototype" || true
gh repo create "$USER_NAME/$REPO" --public --source . --remote origin --push
gh api -X POST "repos/$USER_NAME/$REPO/pages" -f "source[branch]=main" -f "source[path]=/" || true
echo
echo "Site (ready in about 1 minute): https://${USER_NAME,,}.github.io/$REPO/"
