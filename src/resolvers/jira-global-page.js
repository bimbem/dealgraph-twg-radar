import Resolver from '@forge/resolver';
import {
  getPortfolioRadarLive,
  seedEnterpriseRevenuePortfolio,
  updateDealStageLive,
  upsertCustomerDealLive,
} from '../services/teamworkGraphService.js';

const resolver = new Resolver();

resolver.define('getPortfolioRadar', async () => {
  return getPortfolioRadarLive();
});

resolver.define('upsertDeal', async (req) => {
  const payload = req?.payload || {};
  await upsertCustomerDealLive({
    customerName: payload.customerName,
    dealName: payload.dealName,
    arrUsd: Number(payload.arrUsd) || 100000,
    renewalDate: payload.renewalDate,
    stage: payload.stage || 'Renewal Negotiation',
    slaTier: payload.slaTier || 'Platinum SLA',
    linkedIssueKeys: payload.linkedIssueKey ? [payload.linkedIssueKey] : [],
  });
  return getPortfolioRadarLive();
});

resolver.define('updateDealStage', async (req) => {
  const { dealSlug, stage } = req?.payload || {};
  await updateDealStageLive(dealSlug, stage);
  return getPortfolioRadarLive();
});

resolver.define('seedPortfolio', async (req) => {
  const projectKey = String(req?.payload?.projectKey || '').trim().toUpperCase();
  const seeded = await seedEnterpriseRevenuePortfolio(projectKey);
  const radar = await getPortfolioRadarLive();
  return {
    seeded,
    radar,
  };
});

export const handler = resolver.getDefinitions();
