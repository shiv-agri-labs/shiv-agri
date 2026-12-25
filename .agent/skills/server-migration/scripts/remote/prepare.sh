# Installs Docker, MongoDB, swap and a firewall. Args: docker_version mongo_version swap_gb
set -euo pipefail
DV=$1; MV=$2; SW=$3; export DEBIAN_FRONTEND=noninteractive
[ -d /var/lib/mongodb/journal ] && { echo "REFUSED: this server already has a MongoDB database"; exit 1; }
cloud-init status --wait >/dev/null 2>&1 || true
if [ "$SW" -gt 0 ] && [ -z "$(swapon --noheadings --show)" ]; then
  fallocate -l "${SW}G" /swapfile; chmod 600 /swapfile; mkswap /swapfile >/dev/null; swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab; echo 'vm.swappiness=10' > /etc/sysctl.d/99-shivagri.conf; sysctl -q --system
fi
. /etc/os-release; MM=${MV%.*}; install -m0755 -d /etc/apt/keyrings /etc/docker
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
curl -fsSL "https://pgp.mongodb.com/server-$MM.asc" -o /etc/apt/keyrings/mongodb.asc; chmod a+r /etc/apt/keyrings/*
A=$(dpkg --print-architecture); R=$VERSION_CODENAME
echo "deb [arch=$A signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $R stable" > /etc/apt/sources.list.d/docker.list
curl -fsI "https://repo.mongodb.org/apt/ubuntu/dists/$R/mongodb-org/$MM/Release" >/dev/null || R=jammy   # MongoDB 7.0 has no noble repo
echo "deb [arch=$A signed-by=/etc/apt/keyrings/mongodb.asc] https://repo.mongodb.org/apt/ubuntu $R/mongodb-org/$MM multiverse" > /etc/apt/sources.list.d/mongodb-org.list
echo '{"log-driver":"json-file","log-opts":{"max-size":"10m","max-file":"3"}}' > /etc/docker/daemon.json
apt-get update -qq
P=$(apt-cache madison docker-ce | awk -v v="$DV" 'index($3,":"v"-"){print $3;exit}'); [ -n "$P" ] && P="=$P"
M=""; for p in mongodb-org mongodb-org-database mongodb-org-server mongodb-org-shell mongodb-org-mongos mongodb-org-tools; do M="$M $p=$MV"; done
apt-get install -y -qq "docker-ce$P" "docker-ce-cli$P" containerd.io docker-buildx-plugin docker-compose-plugin $M mongodb-mongosh rsync ufw cron >/tmp/apt.log 2>&1 || { tail -15 /tmp/apt.log; exit 1; }
for p in 22 80 443; do ufw allow $p/tcp >/dev/null; done
ufw allow from 172.16.0.0/12 to any port 27017 proto tcp >/dev/null; ufw --force enable >/dev/null   # MongoDB: Docker networks only
echo "ready: docker $(docker version -f '{{.Server.Version}}'), mongod $(mongod --version | awk 'NR==1{print $3}')"
