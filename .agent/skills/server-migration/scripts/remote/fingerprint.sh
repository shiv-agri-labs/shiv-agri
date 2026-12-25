# Read-only. One line per collection (count, indexes, content hash), user and file. Arg: app_dir
A=$1; get(){ grep -E "^$1=" "$A/.env" | head -1 | cut -d= -f2- | sed -E "s/^[\"']|[\"']\$//g"; }
export U=$(get MONGO_ROOT_USER) P=$(get MONGO_ROOT_PASSWORD); f=$(mktemp -p /dev/shm --suffix=.js)
cat > "$f" <<'J'
let m=new Mongo("mongodb://127.0.0.1:27017"),a=m.getDB("admin");a.auth(process.env.U,process.env.P);
m.getDBs().databases.map(d=>d.name).filter(n=>!["admin","config","local"].includes(n)).sort().forEach(n=>{let D=m.getDB(n),h=D.runCommand({dbHash:1}).collections;Object.keys(h).sort().forEach(k=>print("db",n+"."+k,D[k].countDocuments({}),D[k].getIndexes().length,h[k]))});
a.getCollection("system.users").find().sort({_id:1}).forEach(u=>print("user",u._id));
J
mongosh --quiet --nodb "$f" || echo "DB_FAILED $RANDOM$RANDOM"; rm -f "$f"
cd / && find var/media backup "${A#/}" var/lib/docker/volumes/shiv-agri_*/_data -type f -print0 | sort -z | xargs -0 sha256sum | sed 's/^/file /'
