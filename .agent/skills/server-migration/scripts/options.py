#!/usr/bin/env python3
"""Compare EC2 machines with live AWS prices. Prices: server + gp3 disk + public IP, before tax and traffic."""
import argparse, json, subprocess
from concurrent.futures import ThreadPoolExecutor
a = argparse.ArgumentParser()
a.add_argument('--region', default='ap-south-1'); a.add_argument('--disk', type=int, default=50)
a.add_argument('--months', type=int, default=6); a.add_argument('--budget', type=float, default=0)
a.add_argument('--min-ram', type=float, default=4); a.add_argument('--used-mb', type=int, default=0)
o = a.parse_args()
# x86 only: the Docker images are built for amd64
TYPES = ['t3.small', 't3a.small', 't3.medium', 't3a.medium', 'c7i-flex.large', 'c6a.large', 't3.large', 't3a.large',
         'm6a.large', 'm7i-flex.large', 't3.xlarge', 't3a.xlarge', 'm6a.xlarge', 'm7i-flex.xlarge']
def price(service, **f):
    fl = [f'Type=TERM_MATCH,Field={k},Value={v}' for k, v in f.items()]
    r = subprocess.run(['aws', 'pricing', 'get-products', '--region', 'us-east-1', '--service-code', service, '--output', 'json',
                        '--filters', *fl], capture_output=True, text=True)
    if r.returncode: raise SystemExit('AWS: ' + r.stderr.strip()[-200:])
    out = []
    for p in map(json.loads, json.loads(r.stdout)['PriceList']):
        for t in p['terms'].get('OnDemand', {}).values():
            for d in t['priceDimensions'].values():
                out.append((float(d['pricePerUnit'].get('USD', 0)), d['description'], p['product']['attributes']))
    return [x for x in out if x[0] > 0]
def machine(t):
    r = price('AmazonEC2', regionCode=o.region, instanceType=t, operatingSystem='Linux', tenancy='Shared',
              capacitystatus='Used', preInstalledSw='NA')
    return (t, int(r[0][2]['vcpu']), float(r[0][2]['memory'].split()[0]), r[0][0] * 730) if r else None
with ThreadPoolExecutor(6) as ex:
    rows = ex.map(machine, TYPES)
    gp3 = min(x[0] for x in price('AmazonEC2', regionCode=o.region, volumeApiName='gp3', productFamily='Storage'))
    ip = next(x[0] for x in price('AmazonVPC', regionCode=o.region) if 'In-use public IPv4' in x[1]) * 730
    rows = sorted((r for r in rows if r), key=lambda r: r[3])
extra = o.disk * gp3 + ip
print(f'{o.region}, {o.disk} GB disk ${o.disk * gp3:.2f}/mo, public IP ${ip:.2f}/mo (both included below)')
print(f'{"machine":16}{"cpu":>4}{"ram":>5}{"$/mo":>8}{"$/" + str(o.months) + "mo":>9}  notes')
pick = None
for t, c, m, p in rows:
    tot, n = (p + extra) * o.months, []
    if m < o.min_ram or m * 1024 < o.used_mb * 1.5: n.append('too little RAM')
    if o.budget and tot > o.budget: n.append('over budget')
    if not pick and not n: pick = t; n.append('<= PICK')
    if t[0] == 't': n.append('burstable')
    print(f'{t:16}{c:4}{m:5.0f}{p + extra:8.2f}{tot:9.2f}  {", ".join(n)}')
print('pick:', pick or 'nothing fits: raise the budget or lower --min-ram')
