# Runs on the OLD server: sends all web traffic to the new IP. Arg: new_ip
set -e; mkdir -p /root/aws-forward; I=$(docker inspect -f '{{.Image}}' shivagri-nginx)
{ echo "events { worker_connections 1024; }"; echo "stream {"; for p in 80 443; do echo "server { listen $p; listen [::]:$p; proxy_pass $1:$p; proxy_connect_timeout 5s; }"; done; echo "}"; } > /root/aws-forward/nginx.conf
docker rm -f site-forward >/dev/null 2>&1 || true
docker create --name site-forward --restart unless-stopped -p 80:80 -p 443:443 -v /root/aws-forward/nginx.conf:/etc/nginx/nginx.conf:ro "$I" nginx -g 'daemon off;' >/dev/null
docker stop shivagri-nginx shivagri-frontend >/dev/null
docker start site-forward >/dev/null && sleep 1 && [ "$(docker inspect -f '{{.State.Running}}' site-forward)" = true ] || { docker rm -f site-forward; docker start shivagri-nginx shivagri-frontend; echo "FORWARD FAILED"; exit 1; }
echo "forwarding to $1"
