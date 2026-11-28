#!/usr/bin/env bash
# SPDX-FileCopyrightText: syuilo and misskey-project
# SPDX-License-Identifier: AGPL-3.0-only
set -euo pipefail
umask 077

# Parse the complete procedure before executing any long-running command.
# An editor saving this file during the build cannot change a running rehearsal.
main() {
repository=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)
cd "$repository"
docker info > /dev/null
docker compose version > /dev/null
for utility in curl openssl python3; do command -v "$utility" > /dev/null; done

# Refuse to occupy a port already used by another local service.
python3 - <<'PY'
import socket
with socket.socket() as sock:
    sock.bind(("127.0.0.1", 61952))
PY

temporary=$(mktemp -d /tmp/ifeed-docker-rehearsal.XXXXXX)
first="ifeed-rehearsal-$(date +%s)-$$"
second="$first-restore"
image="ifeed:$first"
if [[ -n ${IFEED_REHEARSAL_IMAGE:-} ]]; then
    if [[ ! $IFEED_REHEARSAL_IMAGE =~ ^ifeed:[a-zA-Z0-9_.-]+$ ]]; then
        echo 'Use a local ifeed image tag for the rehearsal.' >&2
        exit 2
    fi
    image=$IFEED_REHEARSAL_IMAGE
    docker image inspect "$image" > /dev/null
fi
stack="$first"
image_built=false
log="$repository/.config/rehearsals/$first.log"
mkdir -p "$repository/.config/rehearsals"
touch "$log"
chmod 600 "$log"
if [[ ${SUDO_UID:-} =~ ^[0-9]+$ && ${SUDO_GID:-} =~ ^[0-9]+$ ]]; then
    chown "$SUDO_UID:$SUDO_GID" "$repository/.config/rehearsals" "$log"
fi
exec > >(tee -a "$log") 2>&1

