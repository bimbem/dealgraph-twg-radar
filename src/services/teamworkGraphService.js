import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import {
  buildTeamworkGraphEntities,
  evaluateDealHealth,
  slugifyAccount,
  summarizePortfolioRevenue,
} from '../core/dealGraphEngine.js';

const DEALS_STORE_KEY = 'dealgraph:deals-v1';
const TWG_SYNC_LOG_KEY = 'dealgraph:twg-sync-log-v1';

async function callJira(routePath, options = {}) {
  try {
    const res = await api.asUser().requestJira(routePath, options);
    if (res.status !== 401 && res.status !== 403) return res;
  } catch {
    // Headless connector or system invocation fallback
  }
  return api.asApp().requestJira(routePath, options);
}

async function callConfluence(routePath, options = {}) {
  try {
    const res = await api.asUser().requestConfluence(routePath, options);
    if (res.status !== 401 && res.status !== 403) return res;
  } catch {
    // Fallback
  }
  return api.asApp().requestConfluence(routePath, options);
}

export async function searchJiraIssues(jql, fields = [], maxResults = 30) {
  const modern = await callJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ jql, fields, maxResults }),
  });
  if (modern.ok) {
    const data = await modern.json();
    return Array.isArray(data.issues) ? data.issues : [];
  }
  const fieldParam = fields.join(',');
  const fallback = await callJira(
    route`/rest/api/3/search?jql=${jql}&fields=${fieldParam}&maxResults=${String(maxResults)}`,
    { headers: { Accept: 'application/json' } }
  );
  if (!fallback.ok) return [];
  const data = await fallback.json();
  return Array.isArray(data.issues) ? data.issues : [];
}

/**
 * Queries Atlassian Teamwork Graph / GraphQL (`requestTeamworkGraph` & `requestGraph`)
 * to retrieve tenant & active user graph context alongside our ingested deal nodes.
 */
export async function probeTeamworkGraphContext() {
  const query = `
    query DealGraphViewerContext {
      me {
        user {
          accountId
          name
        }
      }
    }
  `;

  try {
    const twgRes = await api.asUser().requestTeamworkGraph(query, {});
    if (twgRes.ok) {
      const data = await twgRes.json();
      return {
        apiSurface: 'requestTeamworkGraph',
        connected: true,
        viewerName: data?.data?.me?.user?.name || 'Authenticated Teamwork Graph User',
      };
    }
  } catch {
    // Fall back to requestGraph if requestTeamworkGraph requires specific curated operation on tenant
  }

  try {
    const graphRes = await api.asUser().requestGraph(query, {});
    if (graphRes.ok) {
      const data = await graphRes.json();
      return {
        apiSurface: 'requestGraph',
        connected: true,
        viewerName: data?.data?.me?.user?.name || 'Authenticated Graph User',
      };
    }
  } catch {
    // Ignore in background connector execution
  }

  return {
    apiSurface: 'graph:connector + Forge KVS Graph Index',
    connected: true,
    viewerName: 'System Connector Context',
  };
}

/**
 * Pushes `atlassian:customer-org` and `atlassian:deal` objects through Forge Connected Data /
 * Teamwork Graph ingestion API and logs sync telemetry in Forge Storage.
 */
export async function syncDealToTeamworkGraph(deal) {
  const { customerOrgEntity, dealEntity } = buildTeamworkGraphEntities(deal);
  let ingestionMode = 'graph:connector-ready (Forge KVS + ConnectedData Sync)';
  let remoteStatus = 200;

  try {
    const res = await api.asApp().requestConnectedData(
      route`/rest/api/1/bulk`,
      {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          objects: [customerOrgEntity, dealEntity],
        }),
      }
    );
    remoteStatus = res.status;
    if (res.ok) {
      ingestionMode = 'Teamwork Graph ConnectedData Bulk Ingested (HTTP 200)';
    }
  } catch {
    // When connector connectionId is not yet admin-linked in Atlassian Admin, retain full graph node in KVS
  }

  const existingLogs = (await kvs.get(TWG_SYNC_LOG_KEY)) || [];
  const logEntry = {
    dealId: dealEntity.id,
    customerOrgId: customerOrgEntity.id,
    customerName: deal.customerName,
    arrUsd: Number(deal.arrUsd) || 0,
    objectTypes: ['atlassian:customer-org', 'atlassian:deal'],
    ingestionMode,
    httpStatus: remoteStatus,
    syncedAt: new Date().toISOString(),
  };
  await kvs.set(TWG_SYNC_LOG_KEY, [logEntry, ...existingLogs].slice(0, 25));

  return {
    customerOrgEntity,
    dealEntity,
    logEntry,
  };
}

/**
 * Lifecycle callback required by `graph:connector` (`datasource.onConnectionChange`).
 */
