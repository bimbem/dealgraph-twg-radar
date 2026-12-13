import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  BarChart,
  Box,
  Button,
  ButtonGroup,
  CodeBlock,
  DonutChart,
  DynamicTable,
  EmptyState,
  Heading,
  HelperMessage,
  Inline,
  Label,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Strong,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  Textfield,
} from '@forge/react';
import { invoke, NavigationTarget, router } from '@forge/bridge';

function tierLozenge(tier) {
  if (tier === 'CHURN_CRITICAL') return 'removed';
  if (tier === 'AT_RISK') return 'moved';
  return 'success';
}

const DealGraphGlobalPage = () => {
  const [radar, setRadar] = useState(null);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [savingDeal, setSavingDeal] = useState(false);
  const [banner, setBanner] = useState('');
  const [error, setError] = useState(null);

  const [customerName, setCustomerName] = useState('');
  const [dealName, setDealName] = useState('FY27 Enterprise Platform Renewal');
  const [arrUsd, setArrUsd] = useState('250000');
  const [renewalDate, setRenewalDate] = useState('2026-12-28');
  const [linkedIssueKey, setLinkedIssueKey] = useState('');

  const loadRadar = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await invoke('getPortfolioRadar');
      setRadar(res);
    } catch (err) {
      setError(err?.message || 'Unable to load DealGraph Revenue Radar.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRadar();
  }, []);

  const handleSeed = async () => {
    setSeeding(true);
    setError(null);
    setBanner('');
    try {
      const res = await invoke('seedPortfolio', {});
      setRadar(res.radar);
      setBanner(
        `Ingested ${res.seeded.dealsSeeded} enterprise accounts (${res.seeded.totalPortfolioArr} ARR) into Teamwork Graph and linked live Jira SLA escalations (${res.seeded.createdIssueKeys.join(
          ', '
        )}).`
      );
    } catch (err) {
      setError(err?.message || 'Failed seeding enterprise revenue portfolio.');
    } finally {
      setSeeding(false);
    }
  };

  const handleUpsertDeal = async () => {
    if (!customerName.trim()) {
      setError('Enter a Customer Organization Name before syncing to Teamwork Graph.');
      return;
    }
    setSavingDeal(true);
    setError(null);
    setBanner('');
    try {
      const res = await invoke('upsertDeal', {
        customerName: customerName.trim(),
        dealName: dealName.trim(),
        arrUsd: Number(arrUsd) || 150000,
        renewalDate: renewalDate.trim(),
        linkedIssueKey: linkedIssueKey.trim().toUpperCase(),
      });
      setRadar(res);
      setCustomerName('');
      setLinkedIssueKey('');
      setBanner(
        'Upserted atlassian:customer-org and atlassian:deal nodes into Teamwork Graph!'
      );
    } catch (err) {
      setError(err?.message || 'Unable to ingest deal into Teamwork Graph.');
    } finally {
      setSavingDeal(false);
    }
  };

  if (loading) {
    return (
      <Box padding="space.300">
        <Inline space="space.150" alignBlock="center">
          <Spinner size="large" />
          <Text>Traversing Teamwork Graph customer deals, ARR exposure, and Jira SLA blockers...</Text>
        </Inline>
      </Box>
    );
  }

  const deals = radar?.deals || [];
  const summary = radar?.summary || {
    dealCount: 0,
    totalArrFormatted: '$0',
    totalRiskWeightedArrFormatted: '$0',
    criticalArrFormatted: '$0',
    avgHealthScore: 100,
    counts: { churnCritical: 0, atRisk: 0, healthy: 0 },
  };
  const syncLogs = radar?.syncLogs || [];

  const barData = deals.map((d) => ({
    account: d.customerName,
    arrAtRisk: d.riskWeightedArrUsd,
    tier: d.riskTier,
  }));

  const donutData = [
    { tier: 'CHURN_CRITICAL', count: summary.counts.churnCritical },
    { tier: 'AT_RISK', count: summary.counts.atRisk },
    { tier: 'HEALTHY', count: summary.counts.healthy },
  ].filter((item) => item.count > 0);

  const dealRows = deals.map((d) => ({
    key: d.id,
    cells: [
      { key: 'cust', content: <Strong>{d.customerName}</Strong> },
      { key: 'arr', content: <Lozenge appearance="new" isBold>{d.arrFormatted}</Lozenge> },
      {
        key: 'exposed',
        content: (
          <Lozenge appearance={tierLozenge(d.riskTier)} isBold>
            {d.riskWeightedArrFormatted}
          </Lozenge>
        ),
      },
      {
        key: 'tier',
        content: (
          <Lozenge appearance={tierLozenge(d.riskTier)}>
            {`${d.riskTier} (${d.healthScore}/100)`}
          </Lozenge>
        ),
      },
      { key: 'renew', content: <Text>{`${d.daysToRenewal}d (${d.renewalDate})`}</Text> },
      {
        key: 'blockers',
        content:
          d.openBlockers.length > 0 ? (
            <Inline space="space.100" shouldWrap>
              {d.openBlockers.map((b) => (
                <Button
                  key={b.key}
                  appearance="default"
                  spacing="compact"
                  iconAfter="shortcut"
                  onClick={() =>
                    router.open({ target: NavigationTarget.Issue, issueKey: b.key })
                  }
                >
                  {`${b.key} (${b.priority})`}
                </Button>
              ))}
            </Inline>
          ) : (
            <Lozenge appearance="success">0 Blockers</Lozenge>
          ),
      },
      { key: 'nba', content: <Text>{d.nextBestAction}</Text> },
    ],
  }));

  const syncRows = syncLogs.map((log, i) => ({
    key: `${log.dealId}-${i}`,
    cells: [
      { key: 'cust', content: <Strong>{log.customerName}</Strong> },
      { key: 'types', content: <Lozenge appearance="new">{log.objectTypes.join(', ')}</Lozenge> },
      { key: 'mode', content: <Text>{log.ingestionMode}</Text> },
      { key: 'time', content: <Text>{log.syncedAt.slice(0, 19).replace('T', ' ')}</Text> },
    ],
  }));

  const twgArchitecture = `Teamwork Graph Module : graph:connector (key: dealgraph-connector)
Ingested Object Types : atlassian:customer-org, atlassian:deal
Graph Query Surfaces  : api.asUser().requestTeamworkGraph(...) + api.asApp().requestConnectedData(...)
Teamwork Graph Scopes :
  - write:object:jira / read:object:jira / delete:object:jira
  - write:deal-info:jira / read:deal-info:jira
  - read:graph:deal:external / read:graph:customer-org:external
  - read:graph:issue:jira / read:graph:project:jira / read:graph:team:atlassian`;

  return (
    <Box padding="space.300">
      <Stack space="space.250">
        <Inline spread="space-between" alignBlock="center" shouldWrap>
          <Stack space="space.050">
            <Heading size="large">
              DealGraph — Teamwork Graph Revenue, Renewal & SLA Blocker Radar
            </Heading>
            <Text>
              Built for RevOps, Customer Success, Sales & CFO teams: connects customer ARR renewals in Teamwork Graph directly to engineering Jira blockers.
            </Text>
          </Stack>
          <ButtonGroup>
            <Button
              appearance="primary"
              isDisabled={seeding}
              onClick={handleSeed}
            >
              {seeding ? 'Ingesting Enterprise Deals...' : 'Seed Enterprise Portfolio ($1.42M ARR)'}
            </Button>
            <Button onClick={loadRadar}>Refresh Graph</Button>
          </ButtonGroup>
        </Inline>

        {error && (
          <SectionMessage title="DealGraph Notice" appearance="error">
            <Text>{error}</Text>
          </SectionMessage>
        )}

        {banner && (
          <SectionMessage title="Teamwork Graph Sync Complete" appearance="confirmation">
            <Text>{banner}</Text>
          </SectionMessage>
        )}

        <SectionMessage
          title={`Portfolio ARR: ${summary.totalArrFormatted} (${summary.dealCount} Accounts) | Risk-Weighted ARR Exposed: ${summary.totalRiskWeightedArrFormatted} | Critical Churn ARR: ${summary.criticalArrFormatted}`}
          appearance={summary.counts.churnCritical > 0 ? 'warning' : 'confirmation'}
        >
          <Inline space="space.150" alignBlock="center" shouldWrap>
            <Lozenge appearance="removed" isBold>
              {`CHURN CRITICAL: ${summary.counts.churnCritical}`}
            </Lozenge>
            <Lozenge appearance="moved" isBold>
              {`AT RISK: ${summary.counts.atRisk}`}
            </Lozenge>
            <Lozenge appearance="success" isBold>
              {`HEALTHY: ${summary.counts.healthy}`}
            </Lozenge>
            <Lozenge appearance="new">
              {`Avg Health: ${summary.avgHealthScore}/100 | Graph: ${
                radar?.twgContext?.apiSurface || 'Active'
              }`}
            </Lozenge>
          </Inline>
        </SectionMessage>

        <Tabs id="dealgraph-global-tabs">
          <TabList>
            <Tab>Executive Renewal Radar</Tab>
            <Tab>Ingest Deal into Teamwork Graph</Tab>
            <Tab>Teamwork Graph Sync Telemetry</Tab>
          </TabList>

          <TabPanel>
            <Box paddingBlockStart="space.200">
              {deals.length === 0 ? (
                <EmptyState
                  header="No Customer Deals Ingested into Teamwork Graph Yet"
                  description="Click 'Seed Enterprise Portfolio ($1.42M ARR)' above to ingest 4 enterprise customer renewals (FinServe Global, MedCore Health, Apex Logistics, Orbit Retail) and link live Jira SLA escalations."
                  primaryAction={
                    <Button
                      appearance="primary"
                      isDisabled={seeding}
                      onClick={handleSeed}
                    >
                      Seed Enterprise Portfolio ($1.42M ARR)
                    </Button>
                  }
                />
              ) : (
                <Stack space="space.250">
                  <Inline space="space.200" shouldWrap>
                    <Box>
                      <BarChart
                        title="Risk-Weighted ARR Exposed by Customer ($ USD)"
                        subtitle="Calculated from Renewal Countdown, Open High-Severity Jira Blockers & SLA Penalties"
                        height={260}
                        data={barData}
                        xAccessor="account"
                        yAccessor="arrAtRisk"
                        colorAccessor="tier"
                      />
                    </Box>
                    {donutData.length > 0 && (
                      <Box>
                        <DonutChart
                          title="Account Health Distribution"
                          subtitle="Enterprise renewal accounts by churn tier"
                          height={260}
                          data={donutData}
                          colorAccessor="tier"
                          valueAccessor="count"
                        />
                      </Box>
                    )}
                  </Inline>

                  <DynamicTable
                    head={{
                      cells: [
                        { key: 'cust', content: 'Customer Account' },
                        { key: 'arr', content: 'Contract ARR' },
                        { key: 'exposed', content: 'ARR at Risk' },
                        { key: 'tier', content: 'Health Score' },
                        { key: 'renew', content: 'Renewal Date' },
                        { key: 'blockers', content: 'Linked Jira Blockers' },
                        { key: 'nba', content: 'RevOps & CS Action Plan' },
                      ],
                    }}
                    rows={dealRows}
                  />
                </Stack>
              )}
            </Box>
          </TabPanel>

          <TabPanel>
            <Box paddingBlockStart="space.200">
              <Stack space="space.150">
                <Heading size="medium">
                  Ingest or Update Customer Renewal in Atlassian Teamwork Graph
                </Heading>
                <Text>
                  Publishes canonical `atlassian:customer-org` and `atlassian:deal` objects via DealGraph's `graph:connector` and correlates any linked Jira escalation key.
                </Text>

                <Label labelFor="dg-cust-name">Customer Organization Name</Label>
                <Textfield
                  id="dg-cust-name"
                  placeholder="e.g. Stripe Enterprise, Acme Financial"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                />

                <Label labelFor="dg-deal-name">Renewal / Expansion Deal Title</Label>
                <Textfield
                  id="dg-deal-name"
                  value={dealName}
                  onChange={(e) => setDealName(e.target.value)}
                />

                <Inline space="space.150" shouldWrap>
                  <Box>
                    <Label labelFor="dg-arr">Annual Recurring Revenue (USD)</Label>
                    <Textfield
                      id="dg-arr"
                      value={arrUsd}
                      onChange={(e) => setArrUsd(e.target.value)}
                    />
                  </Box>
                  <Box>
                    <Label labelFor="dg-renewal">Contract Renewal Date (YYYY-MM-DD)</Label>
                    <Textfield
                      id="dg-renewal"
                      value={renewalDate}
                      onChange={(e) => setRenewalDate(e.target.value)}
                    />
                  </Box>
                  <Box>
                    <Label labelFor="dg-issue">Linked Jira Escalation Key (optional)</Label>
                    <Textfield
                      id="dg-issue"
                      placeholder="e.g. KAN-4"
                      value={linkedIssueKey}
                      onChange={(e) => setLinkedIssueKey(e.target.value)}
                    />
                  </Box>
                </Inline>

                <HelperMessage>
                  Automatically computes renewal health score and risk-weighted ARR exposure upon ingestion.
                </HelperMessage>

                <Box>
                  <Button
                    appearance="primary"
                    isDisabled={savingDeal}
                    onClick={handleUpsertDeal}
                  >
                    {savingDeal ? 'Syncing to Teamwork Graph...' : 'Upsert Deal into Teamwork Graph'}
                  </Button>
                </Box>
              </Stack>
            </Box>
          </TabPanel>

          <TabPanel>
            <Box paddingBlockStart="space.200">
              <Stack space="space.200">
                <CodeBlock language="yaml" text={twgArchitecture} />
                {syncRows.length > 0 && (
                  <DynamicTable
                    head={{
                      cells: [
                        { key: 'cust', content: 'Account' },
                        { key: 'types', content: 'Teamwork Graph Objects' },
                        { key: 'mode', content: 'Sync Transport' },
                        { key: 'time', content: 'Synced (UTC)' },
                      ],
                    }}
                    rows={syncRows}
                  />
                )}
              </Stack>
            </Box>
          </TabPanel>
        </Tabs>
      </Stack>
    </Box>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <DealGraphGlobalPage />
  </React.StrictMode>
);