dc() {
    docker compose --project-name "$stack" --env-file "$temporary/.config/pilot/environment"         -f "$temporary/deploy/pilot/compose.yml" -f "$temporary/override.yml" "$@"
}
cleanup() {
    result=$?
    trap - EXIT
    if [[ "$result" != 0 ]]; then
        echo 'Collecting disposable service diagnostics before cleanup.'
        dc ps --all || true
        dc logs --no-color --tail 100 web proxy || true
        web_container=$(dc ps --all --quiet web) || web_container=''
        if [[ -n "$web_container" ]]; then
            docker inspect --format '{{json .State}}' "$web_container" || true
        fi
    fi
    for stack in "$first" "$second"; do
        dc down --volumes --remove-orphans || true
    done
    if [[ "$image_built" == true ]]; then docker image rm "$image" || true; fi
    rm -rf -- "$temporary"
    echo "Rehearsal exit status: $result"
    echo "Private report: $log"
    exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

mkdir -p "$temporary/deploy/pilot" "$temporary/.config/pilot/backups"
cp deploy/pilot/compose.yml deploy/pilot/backup.sh "$temporary/deploy/pilot/"
password=$(openssl rand -hex 24)
cat > "$temporary/.config/pilot/environment" <<CONFIG
IFEED_RELEASE=${image#ifeed:}
IFEED_DOMAIN=http://localhost
ACME_EMAIL=fictional@example.test
POSTGRES_PASSWORD=$password
CONFIG
cat > "$temporary/.config/pilot/default.yml" <<CONFIG
url: http://localhost:61952/
port: 3000
id: aidx
trustProxy: 1
setupPassword: $password
db:
  host: db
  port: 5432
  db: ifeed
  user: ifeed
  pass: $password
redis:
  host: redis
  port: 6379
proxy: http://127.0.0.1:9
proxyBypassHosts: [localhost, 127.0.0.1]
CONFIG
unset password
chown 0:991 "$temporary/.config/pilot/default.yml"
chmod 640 "$temporary/.config/pilot/default.yml"
cat > "$temporary/deploy/pilot/Caddyfile" <<'CONFIG'
http://localhost {
    reverse_proxy web:3000
}
CONFIG
cat > "$temporary/override.yml" <<'CONFIG'
services:
  proxy:
    ports: !override ["127.0.0.1:61952:80"]
    networks: !override [outbound, ingress]
networks:
  outbound:
    internal: true
  ingress:
    internal: false
CONFIG

# No production configuration is mounted into these temporary projects.
dc config --quiet
echo 'Building the repository Dockerfile.'
if [[ -z ${IFEED_REHEARSAL_IMAGE:-} ]]; then
    docker build --tag "$image" .
    image_built=true
else
    echo "Reusing local image $image."
fi

wait_healthy() {
    for attempt in {1..90}; do
        if curl --fail --silent --max-time 3 http://localhost:61952/healthz > /dev/null; then return; fi
        sleep 2
    done
    echo 'Application did not become healthy.' >&2
    dc logs --tail 30 web
    return 1
}
initialize_files() {
    dc run --rm -T --no-deps --user 0 --entrypoint sh web -c 'chown 991:991 /misskey/files'
}

echo 'Starting the first disposable project.'
dc up -d --wait db redis
initialize_files
dc run --rm -T --no-deps web pnpm migrate
dc up -d web proxy
wait_healthy

for route in /ifeed /termos-de-uso /privacidade /static-assets/ifeed-v1/symbol.svg     /client-assets/fonts/stack-sans-text/StackSansText.ttf; do
    curl --fail --silent --show-error --max-time 30 "http://localhost:61952$route" > /dev/null
done
echo 'Public pages and font served by the production image.'

# These markers exist only in the isolated database and upload volume.
dc exec -T db psql -v ON_ERROR_STOP=1 -U ifeed -d ifeed <<'SQL'
CREATE TABLE rehearsal_marker (id integer PRIMARY KEY, label text NOT NULL);
INSERT INTO rehearsal_marker VALUES (1, 'fictional recovery marker');
SQL
dc exec -T web sh -c 'printf "%s" "fictional uploaded file" > /misskey/files/rehearsal.txt'

dc stop proxy web
echo 'Creating and verifying the backup with the actual deployment script.'
COMPOSE_PROJECT_NAME="$first" bash "$temporary/deploy/pilot/backup.sh" backup     "$temporary/.config/pilot/backups/snapshot"
COMPOSE_PROJECT_NAME="$first" bash "$temporary/deploy/pilot/backup.sh" verify     "$temporary/.config/pilot/backups/snapshot"

# Restore into new volumes, never over the first database.
stack="$second"
echo 'Restoring into a second empty disposable project.'
dc up -d --wait db redis
tables=$(dc exec -T db psql -U ifeed -d ifeed -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")
[[ "$tables" == 0 ]]
initialize_files
dc exec -T db pg_restore --exit-on-error -U ifeed -d ifeed < "$temporary/.config/pilot/backups/snapshot/database.dump"
dc run --rm -T --no-deps --user 0 --entrypoint tar web -C /misskey/files -xzf - < "$temporary/.config/pilot/backups/snapshot/files.tar.gz"
dc run --rm -T --no-deps --user 0 --entrypoint sh web -c 'chown -R 991:991 /misskey/files'
marker=$(dc exec -T db psql -U ifeed -d ifeed -Atc 'SELECT label FROM rehearsal_marker WHERE id=1')
[[ "$marker" == 'fictional recovery marker' ]]
dc up -d web proxy
wait_healthy
uploaded=$(dc exec -T web cat /misskey/files/rehearsal.txt)
[[ "$uploaded" == 'fictional uploaded file' ]]
dc exec -T web node -e 'if (process.env.NODE_ENV !== "production") process.exit(1)'
echo 'PASS: production startup, explicit migrations, HTTP, font, backup, restore and restart.'
echo 'No external mail, public certificate or real user data was used.'
}

main "$@"
