import Resolver from '@forge/resolver';
import {
  getIssueRevenueImpactLive,
  linkDealToIssueLive,
} from '../services/teamworkGraphService.js';

const resolver = new Resolver();

resolver.define('getIssueRevenueImpact', async (req) => {
  const issueKey =
    req?.payload?.issueKey ||
    req?.context?.extension?.issue?.key;
  if (!issueKey) {
    throw new Error('No Jira issue key found in panel context.');
  }
  return getIssueRevenueImpactLive(issueKey);
});

resolver.define('linkDealToCurrentIssue', async (req) => {
  const issueKey =
    req?.payload?.issueKey ||
    req?.context?.extension?.issue?.key;
  const dealSlug = req?.payload?.dealSlug;
  await linkDealToIssueLive(dealSlug, issueKey);
  return getIssueRevenueImpactLive(issueKey);
});

export const handler = resolver.getDefinitions();
