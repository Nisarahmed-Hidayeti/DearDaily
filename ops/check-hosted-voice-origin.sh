#!/usr/bin/env bash
set -euo pipefail

# Safe, credential-free production probe. Never uploads or reads private media.
endpoint='https://tauqionxprutoahymjgu.supabase.co/functions/v1/voice-gateway'
check() {
  local label=$1 origin=$2 expected=$3 actual
  actual=$(curl --silent --show-error --output /dev/null --write-out '%{http_code}' \
    --max-time 15 --request POST --header "Origin: $origin" "$endpoint")
  if [[ $actual != "$expected" ]]; then
    printf 'FAIL %s: HTTP %s (expected %s)\n' "$label" "$actual" "$expected" >&2
    return 1
  fi
  printf 'PASS %s: HTTP %s\n' "$label" "$actual"
}

check official_domain_without_session 'https://deardaily.blog' 401
check unapproved_origin 'https://unapproved.example' 403
