"""Prints the weekly cost report now, using the local AWS login. Each run costs $0.02."""
import datetime as dt, json, subprocess, sys
sys.dont_write_bytecode = True
import weekly_cost_report as w
class CE:
    def get_cost_and_usage(self, **k):
        r = subprocess.run(['aws', 'ce', 'get-cost-and-usage', '--region', 'us-east-1', '--output', 'json', '--cli-input-json', json.dumps(k)], capture_output=True, text=True)
        if r.returncode: sys.exit('AWS: ' + r.stderr.strip()[-200:])
        return json.loads(r.stdout)
t = dt.date.today(); e = max(t, w.START + dt.timedelta(1))
print(w.report(w.spend(CE(), w.START, e), t, w.spend(CE(), max(w.START, e - dt.timedelta(7)), e))[1])
