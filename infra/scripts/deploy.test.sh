#!/usr/bin/env bash
# Tests for infra/scripts/deploy.sh against a fake `docker` (CI: bash infra/scripts/deploy.test.sh).
# The fake answers the calls deploy.sh makes and logs every call, so the tests check what the script removes.
set -euo pipefail
script="$(cd "$(dirname "$0")" && pwd)/deploy.sh"
failures=0

# Lays out <dir>/infra with deploy.sh, .env and .last-good-tag = old1, and a fake docker in <dir>/bin.
# FAKE_UP_FAILS_FOR=<tag> makes "compose up" fail for that tag; FAKE_RM_FAILS_FOR=<tag> makes "image rm" fail for it.
setup() {
  local dir="$1"
  mkdir -p "$dir/infra/scripts" "$dir/bin"
  cp "$script" "$dir/infra/scripts/deploy.sh"
  echo 'MONGO_INITDB_ROOT_USERNAME=x' > "$dir/infra/.env"
  echo old1 > "$dir/infra/.last-good-tag"
  cat > "$dir/bin/docker" << 'FAKE'
#!/usr/bin/env bash
echo "docker $*" >> "$FAKE_LOG"
case "$*" in
  "compose -f docker-compose.prod.yml up "*) [[ "$DEPLOY_IMAGE_TAG" != "${FAKE_UP_FAILS_FOR:-}" ]] ;;
  "compose -f docker-compose.prod.yml config --images"*)
    printf '%s\n' mongo:8 "ghcr.io/acme/nashi-v2-backend:$DEPLOY_IMAGE_TAG" "ghcr.io/acme/nashi-v2-web:$DEPLOY_IMAGE_TAG" ;;
  "image ls ghcr.io/acme/nashi-v2-"*)
    for t in new old1 old2 old3 '<none>'; do echo "$3:$t"; done ;;
  "image rm "*) [[ "${3##*:}" != "${FAKE_RM_FAILS_FOR:-}" ]] ;;
esac
FAKE
  chmod +x "$dir/bin/docker"
}

# run <dir> <tag> [VAR=value...]: the extra variables go to the fake docker.
run() {
  local dir="$1" tag="$2"
  env "${@:3}" PATH="$dir/bin:$PATH" FAKE_LOG="$dir/calls.log" "$dir/infra/scripts/deploy.sh" "$tag" > "$dir/out.log" 2>&1
}

check() {
  if eval "$2"; then echo "ok - $1"; else echo "not ok - $1"; failures=$((failures + 1)); fi
}

t="$(mktemp -d)"
setup "$t/good"
run "$t/good" new && status=0 || status=$?
removed="$(grep '^docker image rm ' "$t/good/calls.log" | sort | tr '\n' ' ' || true)"
check 'a good deploy exits 0' '[[ $status == 0 ]]'
check 'a good deploy removes the older images of backend and web' \
  '[[ "$removed" == "docker image rm ghcr.io/acme/nashi-v2-backend:old2 docker image rm ghcr.io/acme/nashi-v2-backend:old3 docker image rm ghcr.io/acme/nashi-v2-web:old2 docker image rm ghcr.io/acme/nashi-v2-web:old3 " ]]'
check 'it keeps the new tag and the previous good tag (the rollback target)' \
  '! grep -E "image rm .*:(new|old1)$" "$t/good/calls.log"'
check 'it never touches images of other services' '! grep -E "image (ls|rm) mongo" "$t/good/calls.log"'
check 'it clears untagged leftovers' 'grep -qx "docker image prune -f" "$t/good/calls.log"'
check 'it says how many images it removed' 'grep -qx "Removed 4 old images" "$t/good/out.log"'

setup "$t/failed"
run "$t/failed" new FAKE_UP_FAILS_FOR=new && status=0 || status=$?
check 'a failed deploy exits 1' '[[ $status == 1 ]]'
check 'a failed deploy removes no images' '! grep -qE "^docker image (rm|prune)" "$t/failed/calls.log"'

setup "$t/busy"
run "$t/busy" new FAKE_RM_FAILS_FOR=old2 && status=0 || status=$?
check 'an image that cannot be removed does not fail the deploy' '[[ $status == 0 ]]'
check 'it counts only the images it removed' 'grep -qx "Removed 2 old images" "$t/busy/out.log"'

rm -rf "$t"
if [[ $failures -gt 0 ]]; then echo "$failures failed"; exit 1; fi
echo 'all passed'
