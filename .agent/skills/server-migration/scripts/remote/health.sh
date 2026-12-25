# Read-only health summary.
docker ps -a --format '{{.Names}} {{.Status}}'; free -m | sed -n 2,3p; df -h / | tail -1; echo "mongod: $(systemctl is-active mongod)"
echo "oom_kills: $(dmesg | grep -ci 'killed process')"; echo "errors_5xx_1h: $(docker logs --since 60m shivagri-nginx 2>&1 | grep -cE '" 5[0-9]{2} ')"
exit 0
