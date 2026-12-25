#!/usr/bin/env bash
# Moves Shiv Agri from one server to another. See ../SKILL.md. Settings live in .env.migration (git-ignored).
set -uo pipefail
cd "$(dirname "$0")" || exit 1; HERE=$PWD; ROOT=$(git rev-parse --show-toplevel); CFG=${MIGRATION_ENV:-$ROOT/.env.migration}
# shellcheck disable=SC1090
[ -f "$CFG" ] && . "$CFG"
OLD=${OLD:-}; NEW=${NEW:-}; KEY=${KEY:-$HOME/.ssh/id_ed25519}; REGION=${REGION:-ap-south-1}; DOMAIN=${DOMAIN:-shivagri.com}
APP_DIR=${APP_DIR:-/var/www/shiv-agri}; ALERT_TO=${ALERT_TO:-}; BUDGET=${BUDGET:-200}; STOP_AT=${STOP_AT:-190}
BUDGET_NAME=${BUDGET_NAME:-shivagri-$BUDGET-usd}; START=${START:-}; END=${END:-}; INSTANCE=${INSTANCE:-}
export AWS_PAGER="" AWS_REGION=$REGION; W=${TMPDIR:-/tmp}/shivagri-migration; mkdir -p "$W"; chmod 700 "$W"
die(){ echo "STOP: $*" >&2; exit 1; }
need(){ for v in "$@"; do [ -n "${!v}" ] || die "set $v in $CFG"; done; }
save(){ touch "$CFG"; chmod 600 "$CFG"; grep -v "^$1=" "$CFG" > "$W/c"; printf '%s=%q\n' "$1" "$2" >> "$W/c"; cat "$W/c" > "$CFG"; }
yes(){ case " $ARGS " in *" --yes "*) ;; *) die "this $1. Get the user's OK, then add --yes";; esac; }
opt(){ local p=""; for x in $ARGS; do [ "$p" = "--$1" ] && { echo "$x"; return; }; p=$x; done; echo "$2"; }
S="ssh -o BatchMode=yes -o ConnectTimeout=10 -o StrictHostKeyChecking=accept-new -i $KEY"
ip(){ echo "${1#*@}"; }
on(){ local h=$1 f=$2; shift 2; $S "$h" "sudo -n bash -s -- $*" < "remote/$f.sh"; }
agent(){ eval "$(ssh-agent -s)" >/dev/null; trap 'ssh-agent -k >/dev/null 2>&1' EXIT; ssh-add -q "$KEY" </dev/null || die "cannot load $KEY"
  ssh-keygen -F "$(ip "$OLD")" | grep -v '^#' | awk -v h="$(ip "$OLD")" '{print h,$2,$3}' | $S "$NEW" "sudo -n tee /root/.ssh/known_hosts >/dev/null"; }
pull(){ $S -A "$NEW" "sudo -n --preserve-env=SSH_AUTH_SOCK bash -s -- $OLD $APP_DIR" < remote/pull.sh; }
down(){ $S "$NEW" "sudo -n sh -c 'docker ps -q | xargs -r docker stop >/dev/null'"; }
cache(){ $S "$NEW" "awk '/MemTotal/{g=\$2/1048576*0.2; printf \"%.2f\", (g<0.25?0.25:g)}' /proc/meminfo"; }
compare(){ local a b
  on "$OLD" fingerprint "$APP_DIR" > "$W/old" & a=$!; on "$NEW" fingerprint "$APP_DIR" > "$W/new" & b=$!; wait $a || return 1; wait $b || return 1
  echo "old: $(grep -c ^db "$W/old") collections, $(grep -c ^file "$W/old") files | new: $(grep -c ^db "$W/new"), $(grep -c ^file "$W/new")"
  [ "$(grep -c ^db "$W/old")" -gt 0 ] && diff "$W/old" "$W/new" > "$W/diff" && { echo IDENTICAL; return 0; }
  echo "DIFFERENT, first lines:"; head -6 "$W/diff" | cut -c1-140; return 1; }
code(){ if [ -n "${2:-}" ]; then curl -s -m 12 -o /dev/null -w '%{http_code}' --resolve "$DOMAIN:443:$2" "https://$DOMAIN$1"; else curl -s -m 12 -o /dev/null -w '%{http_code}' "https://$DOMAIN$1"; fi; }
# LIVE, IDLE, or nothing if NEW cannot be reached. Asks the server itself, because DNS answers can be stale.
# The certbot container only exists after a live start, never in a test copy.
state(){ $S "$NEW" "sudo -n sh -c 'if [ -e /root/migration/LIVE ]; then echo LIVE; elif ! command -v docker >/dev/null; then echo IDLE; else l=\$(docker ps -a --format {{.Names}}) || exit 1; if echo \"\$l\" | grep -qx shivagri-certbot; then echo LIVE; else echo IDLE; fi; fi'"; }
not_live(){ [ "$(ip "$OLD")" != "$(ip "$NEW")" ] || die "OLD and NEW are the same server"
  local s r d seen=0; s=$(state); [ "$s" = IDLE ] || die "NEW is ${s:-unreachable}, refusing: copying would overwrite live data"
  for r in 1.1.1.1 8.8.8.8 9.9.9.9; do d=$(dig +short +time=3 +tries=1 "$DOMAIN" @$r | grep -E '^[0-9.]+$'); [ -n "$d" ] && seen=1
    ! echo "$d" | grep -qxF "$(ip "$NEW")" || die "$DOMAIN already points to NEW, copying would overwrite live data"; done
  [ $seen = 1 ] || die "cannot check the DNS"; }
