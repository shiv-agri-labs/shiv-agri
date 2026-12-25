# Args: app_dir mode(test|live). "test" cannot send WhatsApp, SMS or email.
A=$1; MODE=$2; cd "$A" || exit 1; F="-f docker-compose.prod.yml"; T=/root/migration/test-override.yml
docker compose $F down >/dev/null 2>&1; rm -f $T; SVC=""
if [ "$MODE" = test ]; then
  printf 'services:\n  api:\n    environment:\n      MEDIA_SERVICE_URL: http://media-service:8081\n      NOTIFICATION_SERVICE_URL: http://127.0.0.1:9/disabled\n' > $T
  F="$F -f $T"; SVC="api media-service notification-service frontend nginx"
fi
docker compose $F up -d --pull never $SVC >/tmp/up.log 2>&1 || { tail -5 /tmp/up.log; exit 1; }
for i in $(seq 50); do H=$(docker inspect -f '{{.State.Health.Status}}' shivagri-api shivagri-media shivagri-notification | sort -u); [ "$H" = healthy ] && break; sleep 1.5; done
U=$(docker inspect shivagri-api -f '{{range .Config.Env}}{{println .}}{{end}}' | grep ^NOTIFICATION_SERVICE_URL=)
case "$MODE:$U" in test:*disabled) ;; test:*) echo "messaging is NOT disabled"; docker compose $F down >/dev/null 2>&1; exit 1;; live:*disabled) echo "messaging still disabled"; exit 1;; esac
echo "$MODE: $H"; [ "$H" = healthy ] || exit 1
[ "$MODE" = live ] && touch /root/migration/LIVE; exit 0
