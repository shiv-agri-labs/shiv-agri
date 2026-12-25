# Runs on the NEW server. REPLACES its database with the dump from pull.sh. Arg: cache_gb
set -euo pipefail
[ ! -e /root/migration/LIVE ] || { echo "REFUSED: this server is live, copying would overwrite real data"; exit 1; }
CACHE=$1; W=/root/migration; [ -s $W/db.tgz ]
systemctl stop mongod 2>/dev/null || true
rm -rf $W/x; mkdir $W/x; tar -C $W/x -xzf $W/db.tgz
find /var/lib/mongodb -mindepth 1 -delete
sudo -u mongodb mongod --dbpath /var/lib/mongodb --port 27117 --bind_ip 127.0.0.1 --logpath /var/log/mongodb/restore.log >/dev/null 2>&1 & MP=$!
for i in $(seq 40); do mongosh --quiet --port 27117 --eval 1 >/dev/null 2>&1 && break; sleep 1; done
mongorestore --port 27117 --drop $W/x/dump 2>&1 | tail -1
mongosh --quiet --port 27117 admin --eval 'db.shutdownServer()' >/dev/null 2>&1 || true
wait $MP || true; rm -rf $W/x
cat > /etc/mongod.conf <<C
storage: {dbPath: /var/lib/mongodb, wiredTiger: {engineConfig: {cacheSizeGB: $CACHE}}}
net: {port: 27017, bindIp: 0.0.0.0, maxIncomingConnections: 1000}
security: {authorization: enabled}
processManagement: {timeZoneInfo: /usr/share/zoneinfo}
systemLog: {destination: file, logAppend: true, path: /var/log/mongodb/mongod.log}
setParameter: {enableLocalhostAuthBypass: false}
C
systemctl enable --now mongod >/dev/null 2>&1; sleep 3; systemctl is-active --quiet mongod
