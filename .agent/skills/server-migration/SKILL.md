---
name: server-migration
description: Move Shiv Agri production to a new server (Hostinger, AWS EC2 or any Ubuntu host) with database, uploads, .env, certificates and Docker images, choose an EC2 machine by budget, or check AWS cost against the budget. Use for "migrate the server", "move to a bigger machine", "which EC2", "AWS cost", "is the new server ready".
---

# Server migration

`scripts/migrate.sh` does the work. Run it from the repo; do not rewrite its steps by hand or read the scripts unless a command fails. Output is short on purpose.

## Rules

- The user must approve each command that needs `--yes`. "Migrate" is not approval for `switch`. This is also the explicit permission that `claude-skills/SKILLS.md` requires for production access.
- Never print `.env` values. Never ask for passwords or private keys.
- Never run `prepare`, `copy` or `switch` against a server that is live. The script refuses, do not work around it or test the refusal on production.
- After `switch`, never restart the old app: it writes to stale data and re-sends reports to customers.
- Warn before anything that adds AWS cost. The current limit is in `.env.migration`.

## Settings

`.env.migration` in the repo root, git-ignored:

```
OLD=root@<old ip>        # must allow the SSH key in KEY
NEW=                     # filled in by launch, or set it for a non-AWS server
START=2026-12-25         # budget period
END=2027-07-01
BUDGET=200
STOP_AT=190
ALERT_TO=                # the user fills this in: address for alerts
# optional: KEY, REGION, DOMAIN, APP_DIR, INSTANCE, BUDGET_NAME
```

For the next move, change `OLD` to the current server and clear `NEW` and `INSTANCE`.

## Steps

| # | Command | What it does | Ask first |
| --- | --- | --- | --- |
| 1 | `inspect` | Memory, disk, versions, containers on OLD | |
| 2 | `options --budget 200 --months 6 [--min-ram 4] [--disk 50]` | Live EC2 prices, marks a pick. Show 3 or 4 rows and let the user choose | |
| 3 | `launch --type T --disk GB --yes` | EC2 server, fixed IP, firewall | yes, cost |
| 4 | `prepare --yes` | Same Docker and MongoDB versions as OLD, swap | yes |
| 5 | `copy --yes` | Test copy with messaging off. OLD keeps running | yes |
| 6 | `test` | Compares pages, prints a browser command for NEW | |
| 7 | `switch --yes` | Pause OLD, final copy, compare, go live, forward traffic. Restarts OLD if a step fails | yes, downtime |
| 8 | User changes the DNS A record | | |
| 9 | `verify --cert` | DNS, health, memory, certificate renewal | |
| 10 | `github --yes` | Deployments go to NEW | yes |
| 11 | `guard --yes`, then the user runs `subscribe` | Budget alerts, auto-stop, Monday cost email | yes |

`costs` prints the cost report at any time.

## Learned the hard way

- **Lower the DNS TTL to 300 the day before.** It was 4 hours in December 2026. Keep OLD switched on and forwarding for at least one full TTL after the DNS change; turning it off early takes the site down for everyone with the old address cached.
- **Do not trust one DNS answer.** Name servers updated at different times in different places.
- MongoDB runs on the host, not in Docker. Port 27017 must only be open to Docker networks.
- `shivagri-frontend` shows as unhealthy although the site works. It did on the old server too.
- OTP and report messages are off in the test copy, so test them right after `switch`.
- AWS Free plan accounts cannot launch most machines. Budgets lag by 8 to 12 hours and are not a hard cap.
- If a WhatsApp or SMS provider limits IP addresses, add the new one.
