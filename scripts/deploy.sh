#!/usr/bin/env bash
# Checks everything, then deploys to Vercel. Stops at the first problem.
set -euo pipefail
cd "$(dirname "$0")/.."

for name in NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY LIVEKIT_URL LIVEKIT_API_KEY LIVEKIT_API_SECRET SUPABASE_SERVICE_ROLE_KEY; do
  grep -q "^$name=." .env.local || { echo "Missing $name in .env.local"; exit 1; }
done
for dep in livekit-client livekit-server-sdk @livekit/components-react @supabase/supabase-js server-only; do
  [ -d "node_modules/$dep" ] || { echo "Missing package $dep. Run: npm install livekit-client @livekit/components-react @livekit/components-styles livekit-server-sdk @supabase/supabase-js server-only"; exit 1; }
done

rm -rf .next
npm run typecheck
npm run lint
npm test
npm run build
npx vercel --prod