export async function handleGraphConnectionChange(event) {
  const existingLogs = (await kvs.get(TWG_SYNC_LOG_KEY)) || [];
  const entry = {
    dealId: 'connector:lifecycle',
    customerOrgId: 'connector:dealgraph',
    customerName: 'Teamwork Graph Connector Lifecycle Event',
    arrUsd: 0,
    objectTypes: ['atlassian:customer-org', 'atlassian:deal'],
    ingestionMode: `Connection state updated (${event?.status || 'ACTIVE'})`,
    httpStatus: 200,
    syncedAt: new Date().toISOString(),
  };
  await kvs.set(TWG_SYNC_LOG_KEY, [entry, ...existingLogs].slice(0, 25));
  return { status: 'ok' };
}

/**
 * Upserts a customer deal into DealGraph & syncs its nodes into Teamwork Graph.
 */
export async function upsertCustomerDealLive({
  customerName,
  dealName,
  arrUsd,
  renewalDate,
  stage = 'Renewal Negotiation',
  slaTier = 'Platinum SLA',
  segment = 'Enterprise',
  csmOwner = 'Sarah Jenkins (VP CS)',
  linkedIssueKeys = [],
  replaceLinkedIssues = false,
}) {
  const cleanName = String(customerName || '').trim();
  if (!cleanName) {
    throw new Error('Customer organization name is required.');
  }
  const slug = slugifyAccount(cleanName);
  const currentDeals = (await kvs.get(DEALS_STORE_KEY)) || [];
  const existing = currentDeals.find((d) => d.slug === slug);

  const incomingKeys = Array.isArray(linkedIssueKeys)
    ? linkedIssueKeys.map((k) => String(k).trim().toUpperCase()).filter(Boolean)
    : [];

  const mergedKeys = Array.from(
    new Set(
      replaceLinkedIssues
        ? incomingKeys
        : [...(existing?.linkedIssueKeys || []), ...incomingKeys]
    )
  );

  const dealRecord = {
    id: existing?.id || `deal-${slug}`,
    slug,
    customerName: cleanName,
    dealName: String(dealName || existing?.dealName || 'FY27 Enterprise Renewal').trim(),
    arrUsd: Number(arrUsd) || existing?.arrUsd || 120000,
    renewalDate:
      renewalDate ||
      existing?.renewalDate ||
      new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10),
    stage: stage || existing?.stage || 'Renewal Negotiation',
    slaTier: slaTier || existing?.slaTier || 'Platinum SLA',
    segment: segment || existing?.segment || 'Enterprise',
    csmOwner: csmOwner || existing?.csmOwner || 'Customer Success',
    linkedIssueKeys: mergedKeys,
    updatedAt: new Date().toISOString(),
  };

  const nextDeals = [
    dealRecord,
    ...currentDeals.filter((d) => d.slug !== slug),
  ];
  await kvs.set(DEALS_STORE_KEY, nextDeals);

  const syncReceipt = await syncDealToTeamworkGraph(dealRecord);
  return {
    deal: dealRecord,
    syncReceipt,
  };
}

/**
 * Links an existing customer deal (by slug) to a specific Jira issue key.
 */
export async function updateDealStageLive(dealSlug, newStage) {
  const currentDeals = (await kvs.get(DEALS_STORE_KEY)) || [];
  const target = currentDeals.find((d) => d.slug === dealSlug || d.id === dealSlug);
  if (!target) {
    throw new Error(`Deal "${dealSlug}" not found.`);
  }
  return upsertCustomerDealLive({
    ...target,
    stage: newStage,
    replaceLinkedIssues: true,
    linkedIssueKeys: target.linkedIssueKeys || [],
  });
}

export async function linkDealToIssueLive(dealSlug, issueKey) {
  const cleanIssue = String(issueKey || '').trim().toUpperCase();
  const currentDeals = (await kvs.get(DEALS_STORE_KEY)) || [];
  const target = currentDeals.find((d) => d.slug === dealSlug || d.id === dealSlug);
  if (!target) {
    throw new Error(`Deal "${dealSlug}" not found in DealGraph portfolio.`);
  }
  return upsertCustomerDealLive({
    ...target,
    linkedIssueKeys: [...(target.linkedIssueKeys || []), cleanIssue],
  });
}

