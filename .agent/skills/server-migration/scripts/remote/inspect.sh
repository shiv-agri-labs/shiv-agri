# Read-only summary of a server. Prints setting names, never values.
A=${1:-/var/www/shiv-agri}
. /etc/os-release; echo "os: $PRETTY_NAME $(uname -m), $(nproc) cpu, load $(cut -d' ' -f1-3 /proc/loadavg)"
free -m | awk '/Mem/{print "ram_total_mb: "$2"\nram_used_mb: "$3}'
df -BG / | awk 'NR==2{print "disk_used_gb: "$3+0" of "$2+0}'
echo "docker: $(docker version -f '{{.Server.Version}}' 2>/dev/null)  mongod: $(mongod --version 2>/dev/null | awk 'NR==1{print $3}')"
docker ps -a --format 'container: {{.Names}} | {{.Image}} | {{.Status}}'
du -sh /var/media "$A" /backup /var/lib/mongodb 2>/dev/null | sed 's/^/data: /'
docker volume ls -q -f name=shiv | while read -r v; do echo "volume: $v"; done
echo "env_keys: $(grep -cE '^[A-Za-z_0-9]+=' "$A/.env")"
echo "cron: $(crontab -l 2>/dev/null | grep -cv '^#')  ssh_keys: $(grep -c '^[a-z]' /root/.ssh/authorized_keys 2>/dev/null)"
ufw status 2>/dev/null | awk '/ALLOW/&&!/v6/{print "open: "$1" from "$3}'
C=$(docker volume inspect -f '{{.Mountpoint}}' shiv-agri_certbot_conf 2>/dev/null)
for f in "$C"/live/*/fullchain.pem; do [ -e "$f" ] && echo "cert: $(basename "$(dirname "$f")") $(openssl x509 -noout -enddate -in "$f")"; done
exit 0
