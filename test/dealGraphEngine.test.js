import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTeamworkGraphEntities,
  evaluateDealHealth,
  summarizePortfolioRevenue,
} from '../src/core/dealGraphEngine.js';

const NOW = Date.parse('2026-12-11T12:00:00Z');

test('buildTeamworkGraphEntities produces valid atlassian:customer-org and atlassian:deal graph payloads', () => {
  const { customerOrgEntity, dealEntity } = buildTeamworkGraphEntities(
    {
      id: 'finserve-2026',
      customerName: 'FinServe Global',
      dealName: 'FY27 Core Enterprise Renewal',
      arrUsd: 480000,
      renewalDate: '2026-12-23',
      stage: 'Executive Escalation',
      slaTier: 'Platinum SLA',
      linkedIssueKeys: ['KAN-10', 'KAN-11'],
    },
    'https://one-atlas-epxd.atlassian.net'
  );

  assert.equal(customerOrgEntity.objectType, 'atlassian:customer-org');
  assert.equal(customerOrgEntity.id, 'customer-org:finserve-global');
  assert.equal(dealEntity.objectType, 'atlassian:deal');
  assert.equal(dealEntity.attributes.arrUsd, 480000);
  assert.equal(dealEntity.associations.length, 2);
});

test('evaluateDealHealth flags CHURN_CRITICAL when imminent <14d Platinum renewal has High-priority Jira blockers', () => {
  const evaluation = evaluateDealHealth({
    deal: {
      id: 'finserve',
      customerName: 'FinServe Global',
      arrUsd: 480000,
      renewalDate: '2026-12-22',
      slaTier: 'Platinum SLA',
    },
    linkedIssues: [
      {
        key: 'KAN-10',
        fields: {
          summary: 'SSO SAML assertion timeout blocking 1,200 seats',
          priority: { name: 'Highest' },
          status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
          assignee: { displayName: 'Ibrahim B' },
        },
      },
    ],
    hasFreshQbrDoc: false,
    nowMs: NOW,
  });

  assert.equal(evaluation.riskTier, 'CHURN_CRITICAL');
  assert.ok(evaluation.healthScore <= 40, `Expected health <= 40, got ${evaluation.healthScore}`);
  assert.ok(evaluation.riskWeightedArrUsd >= 280000);
  assert.equal(evaluation.highSeverityBlockerCount, 1);
});

test('summarizePortfolioRevenue aggregates total ARR and risk-weighted ARR accurately across portfolio', () => {
  const healthy = evaluateDealHealth({
    deal: {
      id: 'orbit',
      customerName: 'Orbit Retail',
      arrUsd: 220000,
      renewalDate: '2027-04-15',
      slaTier: 'Gold SLA',
    },
    linkedIssues: [],
    hasFreshQbrDoc: true,
    nowMs: NOW,
  });
  const critical = evaluateDealHealth({
    deal: {
      id: 'finserve',
      customerName: 'FinServe Global',
      arrUsd: 480000,
      renewalDate: '2026-12-20',
      slaTier: 'Platinum SLA',
    },
    linkedIssues: [
      {
        key: 'KAN-10',
        fields: {
          summary: 'Critical SSO outage',
          priority: { name: 'Highest' },
          status: { name: 'To Do', statusCategory: { key: 'new' } },
        },
      },
    ],
    hasFreshQbrDoc: false,
    nowMs: NOW,
  });

  const summary = summarizePortfolioRevenue([healthy, critical]);
  assert.equal(summary.totalArrUsd, 700000);
  assert.equal(summary.counts.healthy, 1);
  assert.equal(summary.counts.churnCritical, 1);
  assert.equal(summary.criticalArrUsd, 480000);
});
