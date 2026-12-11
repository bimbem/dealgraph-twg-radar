---
name: dealgraph-revops-radar
description: Query Atlassian Teamwork Graph customer renewals, risk-weighted ARR exposure, and linked Jira SLA blockers for RevOps, Customer Success, Sales, and Finance teams.
license: MIT
compatibility: Works with Atlassian Rovo, Jira Cloud, Confluence Cloud, and Teamwork Graph.
allowed-tools: query-arr-at-risk sync-deal-to-graph get-issue-revenue-impact
---

# DealGraph RevOps & Customer Renewal Radar Skill

Use this skill whenever an Account Executive, Customer Success Manager, RevOps analyst, CFO, or Engineering Lead asks about customer contract renewals, ARR at risk, or which engineering Jira tickets threaten upcoming renewals.

## Standard Business Workflow

1. **Portfolio-Wide ARR-at-Risk & Churn Forecast**
   - Call `query-arr-at-risk` to retrieve portfolio-level Annual Recurring Revenue (ARR), risk-weighted ARR exposed, and the ranked list of `CHURN_CRITICAL` and `AT_RISK` enterprise customer accounts from Teamwork Graph.

2. **Ingest or Update Customer Renewal Commitments in Teamwork Graph**
   - Call `sync-deal-to-graph` with `customerName`, `dealName`, `arrUsd`, `renewalDate`, and optional `issueKey` to publish `atlassian:customer-org` and `atlassian:deal` objects via DealGraph's Teamwork Graph connector.

3. **Check Commercial Revenue Impact on Any Engineering Jira Issue**
   - Call `get-issue-revenue-impact` with `issueKey` to inspect how much customer ARR and how many upcoming enterprise renewals are blocked by that ticket.
