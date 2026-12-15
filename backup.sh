#!/bin/sh
set -eu
cd "$(dirname "$0")"
umask 077
mkdir -p backups
file="backups/plan-$(date +%Y%m%d-%H%M%S).db"
docker compose exec -T travel-plan python - <<'PY' > "$file.partial"
import sqlite3
import sys
from contextlib import closing

with closing(sqlite3.connect("file:data/plan.db?mode=ro", uri=True)) as source, closing(sqlite3.connect(":memory:")) as snapshot:
    source.backup(snapshot)
    if snapshot.execute("pragma integrity_check").fetchone() != ("ok",):
        raise RuntimeError("백업 확인 실패")
    snapshot.execute("SELECT body FROM plan WHERE id=1").fetchone()[0]
    sys.stdout.buffer.write(snapshot.serialize())
PY
test -s "$file.partial"
mv "$file.partial" "$file"
ls -1t backups/plan-????????-??????.db | tail -n +8 | while read -r old; do
    rm -- "$old"
done
