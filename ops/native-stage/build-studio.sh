#!/usr/bin/env bash
# Remote build machine only. Build the checked-in sources; never send untracked files.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
revision=$(git rev-parse --verify 'HEAD^{commit}')
git archive --format=tar "${revision}:frontend" | docker build \
  --platform linux/amd64 --file Dockerfile \
  --label "org.opencontainers.image.revision=$revision" \
  --build-arg NEXT_PUBLIC_API_URL=/api \
  --build-arg REACT_APP_API_URL=/api \
  --build-arg NEXT_PUBLIC_ENVIRONMENT=staging \
  --build-arg NEXT_PUBLIC_SUPABASE_URL=https://owner.produs-stage.test:18443 \
  --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY=produs-stage-browser \
  --build-arg NEXT_PUBLIC_MOCK_AUTH_ENABLED=false \
  --build-arg NEXT_PUBLIC_SOCIAL_PROVIDERS= \
  --tag "produs-native-stage-studio:$revision" -
