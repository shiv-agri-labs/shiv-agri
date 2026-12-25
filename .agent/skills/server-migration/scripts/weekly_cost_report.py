"""Lambda: weekly email of AWS cost by type, before credits, compared with the budget."""
import datetime as dt, os
START, END = (dt.date.fromisoformat(os.environ[k]) for k in ('START', 'END'))
BUDGET = float(os.environ['BUDGET'])
WEEK_LIMIT = float(os.environ.get('WEEK_LIMIT', 6.5))  # expected 7-day cost before tax, plus a small margin
EXPECT = ('Server', 'Disk', 'Snapshots', 'Public IP', 'Traffic', 'Tax', 'Cost report')
def kind(service, usage):
    if 'PublicIPv4' in usage or 'ElasticIP' in usage: return 'Public IP'
    if 'BoxUsage' in usage or 'CPUCredits' in usage: return 'Server'
    if 'EBS:Volume' in usage: return 'Disk'
    if 'EBS:Snapshot' in usage: return 'Snapshots'
    if any(x in usage for x in ('DataTransfer', 'AWS-Out-Bytes', 'AWS-In-Bytes')): return 'Traffic'
    if service == 'Tax': return 'Tax'
    if service in ('AWS Cost Explorer', 'AWS Lambda', 'Amazon Simple Notification Service'): return 'Cost report'
    return f'{service} ({usage})'
def spend(ce, start, end):
    out, tok = {}, {}
    while True:
        r = ce.get_cost_and_usage(TimePeriod={'Start': str(start), 'End': str(end)}, Granularity='MONTHLY',
            Metrics=['UnblendedCost'], Filter={'Not': {'Dimensions': {'Key': 'RECORD_TYPE', 'Values': ['Credit', 'Refund']}}},
            GroupBy=[{'Type': 'DIMENSION', 'Key': 'SERVICE'}, {'Type': 'DIMENSION', 'Key': 'USAGE_TYPE'}], **tok)
        for p in r['ResultsByTime']:
            for g in p['Groups']:
                k = kind(*g['Keys']); out[k] = out.get(k, 0) + float(g['Metrics']['UnblendedCost']['Amount'])
        if not r.get('NextPageToken'): return {k: v for k, v in out.items() if v >= 0.005}
        tok = {'NextPageToken': r['NextPageToken']}
def report(costs, today, week=None):
    # week: cost by type for the last 7 days; the limit shrinks if the period is younger than 7 days
    span = min(max((today - START).days, 1), 7); limit = WEEK_LIMIT * span / 7
    recent = sum(v for k, v in (week or {}).items() if k != 'Tax')
    total, days = sum(costs.values()), max((today - START).days, 1)
    forecast = total + total / days * max((END - today).days, 0)
    odd = [k for k in costs if k not in EXPECT]
    status = 'OVER BUDGET' if total >= BUDGET else 'ALERT, 7-DAY COST TOO HIGH' if recent > limit else 'WARNING' if forecast > BUDGET or odd else 'OK'
    lines = [f'Status: {status}', f'Last {span} days: ${recent:.2f}, expected at most ${limit:.2f} (before tax)', f'Spent since {START}: ${total:.2f} of ${BUDGET:.0f} (before credits)',
             f'At this rate by {END}: ${forecast:.2f}', '', 'By type:']
    lines += [f'  {k}: ${v:.2f}' for k, v in sorted(costs.items(), key=lambda x: -x[1])] or ['  nothing billed yet']
    if odd: lines += ['', 'NOT EXPECTED, please check: ' + ', '.join(odd)]
    return f'Shiv Agri AWS cost: {status}, ${total:.2f} of ${BUDGET:.0f}', '\n'.join(lines + ['', 'AWS cost data can be about a day behind.'])
def handler(event, context):
    import boto3
    today = dt.date.today()
    try:
        ce, end = boto3.client('ce', 'us-east-1'), max(today, START + dt.timedelta(1))
        subject, body = report(spend(ce, START, end), today, spend(ce, max(START, end - dt.timedelta(7)), end))
    except Exception as e:
        if 'DataUnavailable' in type(e).__name__ + str(e): subject, body = report({}, today); body += '\nAWS has no billing data for this account yet. It usually appears within a day.'
        else: subject, body = 'Shiv Agri AWS cost: report FAILED', f'Could not read the costs. Please check the AWS console.\n{type(e).__name__}: {e}'
    boto3.client('sns').publish(TopicArn=os.environ['TOPIC'], Subject=subject[:99], Message=body)
    return subject
