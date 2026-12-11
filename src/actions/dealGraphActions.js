import {
  getIssueRevenueImpactLive,
  getPortfolioRadarLive,
  handleGraphConnectionChange,
  upsertCustomerDealLive,
} from '../services/teamworkGraphService.js';

export async function onGraphConnectionChange(event) {
  return handleGraphConnectionChange(event);
}

export async function queryArrAtRiskAction() {
  const radar = await getPortfolioRadarLive();
  return {
    summary: radar.summary,
    twgContext: radar.twgContext,
    topAtRiskDeals: radar.deals.slice(0, 10),
  };
}

export async function syncDealToGraphAction(payload) {
  return upsertCustomerDealLive({
    customerName: payload?.customerName,
    dealName: payload?.dealName,
    arrUsd: Number(payload?.arrUsd) || 150000,
    renewalDate: payload?.renewalDate,
    stage: payload?.stage || 'Renewal Negotiation',
    slaTier: payload?.slaTier || 'Platinum SLA',
    linkedIssueKeys: payload?.issueKey ? [payload.issueKey] : [],
  });
}

export async function getIssueRevenueImpactAction(payload) {
  const issueKey = String(payload?.issueKey || '').trim().toUpperCase();
  if (!issueKey) {
    return { error: 'Missing required input: issueKey.' };
  }
  return getIssueRevenueImpactLive(issueKey);
}
