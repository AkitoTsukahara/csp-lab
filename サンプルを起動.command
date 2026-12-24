#!/bin/zsh -l
cd -- "${0:A:h}" || exit 1
export PATH="$HOME/.local/share/mise/shims:$HOME/.nodenv/shims:/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null || ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 22 ? 0 : 1)'; then
  echo "Node.js 22 以上を用意してください。"
  exit 1
fi
exec node server.mjs --open
