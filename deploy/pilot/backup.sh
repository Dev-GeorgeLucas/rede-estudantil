#!/usr/bin/env bash
# SPDX-FileCopyrightText: syuilo and misskey-project
# SPDX-License-Identifier: AGPL-3.0-only
set -euo pipefail
umask 077

repository=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)
cd "$repository"
compose=(docker compose --env-file .config/pilot/environment -f deploy/pilot/compose.yml)
action=${1:-}
folder=${2:-}
if [[ "$action" != backup && "$action" != verify ]]; then
    echo 'Usage: backup.sh backup|verify .config/pilot/backups/NAME' >&2
    exit 2
fi
if [[ -z "$folder" ]]; then
    echo 'Choose a private backup directory.' >&2
    exit 2
fi

if [[ "$action" == backup ]]; then
    running_web=$("${compose[@]}" ps --status running -q web)
    if [[ -n "$running_web" ]]; then
        echo 'Stop web and proxy before creating a consistent database/files backup.' >&2
        exit 1
    fi
    # Refuse an existing destination, including an interrupted backup.
    mkdir -m 700 -- "$folder"
    "${compose[@]}" exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$folder/database.dump"
    "${compose[@]}" run --rm -T --no-deps --entrypoint tar web -C /misskey/files -czf - . > "$folder/files.tar.gz"
    cp .config/pilot/default.yml "$folder/default.yml"
    cp .config/pilot/environment "$folder/environment"
    if git rev-parse HEAD > "$folder/source-head.txt" 2>/dev/null; then
        git status --porcelain > "$folder/source-status.txt"
    else
        echo 'Source metadata unavailable; retain the application image.' > "$folder/source-head.txt"
        : > "$folder/source-status.txt"
    fi
    "${compose[@]}" images --quiet web > "$folder/image-id.txt"
    (
        cd "$folder"
        sha256sum database.dump files.tar.gz default.yml environment source-head.txt source-status.txt image-id.txt > SHA256SUMS
    )
fi
(
    cd "$folder"
    sha256sum --check --status SHA256SUMS
)
"${compose[@]}" exec -T db pg_restore --list < "$folder/database.dump" > /dev/null
"${compose[@]}" exec -T db pg_restore --file=/dev/null < "$folder/database.dump"
tar -tzf "$folder/files.tar.gz" > /dev/null
echo 'Backup archive verification passed.'
