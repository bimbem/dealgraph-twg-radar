# DealGraph — Teamwork Graph Customer Renewal, ARR-at-Risk & SLA Blocker Radar

> **Atlassian Codegeist 2026 Submission**
> - **Primary Category:** Apps for Business Teams (RevOps, Customer Success, Sales & CFO Forecast Teams)
> - **Bonus Prize Pool:** Best Teamwork Graph Integration (`graph:connector` + `atlassian:customer-org` & `atlassian:deal` + `requestTeamworkGraph` + `requestConnectedData` + `rovo:skill`)
> - **Runtime:** Atlassian Forge (`nodejs24.x` `arm64`, `@forge/react` v12 Native UI Kit, `@forge/api`, `@forge/kvs`, zero external egress — *Runs on Atlassian* eligible)

---

## 1. Business Team Problem

Enterprise Customer Success, RevOps, Sales, and Finance teams suffer surprise churn because **commercial renewal commitments (`ARR`, renewal countdowns, Platinum SLA penalty clauses)** are trapped in CRM silos while **engineering blockers and customer escalations** live in Jira and Confluence:
- Account Executives walk into a `$480,000` renewal call unaware that two `Highest`-priority SSO/webhook SLA bugs are still open.
- Engineers prioritize tickets by technical curiosity rather than commercial ARR exposure because Jira tickets show zero customer revenue context.

**DealGraph** unifies commercial deals and technical work inside **Atlassian Teamwork Graph**.

---

## 2. Teamwork Graph Architecture & Forge Modules

| Module Type | Key | Purpose |
|---|---|---|
| `graph:connector` | `dealgraph-connector` | First-class Teamwork Graph connector ingesting canonical `atlassian:customer-org` and `atlassian:deal` objects (`syncFidelity: upsert`, `supportsIncrementalSync: true`) |
| `rovo:skill` | `dealgraph-revops-skill` | Native Rovo Skill (`skills/dealgraph-revops-radar/SKILL.md`) allowing RevOps, CS, and Finance leaders to query ARR-at-risk and ingest renewals in Rovo |
| `action` (×3) | `query-arr-at-risk`, `sync-deal-to-graph`, `get-issue-revenue-impact` | Typed Teamwork Graph business actions |
| `jira:globalPage` | `dealgraph-revenue-radar` | **Customer Renewal & Revenue Boardroom**: 4-Tile CFO/RevOps KPI Scorecard, 3-Lane Renewal Urgency Kanban (*Immediate Save <15d*, *30-to-45 Day Review*, *Healthy & Expansion Ready*), **Customer 360° & Live Teamwork Graph Traversal Map** (`ProgressTracker` + inline CRM stage sync), `DonutChart`, Deal Publisher, and **1-Click $1.42M Portfolio Seeder** |
| `jira:issuePanel` | `dealgraph-issue-impact` | Embeds a purple/rose Commercial ARR Exposure Scorecard & 1-click Teamwork Graph Deal association directly onto every Jira ticket |

---

## 3. Judge Quick-Start (Under 60 Seconds)

1. Install **DealGraph** onto your Jira Cloud / Rovo test site via the Forge Sharing Installation Link on Devpost.
2. Open **Jira -> Apps -> DealGraph Revenue Radar** (`jira:globalPage`).
3. Click **"Seed Enterprise Portfolio ($1.42M ARR)"** — DealGraph ingests 4 enterprise customer renewals (*FinServe Global* `$480k`, *MedCore Health* `$390k`, *Apex Global Logistics* `$330k`, *Orbit Omnichannel Retail* `$220k`) into Teamwork Graph and links live Jira SLA escalation tickets!
4. Inspect the **Risk-Weighted ARR Exposed** `BarChart`, **Account Health Distribution** `DonutChart`, and **Teamwork Graph Sync Telemetry** tab, or add a custom customer renewal via the **Ingest Deal into Teamwork Graph** tab.
5. Open any seeded escalation ticket (e.g., *FinServe Global: SAML SSO Token Timeout*) to see the **DealGraph Customer ARR Impact** issue panel displaying `$480,000` exposed ARR right inside Jira!

---

## 4. Verification & Deployment

```bash
npm test
forge lint
forge deploy --non-interactive -e production
forge install --non-interactive --site <your-site>.atlassian.net --product jira -e production
```

## License

MIT — see [LICENSE](./LICENSE).
