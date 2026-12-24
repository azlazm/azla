#!/usr/bin/env bash
# Read-only environment check for AZLA. Changes nothing.
for tool in node npm git docker; do
  if command -v "$tool" >/dev/null; then echo "$tool: $("$tool" --version 2>&1 | head -1) ($(command -v "$tool"))"
  else echo "$tool: NOT FOUND"; fi
done
echo "current directory: $(pwd)"
[ -e "$HOME/projects/azla" ] && echo "WARNING: $HOME/projects/azla already exists" || echo "$HOME/projects/azla: not present"
