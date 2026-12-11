/**
 * DealGraph — Deterministic Teamwork Graph Revenue-at-Risk, Renewal Countdown &
 * Cross-Functional SLA Blocker Engine for Business Teams (RevOps, CS, Sales & Finance).
 *
 * Pure domain module with zero runtime Forge SDK imports so it executes identically
 * in Forge UI Kit resolvers, Teamwork Graph connector sync handlers, Rovo actions,
 * and local Node.js unit tests (`npm test`).
 */

export function slugifyAccount(name = '') {
  return String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'account';
}

/**
 * Formats an integer USD value cleanly (e.g. 480000 -> "$480,000").
 */
export function formatUsd(amount = 0) {
  const rounded = Math.round(Number(amount) || 0);
  return `$${rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
}

/**
 * Builds canonical Teamwork Graph `atlassian:customer-org` and `atlassian:deal` payloads
 * for ingestion through the DealGraph `graph:connector` module.
 */
export function buildTeamworkGraphEntities(deal, siteUrl = 'https://atlassian.net') {
  const slug = deal.slug || slugifyAccount(deal.customerName);
  const nowIso = new Date().toISOString();
  const baseUrl = siteUrl.replace(/\/+$/, '');

  const customerOrgEntity = {
    schemaVersion: '1.0',
    objectType: 'atlassian:customer-org',
    id: `customer-org:${slug}`,
    updateSequenceNumber: Date.now(),
    displayName: deal.customerName,
    description: `${deal.segment || 'Enterprise'} customer organization (${deal.slaTier || 'Platinum SLA'})`,
    url: `${baseUrl}/jira/apps`,
    lastUpdated: nowIso,
    attributes: {
      segment: deal.segment || 'Enterprise',
      slaTier: deal.slaTier || 'Platinum',
      csmOwner: deal.csmOwner || 'Customer Success Team',
    },
  };

  const dealEntity = {
    schemaVersion: '1.0',
    objectType: 'atlassian:deal',
    id: `deal:${deal.id || slug}`,
    updateSequenceNumber: Date.now(),
    displayName: `${deal.customerName} — ${deal.dealName || 'Annual Enterprise Renewal'}`,
    description: `ARR ${formatUsd(deal.arrUsd)} | Stage: ${deal.stage} | Renewal: ${deal.renewalDate}`,
    url: `${baseUrl}/jira/apps`,
    lastUpdated: nowIso,
    associations: [
      {
        associationType: 'customerOrg',
        values: [`customer-org:${slug}`],
      },
      ...(Array.isArray(deal.linkedIssueKeys) && deal.linkedIssueKeys.length > 0
        ? [
            {
              associationType: 'issueKeys',
              values: deal.linkedIssueKeys,
            },
          ]
        : []),
    ],
    attributes: {
      arrUsd: Number(deal.arrUsd) || 0,
      renewalDate: deal.renewalDate,
      stage: deal.stage || 'Renewal Discovery',
      slaTier: deal.slaTier || 'Platinum',
    },
  };

  return {
    customerOrgEntity,
    dealEntity,
  };
}

/**
 * Computes Renewal Health (0-100), Churn Risk Tier, and Risk-Weighted ARR Exposure ($)
 * by joining a customer deal node with live Jira blockers and Confluence QBR readiness.
 */
export function evaluateDealHealth({
  deal,
  linkedIssues = [],
  hasFreshQbrDoc = false,
  nowMs = Date.now(),
}) {
  const arrUsd = Math.max(0, Number(deal?.arrUsd) || 0);
  const renewalMs = deal?.renewalDate ? Date.parse(deal.renewalDate) : null;
  const daysToRenewal =
    renewalMs && !Number.isNaN(renewalMs)
      ? Math.round((renewalMs - nowMs) / (1000 * 60 * 60 * 24))
      : 90;

  const openIssues = linkedIssues.filter(
    (iss) => iss.fields?.status?.statusCategory?.key !== 'done'
  );
  const resolvedIssues = linkedIssues.filter(
    (iss) => iss.fields?.status?.statusCategory?.key === 'done'
  );

  const highSeverityOpen = openIssues.filter((iss) => {
    const p = (iss.fields?.priority?.name || 'Medium').toLowerCase();
    return p === 'highest' || p === 'high' || p === 'critical' || p === 'blocker';
  });

  // Start from 100 health and deduct risk penalties
  let riskPenalty = 0;
  const riskDrivers = [];

  // 1. Open Engineering / Support Blockers Penalty (0 - 50)
  if (highSeverityOpen.length > 0) {
    const pts = Math.min(40, highSeverityOpen.length * 20);
    riskPenalty += pts;
    riskDrivers.push(
      `${highSeverityOpen.length} high-priority Jira blocker(s) unresolved (${highSeverityOpen
        .map((i) => i.key)
        .join(', ')})`
    );
  }
  const normalOpenCount = openIssues.length - highSeverityOpen.length;
  if (normalOpenCount > 0) {
    const pts = Math.min(18, normalOpenCount * 9);
    riskPenalty += pts;
    riskDrivers.push(`${normalOpenCount} standard open customer escalation(s)`);
  }

  // 2. Renewal Window Urgency Multiplier / Penalty (0 - 30)
  if (daysToRenewal <= 14 && openIssues.length > 0) {
    riskPenalty += 30;
    riskDrivers.push(`Imminent renewal in ${daysToRenewal} day(s) while blockers remain open`);
  } else if (daysToRenewal <= 30 && openIssues.length > 0) {
    riskPenalty += 20;
    riskDrivers.push(`Renewal window closes in ${daysToRenewal} days with unresolved commitments`);
  } else if (daysToRenewal <= 14) {
    riskPenalty += 8;
    riskDrivers.push(`Final ${daysToRenewal}-day contracting window — verify CFO/legal sign-off`);
  }

  // 3. Executive QBR / Confluence Account Plan Coverage (0 - 12)
  if (!hasFreshQbrDoc && daysToRenewal <= 60) {
    riskPenalty += 12;
    riskDrivers.push('No Confluence Executive QBR / Renewal Account Plan linked within 60-day window');
  }

  // 4. SLA Tier Sensitivity (0 - 8)
  if ((deal?.slaTier || '').toLowerCase().includes('platinum') && highSeverityOpen.length > 0) {
    riskPenalty += 8;
    riskDrivers.push('Platinum SLA credit penalty clause exposed by high-priority open defect');
  }

  const healthScore = Math.max(0, Math.min(100, 100 - riskPenalty));
  const churnProbability = Number(((100 - healthScore) / 100).toFixed(2));
  const riskWeightedArrUsd = Math.round(arrUsd * churnProbability);

  let riskTier = 'HEALTHY';
  if (healthScore < 45 || (daysToRenewal <= 21 && highSeverityOpen.length > 0)) {
    riskTier = 'CHURN_CRITICAL';
  } else if (healthScore < 75 || openIssues.length > 0) {
    riskTier = 'AT_RISK';
  }

  const nextBestAction =
    riskTier === 'CHURN_CRITICAL'
      ? `Escalate ${highSeverityOpen.map((i) => i.key).join(', ') || openIssues.map((i) => i.key).join(', ')} to Engineering VP & schedule executive renewal save call within 24h.`
      : riskTier === 'AT_RISK'
      ? `Align CS & Engineering sprint capacity on ${openIssues.map((i) => i.key).join(', ') || 'account QBR doc'} ahead of ${daysToRenewal}d renewal.`
      : 'Account healthy — position multi-year expansion & seat growth proposal.';

  return {
    id: deal.id || slugifyAccount(deal.customerName),
    slug: deal.slug || slugifyAccount(deal.customerName),
    customerName: deal.customerName,
    dealName: deal.dealName || 'Enterprise Subscription Renewal',
    segment: deal.segment || 'Enterprise',
    slaTier: deal.slaTier || 'Platinum SLA',
    stage: deal.stage || 'Renewal Negotiation',
    csmOwner: deal.csmOwner || 'Customer Success',
    arrUsd,
    arrFormatted: formatUsd(arrUsd),
    renewalDate: deal.renewalDate,
    daysToRenewal,
    healthScore,
    riskTier,
    churnProbability,
    riskWeightedArrUsd,
    riskWeightedArrFormatted: formatUsd(riskWeightedArrUsd),
    openBlockerCount: openIssues.length,
    highSeverityBlockerCount: highSeverityOpen.length,
    resolvedBlockerCount: resolvedIssues.length,
    openBlockers: openIssues.map((i) => ({
      key: i.key,
      summary: i.fields?.summary || 'Linked issue',
      priority: i.fields?.priority?.name || 'Medium',
      status: i.fields?.status?.name || 'Open',
      assignee: i.fields?.assignee?.displayName || 'Unassigned',
    })),
    hasFreshQbrDoc,
    riskDrivers:
      riskDrivers.length > 0
        ? riskDrivers
        : ['Zero open Jira escalations and healthy renewal runway.'],
    nextBestAction,
  };
}

/**
 * Aggregates portfolio-level RevOps & CFO forecast metrics across all tracked Teamwork Graph deals.
 */
export function summarizePortfolioRevenue(evaluatedDeals = []) {
  const totalArrUsd = evaluatedDeals.reduce((sum, d) => sum + d.arrUsd, 0);
  const totalRiskWeightedArrUsd = evaluatedDeals.reduce(
    (sum, d) => sum + d.riskWeightedArrUsd,
    0
  );
  const criticalDeals = evaluatedDeals.filter((d) => d.riskTier === 'CHURN_CRITICAL');
  const atRiskDeals = evaluatedDeals.filter((d) => d.riskTier === 'AT_RISK');
  const healthyDeals = evaluatedDeals.filter((d) => d.riskTier === 'HEALTHY');

  const criticalArrUsd = criticalDeals.reduce((sum, d) => sum + d.arrUsd, 0);
  const avgHealthScore =
    evaluatedDeals.length > 0
      ? Math.round(
          evaluatedDeals.reduce((sum, d) => sum + d.healthScore, 0) /
            evaluatedDeals.length
        )
      : 100;

  return {
    dealCount: evaluatedDeals.length,
    totalArrUsd,
    totalArrFormatted: formatUsd(totalArrUsd),
    totalRiskWeightedArrUsd,
    totalRiskWeightedArrFormatted: formatUsd(totalRiskWeightedArrUsd),
    criticalArrUsd,
    criticalArrFormatted: formatUsd(criticalArrUsd),
    avgHealthScore,
    counts: {
      churnCritical: criticalDeals.length,
      atRisk: atRiskDeals.length,
      healthy: healthyDeals.length,
    },
  };
}
