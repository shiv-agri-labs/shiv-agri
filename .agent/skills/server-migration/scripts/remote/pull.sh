# Runs on the NEW server, only reads from the OLD one. Args: old_ssh app_dir
set -euo pipefail
[ ! -e /root/migration/LIVE ] || { echo "REFUSED: this server is live, copying would overwrite real data"; exit 1; }
O=$1; A=$2; X="ssh -o BatchMode=yes"; export RSYNC_RSH="$X"
R="rsync -aHAX --numeric-ids --delete"; V=/var/lib/docker/volumes
mkdir -p "$A" /var/media /backup /root/.docker /root/migration; chmod 700 /root/migration
VOLS=$($X "$O" "docker volume ls -q -f name=shiv-agri_"); pids=""
for v in $VOLS; do docker volume create "$v" >/dev/null; $R "$O:$V/$v/_data/" "$V/$v/_data/" & pids="$pids $!"; done
$R "$O:/var/media/" /var/media/ & pids="$pids $!"
$R "$O:$A/" "$A/" & pids="$pids $!"
$R "$O:/backup/" /backup/ & pids="$pids $!"
( umask 077; $X "$O" "bash -s -- $A" > /root/migration/db.tgz <<'D'
set -e
get(){ grep -E "^$1=" "$A/.env" | head -1 | cut -d= -f2- | sed -E "s/^[\"']|[\"']\$//g"; }
A=$1; T=$(mktemp -d -p /dev/shm); trap 'rm -rf "$T"' EXIT
export U=$(get MONGO_ROOT_USER) P=$(get MONGO_ROOT_PASSWORD); printf 'password: "%s"\n' "$P" > "$T/c.yml"
echo 'let a=new Mongo("mongodb://127.0.0.1:27017").getDB("admin");a.auth(process.env.U,process.env.P);a.getMongo().getDBs().databases.forEach(d=>["admin","config","local"].includes(d.name)||print(d.name))' > "$T/l.js"
DBS=$(mongosh --quiet --nodb "$T/l.js"); [ -n "$DBS" ]
for d in $DBS; do mongodump --config="$T/c.yml" -u "$U" --authenticationDatabase admin --db "$d" --out "$T/dump" --quiet; done
for c in system.users system.version; do mongodump --config="$T/c.yml" -u "$U" --authenticationDatabase admin --db admin --collection $c --out "$T/dump" --quiet; done
mongodump --config="$T/c.yml" -u "$U" --authenticationDatabase admin --db admin --collection system.roles --out "$T/dump" --quiet 2>/dev/null || true
tar -C "$T" -czf - dump
D
) & pids="$pids $!"
for p in $pids; do wait "$p" || { echo "COPY FAILED"; exit 1; }; done
rsync -a "$O:/root/.docker/config.json" /root/.docker/ 2>/dev/null || true
rsync -a "$O:/usr/local/bin/mongodb-backup.sh" /usr/local/bin/ 2>/dev/null || true
rsync -a "$O:/etc/cron.d/docker-*" /etc/cron.d/ 2>/dev/null || true
$X "$O" 'crontab -l 2>/dev/null' | crontab - || true
$X "$O" 'docker ps -a --format "{{.Names}}" | grep ^shivagri- | while read -r c; do i=$(docker inspect -f "{{.Image}}" $c); t=$(docker inspect -f "{{.Config.Image}}" $c); echo "$t $(docker image inspect -f "{{index .RepoDigests 0}}" $i)"; done' > /root/migration/images
pids=""; while read -r t d; do ( docker pull -q "$d" >/dev/null && docker tag "$d" "$t" ) & pids="$pids $!"; done < /root/migration/images
for p in $pids; do wait "$p" || { echo "IMAGE PULL FAILED"; exit 1; }; done
echo "copied: $(wc -l < /root/migration/images) images, database dump $(du -h /root/migration/db.tgz | cut -f1)"