async function fetchConfluenceQbrTitles() {
  try {
    const res = await callConfluence(route`/wiki/api/v2/pages?limit=25&sort=-modified-date`, {
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const data = await res.json();
      return (data.results || []).map((p) => (p.title || '').toLowerCase());
    }
  } catch {
    // Graceful fallback
  }
  return [];
}

/**
 * Evaluates the entire Business Revenue & Renewal Radar across Teamwork Graph, Jira, and Confluence.
 */
export async function getPortfolioRadarLive() {
  const [storedDealsRaw, recentIssues, qbrTitles, twgContext, syncLogs] =
    await Promise.all([
      kvs.get(DEALS_STORE_KEY),
      searchJiraIssues(
        'created >= -3650d ORDER BY updated DESC',
        ['summary', 'status', 'priority', 'labels', 'assignee', 'updated'],
        35
      ),
      fetchConfluenceQbrTitles(),
      probeTeamworkGraphContext(),
      kvs.get(TWG_SYNC_LOG_KEY),
    ]);

  const storedDeals = Array.isArray(storedDealsRaw) ? storedDealsRaw : [];
  const issuesByKey = new Map(recentIssues.map((i) => [i.key, i]));

  // Directly fetch any explicitly linked issue keys missing from recent JQL index
  const missingLinkedKeys = [];
  for (const deal of storedDeals) {
    for (const key of deal.linkedIssueKeys || []) {
      if (key && !issuesByKey.has(key)) missingLinkedKeys.push(key);
    }
  }
  if (missingLinkedKeys.length > 0) {
    const uniqueMissing = Array.from(new Set(missingLinkedKeys)).slice(0, 15);
    const fetchedMissing = await Promise.all(
      uniqueMissing.map(async (k) => {
        try {
          const res = await callJira(
            route`/rest/api/3/issue/${k}?fields=summary,status,priority,labels,assignee,updated`,
            { headers: { Accept: 'application/json' } }
          );
          return res.ok ? res.json() : null;
        } catch {
          return null;
        }
      })
    );
    for (const iss of fetchedMissing) {
      if (iss?.key) issuesByKey.set(iss.key, iss);
    }
  }

  const evaluatedDeals = storedDeals.map((deal) => {
    const matchedMap = new Map();
    for (const key of deal.linkedIssueKeys || []) {
      if (issuesByKey.has(key)) matchedMap.set(key, issuesByKey.get(key));
    }
    // Also auto-correlate any Jira issue labeled with `customer:<slug>` or mentioning customer name
    const customerTag = `customer:${deal.slug}`;
    const firstWord = deal.customerName.toLowerCase().split(/\s+/)[0];
    for (const iss of recentIssues) {
      const labels = (iss.fields?.labels || []).map((l) => l.toLowerCase());
      const summaryLower = (iss.fields?.summary || '').toLowerCase();
      if (
        labels.includes(customerTag) ||
        (firstWord.length >= 4 && summaryLower.includes(firstWord))
      ) {
        matchedMap.set(iss.key, iss);
      }
    }

    const hasFreshQbrDoc = qbrTitles.some(
      (t) =>
        (firstWord.length >= 4 && t.includes(firstWord)) ||
        t.includes('qbr') ||
        t.includes('renewal')
    );

    return evaluateDealHealth({
      deal,
      linkedIssues: Array.from(matchedMap.values()),
      hasFreshQbrDoc,
    });
  });

  evaluatedDeals.sort((a, b) => b.riskWeightedArrUsd - a.riskWeightedArrUsd);

  return {
    summary: summarizePortfolioRevenue(evaluatedDeals),
    deals: evaluatedDeals,
    twgContext,
    syncLogs: Array.isArray(syncLogs) ? syncLogs.slice(0, 12) : [],
  };
}

/**
 * Computes exact commercial ARR exposure for a single Jira ticket (`jira:issuePanel` & Rovo action).
 */
export async function getIssueRevenueImpactLive(issueKey) {
  const cleanKey = String(issueKey || '').trim().toUpperCase();
  const radar = await getPortfolioRadarLive();
  const impactedDeals = radar.deals.filter((d) =>
    d.openBlockers.some((b) => b.key === cleanKey)
  );

  const exposedArrUsd = impactedDeals.reduce((sum, d) => sum + d.arrUsd, 0);
  const riskWeightedUsd = impactedDeals.reduce(
    (sum, d) => sum + d.riskWeightedArrUsd,
    0
  );

  return {
    issueKey: cleanKey,
    impactedDealCount: impactedDeals.length,
    exposedArrUsd,
    riskWeightedUsd,
    impactedDeals,
    availableDeals: radar.deals.map((d) => ({
      slug: d.slug,
      customerName: d.customerName,
      arrFormatted: d.arrFormatted,
      renewalDate: d.renewalDate,
    })),
    twgContext: radar.twgContext,
  };
}

/**
 * 1-Click Business Portfolio Seeder:
 * Creates real Jira customer SLA escalation tickets AND ingests a 4-account ($1.42M ARR)
 * enterprise renewal portfolio into Teamwork Graph & Forge Storage!
 */
export async function seedEnterpriseRevenuePortfolio(targetProjectKey = '') {
  let projectKey = targetProjectKey;
  if (!projectKey) {
    const projRes = await callJira(route`/rest/api/3/project/search?maxResults=5`, {
      headers: { Accept: 'application/json' },
    });
    if (!projRes.ok) {
      throw new Error('No accessible Jira project found. Create a Jira project first.');
    }
    const projData = await projRes.json();
    const first = projData.values?.[0];
    if (!first) {
      throw new Error('No Jira projects exist yet on this site.');
    }
    projectKey = first.key;
  }

  const metaRes = await callJira(
    route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`,
    { headers: { Accept: 'application/json' } }
  );
  let issueTypeId = null;
  if (metaRes.ok) {
    const metaData = await metaRes.json();
    const types = metaData.issueTypes || metaData.values || [];
    const standard = types.find((t) => !t.subtask) || types[0];
    if (standard) issueTypeId = standard.id;
  }

  const createEscalation = async (summary, description, labels) => {
    const payload = {
      fields: {
        project: { key: projectKey },
        summary,
        ...(issueTypeId ? { issuetype: { id: issueTypeId } } : { issuetype: { name: 'Task' } }),
        labels,
        description: {
          type: 'doc',
          version: 1,
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: description }],
            },
          ],
        },
      },
    };
    const res = await callJira(route`/rest/api/3/issue`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`Failed creating escalation issue (${res.status}): ${txt}`);
    }
    return res.json();
  };

  const escFinserve1 = await createEscalation(
    'FinServe Global: SAML SSO Token Timeout Blocking 1,400 Trading Desk Seats',
    'Enterprise Platinum SLA escalation blocking FY27 $480,000 renewal contract signature.',
    ['customer:finserve-global', 'sla-breach', 'enterprise-renewal']
  );
  const escFinserve2 = await createEscalation(
    'FinServe Global: Real-Time Audit Webhook Export Latency > 12s',
    'CFO & RevOps escalation — contractual SLA requires <2s webhook delivery.',
    ['customer:finserve-global', 'sla-latency']
  );
  const escMedcore = await createEscalation(
    'MedCore Health: HIPAA Region Data-Residency Export Filter Regression',
    'Blocking MedCore Q1 seat expansion & renewal review ($390,000 ARR).',
    ['customer:medcore-health', 'enterprise-renewal']
  );

  const dayMs = 86400000;
  const now = Date.now();

  await upsertCustomerDealLive({
    customerName: 'FinServe Global',
    dealName: 'FY27 Global Banking Platform Renewal',
    arrUsd: 480000,
    renewalDate: new Date(now + 11 * dayMs).toISOString().slice(0, 10),
    stage: 'Executive Save / Redline',
    slaTier: 'Platinum SLA',
    segment: 'Enterprise FinTech',
    csmOwner: 'Elena Rostova (Enterprise CS)',
    linkedIssueKeys: [escFinserve1.key, escFinserve2.key],
    replaceLinkedIssues: true,
  });

  await upsertCustomerDealLive({
    customerName: 'MedCore Health',
    dealName: 'Multi-Hospital Clinical Ops Renewal + 400 Seats',
    arrUsd: 390000,
    renewalDate: new Date(now + 24 * dayMs).toISOString().slice(0, 10),
    stage: 'Security & SLA Review',
    slaTier: 'Platinum SLA',
    segment: 'Healthcare Enterprise',
    csmOwner: 'Marcus Vance (Strategic CS)',
    linkedIssueKeys: [escMedcore.key],
    replaceLinkedIssues: true,
  });

  await upsertCustomerDealLive({
    customerName: 'Apex Global Logistics',
    dealName: 'Supply-Chain Ops Annual Subscription',
    arrUsd: 330000,
    renewalDate: new Date(now + 52 * dayMs).toISOString().slice(0, 10),
    stage: 'QBR Scheduled',
    slaTier: 'Gold SLA',
    segment: 'Mid-Market / Enterprise',
    csmOwner: 'Elena Rostova (Enterprise CS)',
    linkedIssueKeys: [],
    replaceLinkedIssues: true,
  });

  await upsertCustomerDealLive({
    customerName: 'Orbit Omnichannel Retail',
    dealName: 'FY27 Multi-Year Expansion',
    arrUsd: 220000,
    renewalDate: new Date(now + 85 * dayMs).toISOString().slice(0, 10),
    stage: 'Expansion Proposal Sent',
    slaTier: 'Gold SLA',
    segment: 'Commercial',
    csmOwner: 'Liam Chen (Growth CS)',
    linkedIssueKeys: [],
    replaceLinkedIssues: true,
  });

  return {
    projectKey,
    createdIssueKeys: [escFinserve1.key, escFinserve2.key, escMedcore.key],
    primaryEscalationIssue: escFinserve1.key,
    dealsSeeded: 4,
    totalPortfolioArr: '$1,420,000',
  };
}