CMD=${1:-help}; [ $# -gt 0 ] && shift; ARGS="$*"
case $CMD in
inspect) need OLD; on "$OLD" inspect "$APP_DIR" | tee "$W/inspect";;
options) U=$(sed -n 's/^ram_used_mb: //p' "$W/inspect" 2>/dev/null); python3 options.py --region "$REGION" --used-mb "${U:-0}" $ARGS;;
launch) . ./launch.sh;;
prepare) need OLD NEW; not_live; yes "installs software on NEW"
  DV=$($S "$OLD" "docker version -f '{{.Server.Version}}'"); MV=$($S "$OLD" "mongod --version" | sed -n '1s/.*v//p'); { [ -n "$DV" ] && [ -n "$MV" ]; } || die "cannot read versions from OLD"
  on "$NEW" prepare "$DV" "$MV" "$(opt swap 4)";;
copy) need OLD NEW; not_live; yes "replaces everything on NEW with a test copy (OLD keeps running)"; agent
  down || die "stop NEW"; pull || die copy; on "$NEW" restore "$(cache)" || die restore
  compare || echo "small differences are normal here: OLD is still in use"; on "$NEW" start "$APP_DIR" test && "$HERE/migrate.sh" test;;
test) need OLD NEW; O=$(ip "$OLD"); N=$(ip "$NEW")
  for p in / /login /api/health /api/auth/me /.well-known/assetlinks.json; do a=$(code $p "$O"); b=$(code $p "$N"); r=CHECK; [ "$a" = "$b" ] && r=ok; echo "$p old=$a new=$b $r"; done
  echo "open NEW in a browser: open -na 'Google Chrome' --args --user-data-dir=\$HOME/shivagri-test --host-resolver-rules='MAP $DOMAIN $N, MAP www.$DOMAIN $N' https://$DOMAIN";;
switch) need OLD NEW; not_live; yes "takes the site down for 1-5 minutes and makes NEW live"
  R=$(gh run list --limit 10 --json status -q '[.[]|select(.status!="completed")]|length') || die "cannot check GitHub deployments"; [ "$R" = 0 ] || die "a GitHub deployment is running"
  $S "$NEW" "sudo -n test -s /root/migration/db.tgz" || die "run copy first"; agent
  APPS="shivagri-api shivagri-media shivagri-notification shivagri-certbot"
  back(){ trap - INT TERM; echo "FAILED at $1: stopping NEW, restarting the old app"; down; $S "$NEW" "sudo -n sh -c 'rm -f /root/migration/LIVE; docker rm shivagri-certbot >/dev/null 2>&1'"; $S "$OLD" "docker start $APPS" && echo "old app is running again"; exit 1; }
  trap 'back interrupted' INT TERM; echo "paused $(date +%T)"; $S "$OLD" "docker stop $APPS" >/dev/null || back pause
  down || back "stopping the test copy"; pull || back copy; on "$NEW" restore "$(cache)" || back restore; compare || back compare
  on "$NEW" start "$APP_DIR" live || back start; [ "$(code /api/health "$(ip "$NEW")")" = 200 ] || back health; trap - INT TERM
  echo "live on NEW $(date +%T)"; on "$OLD" forward "$(ip "$NEW")" || echo "WARNING: no forwarding, change the DNS now"
  echo "NEXT: set the $DOMAIN A record to $(ip "$NEW"). Keep OLD running for one DNS TTL. Never restart the old app.";;
state) need NEW; echo "NEW is $(state)";;
verify) need NEW; N=$(ip "$NEW"); for r in 1.1.1.1 8.8.8.8 9.9.9.9; do echo "dns $r: $(dig +short "$DOMAIN" @$r | tr '\n' ' ')"; done
  echo "public: $(code /api/health)  direct: $(code /api/health "$N")  (want 200)"; on "$NEW" health
  case " $ARGS " in *" --cert "*) $S "$NEW" "sudo -n docker exec shivagri-certbot certbot renew --dry-run --no-random-sleep-on-renew 2>&1 | grep -iE 'succeeded|fail|error' | head -3";; esac;;
github) need NEW; yes "lets the SSH key log in as root on NEW and points GitHub deployments at it"
  $S "$NEW" "sudo -n sh -c 'cat > /root/.ssh/authorized_keys && chmod 600 /root/.ssh/authorized_keys'" < "$KEY.pub" && $S "root@$(ip "$NEW")" "docker ps -q >/dev/null" || die "root login"
  gh secret set SERVER_HOST --body "$(ip "$NEW")" && gh secret set SERVER_USER --body root;;
guard) need INSTANCE START END; yes "creates AWS budget alerts, an auto-stop at \$$STOP_AT and a weekly cost email"; . ./guard.sh;;
subscribe) need ALERT_TO; T=$(aws sns list-topics --query "Topics[?ends_with(TopicArn,':shivagri-weekly-cost')].TopicArn" --output text); [ -n "$T" ] || die "run guard first"
  aws sns subscribe --topic-arn "$T" --protocol email --notification-endpoint "$ALERT_TO" --output text && echo "now click Confirm in the email from AWS";;
costs) need START END; START=$START END=$END BUDGET=$BUDGET python3 costs.py;;
*) echo "usage: migrate.sh inspect | options [--budget 200 --months 6 --min-ram 4 --disk 50] | launch --type T --disk GB --yes | prepare --yes | copy --yes | test | switch --yes | state | verify [--cert] | github --yes | guard --yes | subscribe | costs";;
esac
