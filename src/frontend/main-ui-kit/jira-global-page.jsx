import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Badge,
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
  ProgressBar,
  ProgressTracker,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Strong,
  Tag,
  TagGroup,
  Text,
  Textfield,
  xcss,
} from '@forge/react';
import { invoke, NavigationTarget, router } from '@forge/bridge';

const kpiPurpleStyle = xcss({
  backgroundColor: 'color.background.accent.purple.subtlest',
  padding: 'space.200',
  borderRadius: '8px',
});

const kpiRedStyle = xcss({
  backgroundColor: 'color.background.accent.red.subtlest',
  padding: 'space.200',
  borderRadius: '8px',
});

const kpiOrangeStyle = xcss({
  backgroundColor: 'color.background.accent.orange.subtlest',
  padding: 'space.200',
  borderRadius: '8px',
});

const kpiTealStyle = xcss({
  backgroundColor: 'color.background.accent.teal.subtlest',
  padding: 'space.200',
  borderRadius: '8px',
});

const laneRedStyle = xcss({
  backgroundColor: 'color.background.accent.red.subtlest',
  padding: 'space.200',
  borderRadius: '12px',
});

const laneYellowStyle = xcss({
  backgroundColor: 'color.background.accent.yellow.subtlest',
  padding: 'space.200',
  borderRadius: '12px',
});

const laneGreenStyle = xcss({
  backgroundColor: 'color.background.accent.green.subtlest',
  padding: 'space.200',
  borderRadius: '12px',
});

const accountCardStyle = xcss({
  backgroundColor: 'color.background.input',
  padding: 'space.200',
  borderRadius: '8px',
});

const graphNodePurpleStyle = xcss({
  backgroundColor: 'color.background.accent.purple.subtler',
  padding: 'space.150',
  borderRadius: '8px',
});

const graphNodeBlueStyle = xcss({
  backgroundColor: 'color.background.accent.blue.subtler',
  padding: 'space.150',
  borderRadius: '8px',
});

const graphNodeRedStyle = xcss({
  backgroundColor: 'color.background.accent.red.subtler',
  padding: 'space.150',
  borderRadius: '8px',
});

const STAGE_OPTIONS = [
  { label: '1. QBR Scheduled & Discovery', value: 'QBR Scheduled' },
  { label: '2. Security & SLA Review', value: 'Security & SLA Review' },
  { label: '3. Executive Save / Redline', value: 'Executive Save / Redline' },
  { label: '4. Expansion Proposal Sent', value: 'Expansion Proposal Sent' },
  { label: '5. Closed Renewed (FY27)', value: 'Closed Renewed' },
];

function buildProgressStages(stageName = '') {
  const s = stageName.toLowerCase();
  let activeIdx = 1;
  if (s.includes('qbr') || s.includes('discovery')) activeIdx = 0;
  else if (s.includes('security') || s.includes('sla')) activeIdx = 1;
  else if (s.includes('save') || s.includes('redline') || s.includes('negotiation')) activeIdx = 2;
  else if (s.includes('expansion') || s.includes('proposal')) activeIdx = 2;
  else if (s.includes('closed') || s.includes('renewed')) activeIdx = 3;

  const labels = [
    { id: 'discovery', label: '1. QBR & Discovery' },
    { id: 'sla', label: '2. SLA & Blocker Audit' },
    { id: 'redline', label: '3. Commercial Redline' },
    { id: 'closed', label: '4. Closed Renewed' },
  ];

  return labels.map((item, idx) => ({
    id: item.id,
    label: item.label,
    percentageComplete: idx < activeIdx ? 100 : idx === activeIdx ? 50 : 0,
    status: idx < activeIdx ? 'visited' : idx === activeIdx ? 'current' : 'unvisited',
  }));
}

function tierLozenge(tier) {
  if (tier === 'CHURN_CRITICAL') return 'removed';
  if (tier === 'AT_RISK') return 'moved';
  return 'success';
}

const DealGraphGlobalPage = () => {
  const [radar, setRadar] = useState(null);
  const [activeView, setActiveView] = useState('pipeline');
  const [selectedSlug, setSelectedSlug] = useState(null);
  const [stageOption, setStageOption] = useState(STAGE_OPTIONS[2]);
  const [updatingStage, setUpdatingStage] = useState(false);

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
      if (res?.deals?.length > 0 && !selectedSlug) {
        setSelectedSlug(res.deals[0].slug);
      }
    } catch (err) {
      setError(err?.message || 'Unable to load DealGraph Executive Workspace.');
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
      if (res.radar?.deals?.length > 0) {
        setSelectedSlug(res.radar.deals[0].slug);
      }
      setBanner(
        `Synced ${res.seeded.dealsSeeded} enterprise customer renewals (${res.seeded.totalPortfolioArr} ARR) into Atlassian Teamwork Graph with live SLA blockers (${res.seeded.createdIssueKeys.join(
          ', '
        )}).`
      );
    } catch (err) {
      setError(err?.message || 'Failed seeding enterprise revenue portfolio.');
    } finally {
      setSeeding(false);
    }
  };

  const handleInspectAccount = (deal) => {
    setSelectedSlug(deal.slug);
    const match = STAGE_OPTIONS.find((o) => o.value === deal.stage) || STAGE_OPTIONS[2];
    setStageOption(match);
    setActiveView('account360');
  };

  const handleStageUpdate = async () => {
    if (!selectedSlug || !stageOption?.value) return;
    setUpdatingStage(true);
    setBanner('');
    try {
      const res = await invoke('updateDealStage', {
        dealSlug: selectedSlug,
        stage: stageOption.value,
      });
      setRadar(res);
      setBanner(`Updated Teamwork Graph deal stage to "${stageOption.value}".`);
    } catch (err) {
      setError(err?.message || 'Failed updating deal stage.');
    } finally {
      setUpdatingStage(false);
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
      setActiveView('pipeline');
      setBanner('Published atlassian:customer-org and atlassian:deal objects into Teamwork Graph.');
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
          <Text>Loading DealGraph Executive Renewal Pipeline & Teamwork Graph Topology...</Text>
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

  const urgentLaneDeals = deals.filter((d) => d.daysToRenewal <= 15 || d.riskTier === 'CHURN_CRITICAL' && d.daysToRenewal <= 20);
  const reviewLaneDeals = deals.filter(
    (d) => !urgentLaneDeals.includes(d) && (d.daysToRenewal <= 45 || d.riskTier !== 'HEALTHY')
  );
  const healthyLaneDeals = deals.filter(
    (d) => !urgentLaneDeals.includes(d) && !reviewLaneDeals.includes(d)
  );

  const selectedDeal =
    deals.find((d) => d.slug === selectedSlug) || deals[0] || null;

  const donutData = [
    { tier: 'Churn Critical', arr: summary.criticalArrUsd || 0 },
    {
      tier: 'Healthy & Expansion',
      arr: Math.max(0, (summary.totalArrUsd || 0) - (summary.criticalArrUsd || 0)),
    },
  ].filter((d) => d.arr > 0);

  const syncRows = syncLogs.map((log, i) => ({
    key: `${log.dealId}-${i}`,
    cells: [
      { key: 'cust', content: <Strong>{log.customerName}</Strong> },
      { key: 'types', content: <Lozenge appearance="new">{log.objectTypes.join(' + ')}</Lozenge> },
      { key: 'mode', content: <Text>{log.ingestionMode}</Text> },
      { key: 'time', content: <Text>{log.syncedAt.slice(0, 19).replace('T', ' ')}</Text> },
    ],
  }));

  const renderDealCard = (d) => (
    <Box key={d.id} xcss={accountCardStyle}>
      <Stack space="space.150">
        <Inline spread="space-between" alignBlock="center" shouldWrap>
          <Stack space="space.025">
            <Heading size="small">{d.customerName}</Heading>
            <Text>{`${d.dealName} • CSM: ${d.csmOwner}`}</Text>
          </Stack>
          <Lozenge appearance="new" isBold>
            {`${d.arrFormatted} ARR`}
          </Lozenge>
        </Inline>

        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Lozenge appearance={tierLozenge(d.riskTier)} isBold>
            {`Health ${d.healthScore}/100`}
          </Lozenge>
          <Lozenge appearance={d.daysToRenewal <= 15 ? 'removed' : 'moved'}>
            {`Renews in ${d.daysToRenewal}d (${d.renewalDate})`}
          </Lozenge>
          <Tag text={d.slaTier} color="purple" />
        </Inline>

        <ProgressBar
          ariaLabel={`Account renewal health for ${d.customerName}`}
          value={Math.min(1, Math.max(0.05, d.healthScore / 100))}
        />

        {d.openBlockers.length > 0 ? (
          <Stack space="space.075">
            <Text>
              <Strong>{`Exposed ARR: ${d.riskWeightedArrFormatted} — Open Jira Blockers:`}</Strong>
            </Text>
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
          </Stack>
        ) : (
          <Text>Zero open Jira escalations — expansion proposal ready.</Text>
        )}

        <Inline spread="space-between" alignBlock="center">
          <Text>{`Stage: ${d.stage}`}</Text>
          <Button
            appearance="subtle"
            spacing="compact"
            iconAfter="arrow-right"
            onClick={() => handleInspectAccount(d)}
          >
            Customer 360 & Graph
          </Button>
        </Inline>
      </Stack>
    </Box>
  );

  return (
    <Box padding="space.300">
      <Stack space="space.250">
        {/* EXECUTIVE BOARDROOM HEADER */}
        <Inline spread="space-between" alignBlock="center" shouldWrap>
          <Stack space="space.050">
            <Inline space="space.100" alignBlock="center">
              <Lozenge appearance="new" isBold>TEAMWORK GRAPH REVOPS WORKSPACE</Lozenge>
              <Lozenge appearance="default">{radar?.twgContext?.apiSurface || 'graph:connector'}</Lozenge>
            </Inline>
            <Heading size="large">DealGraph — Customer Renewal & Revenue Boardroom</Heading>
            <Text>
              Executive Customer Success, Sales & CFO workspace uniting Teamwork Graph commercial renewals with live Jira SLA execution.
            </Text>
          </Stack>
          <ButtonGroup>
            <Button
              appearance="primary"
              isDisabled={seeding}
              onClick={handleSeed}
            >
              {seeding ? 'Syncing Portfolio...' : 'Sync $1.42M Demo Portfolio'}
            </Button>
            <Button onClick={loadRadar}>Refresh Graph</Button>
          </ButtonGroup>
        </Inline>

        {/* 4-TILE CFO / REVOPS KPI RIBBON */}
        <Inline space="space.200" spread="space-between" shouldWrap>
          <Box xcss={kpiPurpleStyle}>
            <Stack space="space.050">
              <Text><Strong>TOTAL TRACKED ARR</Strong></Text>
              <Heading size="xlarge">{summary.totalArrFormatted}</Heading>
              <Text>{`${summary.dealCount} Enterprise Customer Orgs`}</Text>
            </Stack>
          </Box>

          <Box xcss={kpiRedStyle}>
            <Stack space="space.050">
              <Text><Strong>RISK-WEIGHTED CHURN EXPOSURE</Strong></Text>
              <Heading size="xlarge">{summary.totalRiskWeightedArrFormatted}</Heading>
              <Text>{`${summary.counts.churnCritical} Churn-Critical Accounts`}</Text>
            </Stack>
          </Box>

          <Box xcss={kpiOrangeStyle}>
            <Stack space="space.050">
              <Text><Strong>CRITICAL RENEWAL ARR</Strong></Text>
              <Heading size="xlarge">{summary.criticalArrFormatted}</Heading>
              <Text>Blocked by Open Platinum SLA Issues</Text>
            </Stack>
          </Box>

          <Box xcss={kpiTealStyle}>
            <Stack space="space.050">
              <Text><Strong>TEAMWORK GRAPH ENTITIES</Strong></Text>
              <Heading size="xlarge">{`${summary.dealCount * 2} Nodes`}</Heading>
              <Text>atlassian:customer-org + atlassian:deal</Text>
            </Stack>
          </Box>
        </Inline>

        {error && (
          <SectionMessage title="Workspace Alert" appearance="error">
            <Text>{error}</Text>
          </SectionMessage>
        )}

        {banner && (
          <SectionMessage title="Teamwork Graph Updated" appearance="confirmation">
            <Text>{banner}</Text>
          </SectionMessage>
        )}

        {/* PILL WORKSPACE SWITCHER */}
        <Inline space="space.100" shouldWrap>
          <Button
            appearance={activeView === 'pipeline' ? 'primary' : 'default'}
            iconBefore="board"
            onClick={() => setActiveView('pipeline')}
          >
            Renewal Urgency Pipeline
          </Button>
          <Button
            appearance={activeView === 'account360' ? 'primary' : 'default'}
            iconBefore="office-building"
            onClick={() => setActiveView('account360')}
          >
            Customer 360 & Teamwork Graph Map
          </Button>
          <Button
            appearance={activeView === 'ingest' ? 'primary' : 'default'}
            iconBefore="add"
            onClick={() => setActiveView('ingest')}
          >
            Add Renewal Deal to Graph
          </Button>
          <Button
            appearance={activeView === 'analytics' ? 'primary' : 'default'}
            iconBefore="graph-bar"
            onClick={() => setActiveView('analytics')}
          >
            CFO Forecast & Graph Sync Logs
          </Button>
        </Inline>

        {/* VIEW 1: 3-LANE RENEWAL URGENCY KANBAN PIPELINE */}
        {activeView === 'pipeline' && (
          deals.length === 0 ? (
            <EmptyState
              header="Your Teamwork Graph Renewal Boardroom is Empty"
              description="Click 'Sync $1.42M Demo Portfolio' to populate 4 enterprise customer orgs, renewal deals, and linked Jira SLA tickets."
              primaryAction={
                <Button appearance="primary" isDisabled={seeding} onClick={handleSeed}>
                  Sync $1.42M Demo Portfolio
                </Button>
              }
            />
          ) : (
            <Stack space="space.250">
              <Box xcss={laneRedStyle}>
                <Stack space="space.150">
                  <Inline spread="space-between" alignBlock="center">
                    <Inline space="space.100" alignBlock="center">
                      <Lozenge appearance="removed" isBold>LANE 1 • IMMEDIATE EXECUTIVE SAVE</Lozenge>
                      <Text><Strong>Renewing Under 20 Days with Open SLA Blockers</Strong></Text>
                    </Inline>
                    <Badge appearance="important">{urgentLaneDeals.length}</Badge>
                  </Inline>
                  {urgentLaneDeals.length === 0 ? (
                    <Text>No imminent renewals in executive save state.</Text>
                  ) : (
                    <Stack space="space.150">{urgentLaneDeals.map(renderDealCard)}</Stack>
                  )}
                </Stack>
              </Box>

              <Box xcss={laneYellowStyle}>
                <Stack space="space.150">
                  <Inline spread="space-between" alignBlock="center">
                    <Inline space="space.100" alignBlock="center">
                      <Lozenge appearance="moved" isBold>LANE 2 • ACTIVE 30-TO-45 DAY REVIEW</Lozenge>
                      <Text><Strong>Technical Commitments & Security Reviews in Flight</Strong></Text>
                    </Inline>
                    <Badge>{reviewLaneDeals.length}</Badge>
                  </Inline>
                  {reviewLaneDeals.length === 0 ? (
                    <Text>No accounts currently in 30-to-45 day technical review.</Text>
                  ) : (
                    <Stack space="space.150">{reviewLaneDeals.map(renderDealCard)}</Stack>
                  )}
                </Stack>
              </Box>

              <Box xcss={laneGreenStyle}>
                <Stack space="space.150">
                  <Inline spread="space-between" alignBlock="center">
                    <Inline space="space.100" alignBlock="center">
                      <Lozenge appearance="success" isBold>LANE 3 • HEALTHY & EXPANSION READY</Lozenge>
                      <Text><Strong>Zero Engineering Blockers • Seat Upsell Candidates</Strong></Text>
                    </Inline>
                    <Badge appearance="added">{healthyLaneDeals.length}</Badge>
                  </Inline>
                  {healthyLaneDeals.length === 0 ? (
                    <Text>No accounts in expansion lane yet.</Text>
                  ) : (
                    <Stack space="space.150">{healthyLaneDeals.map(renderDealCard)}</Stack>
                  )}
                </Stack>
              </Box>
            </Stack>
          )
        )}

        {/* VIEW 2: CUSTOMER 360 & TEAMWORK GRAPH RELATIONSHIP INSPECTOR */}
        {activeView === 'account360' && selectedDeal && (
          <Stack space="space.250">
            <Inline space="space.100" shouldWrap>
              {deals.map((d) => (
                <Button
                  key={d.slug}
                  appearance={d.slug === selectedDeal.slug ? 'primary' : 'subtle'}
                  onClick={() => handleInspectAccount(d)}
                >
                  {`${d.customerName} (${d.arrFormatted})`}
                </Button>
              ))}
            </Inline>

            <Box xcss={accountCardStyle}>
              <Stack space="space.200">
                <Inline spread="space-between" alignBlock="center" shouldWrap>
                  <Stack space="space.050">
                    <Heading size="medium">{`${selectedDeal.customerName} — ${selectedDeal.dealName}`}</Heading>
                    <TagGroup>
                      <Tag text={`Segment: ${selectedDeal.segment}`} color="blue" />
                      <Tag text={selectedDeal.slaTier} color="purple" />
                      <Tag text={`CSM: ${selectedDeal.csmOwner}`} color="teal" />
                    </TagGroup>
                  </Stack>
                  <Inline space="space.100">
                    <Lozenge appearance="new" isBold>{`${selectedDeal.arrFormatted} ARR`}</Lozenge>
                    <Lozenge appearance={tierLozenge(selectedDeal.riskTier)} isBold>
                      {`${selectedDeal.riskTier} (${selectedDeal.healthScore}/100)`}
                    </Lozenge>
                  </Inline>
                </Inline>

                <ProgressTracker items={buildProgressStages(selectedDeal.stage)} />

                {/* VISUAL TEAMWORK GRAPH NODE-EDGE CHAIN */}
                <Heading size="small">Live Teamwork Graph Relationship Traversal</Heading>
                <Inline space="space.150" alignBlock="center" shouldWrap>
                  <Box xcss={graphNodePurpleStyle}>
                    <Stack space="space.050">
                      <Lozenge appearance="new">atlassian:customer-org</Lozenge>
                      <Strong>{selectedDeal.customerName}</Strong>
                      <Text>{`ID: customer-org:${selectedDeal.slug}`}</Text>
                    </Stack>
                  </Box>

                  <Heading size="medium">➔</Heading>

                  <Box xcss={graphNodeBlueStyle}>
                    <Stack space="space.050">
                      <Lozenge appearance="inprogress">atlassian:deal</Lozenge>
                      <Strong>{`${selectedDeal.arrFormatted} Renewal`}</Strong>
                      <Text>{`Closes in ${selectedDeal.daysToRenewal}d (${selectedDeal.renewalDate})`}</Text>
                    </Stack>
                  </Box>

                  <Heading size="medium">➔</Heading>

                  <Box xcss={graphNodeRedStyle}>
                    <Stack space="space.075">
                      <Lozenge appearance={selectedDeal.openBlockers.length > 0 ? 'removed' : 'success'}>
                        {`Linked Jira Work (${selectedDeal.openBlockers.length} Open)`}
                      </Lozenge>
                      {selectedDeal.openBlockers.length > 0 ? (
                        <Inline space="space.100" shouldWrap>
                          {selectedDeal.openBlockers.map((b) => (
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
                        <Text>0 Blocking Tickets</Text>
                      )}
                    </Stack>
                  </Box>
                </Inline>

                <SectionMessage
                  title="RevOps & Customer Success Save Playbook"
                  appearance={selectedDeal.riskTier === 'HEALTHY' ? 'confirmation' : 'warning'}
                >
                  <Stack space="space.075">
                    <Text><Strong>Recommended Next Action:</Strong> {selectedDeal.nextBestAction}</Text>
                    {selectedDeal.riskDrivers.map((drv, idx) => (
                      <Text key={`drv-${idx}`}>{`• ${drv}`}</Text>
                    ))}
                  </Stack>
                </SectionMessage>

                <Inline space="space.150" alignBlock="end" shouldWrap>
                  <Box>
                    <Label labelFor="stage-updater">Advance or Update CRM Deal Stage in Teamwork Graph</Label>
                    <Select
                      inputId="stage-updater"
                      options={STAGE_OPTIONS}
                      value={stageOption}
                      onChange={(val) => setStageOption(val)}
                    />
                  </Box>
                  <Button
                    appearance="primary"
                    isDisabled={updatingStage}
                    onClick={handleStageUpdate}
                  >
                    {updatingStage ? 'Updating Graph...' : 'Sync Stage to Teamwork Graph'}
                  </Button>
                </Inline>
              </Stack>
            </Box>
          </Stack>
        )}

        {/* VIEW 3: INGEST NEW DEAL INTO TEAMWORK GRAPH */}
        {activeView === 'ingest' && (
          <Box xcss={accountCardStyle}>
            <Stack space="space.150">
              <Heading size="medium">Publish Customer Renewal Commitment to Atlassian Teamwork Graph</Heading>
              <Text>
                Creates or updates canonical `atlassian:customer-org` and `atlassian:deal` nodes via DealGraph's `graph:connector` and correlates linked Jira SLA tickets.
              </Text>

              <Label labelFor="dg-cust-name">Customer Organization Name</Label>
              <Textfield
                id="dg-cust-name"
                placeholder="e.g. Stripe Enterprise, CloudScale Banking"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
              />

              <Label labelFor="dg-deal-name">Contract Renewal / Expansion Title</Label>
              <Textfield
                id="dg-deal-name"
                value={dealName}
                onChange={(e) => setDealName(e.target.value)}
              />

              <Inline space="space.150" shouldWrap>
                <Box>
                  <Label labelFor="dg-arr">Annual Contract Value (USD ARR)</Label>
                  <Textfield
                    id="dg-arr"
                    value={arrUsd}
                    onChange={(e) => setArrUsd(e.target.value)}
                  />
                </Box>
                <Box>
                  <Label labelFor="dg-renewal">Renewal Close Date (YYYY-MM-DD)</Label>
                  <Textfield
                    id="dg-renewal"
                    value={renewalDate}
                    onChange={(e) => setRenewalDate(e.target.value)}
                  />
                </Box>
                <Box>
                  <Label labelFor="dg-issue">Blocking Jira Escalation Key (optional)</Label>
                  <Textfield
                    id="dg-issue"
                    placeholder="e.g. CLSD-10"
                    value={linkedIssueKey}
                    onChange={(e) => setLinkedIssueKey(e.target.value)}
                  />
                </Box>
              </Inline>

              <HelperMessage>
                Immediately syncs to Teamwork Graph and places the account into the Renewal Urgency Pipeline.
              </HelperMessage>

              <Box>
                <Button
                  appearance="primary"
                  isDisabled={savingDeal}
                  onClick={handleUpsertDeal}
                >
                  {savingDeal ? 'Publishing Nodes...' : 'Publish to Teamwork Graph'}
                </Button>
              </Box>
            </Stack>
          </Box>
        )}

        {/* VIEW 4: CFO FORECAST DONUT & GRAPH SYNC TELEMETRY */}
        {activeView === 'analytics' && (
          <Stack space="space.250">
            {donutData.length > 0 && (
              <DonutChart
                title="CFO Portfolio ARR Breakdown by Renewal Risk ($ USD)"
                subtitle="Compares Critical Churn ARR against Healthy & Expansion-Ready ARR"
                height={280}
                data={donutData}
                colorAccessor="tier"
                valueAccessor="arr"
              />
            )}

            <CodeBlock
              language="yaml"
              text={`Teamwork Graph Connector : graph:connector (key: dealgraph-connector)
Canonical Object Types   : atlassian:customer-org, atlassian:deal
Graph Traversal APIs     : api.asUser().requestTeamworkGraph(...) + api.asApp().requestConnectedData(...)
Bundled Rovo Skill       : rovo:skill (dealgraph-revops-radar) -> query-arr-at-risk, sync-deal-to-graph, get-issue-revenue-impact`}
            />

            {syncRows.length > 0 && (
              <DynamicTable
                head={{
                  cells: [
                    { key: 'cust', content: 'Customer Account' },
                    { key: 'types', content: 'Ingested Graph Objects' },
                    { key: 'mode', content: 'Connector Sync Status' },
                    { key: 'time', content: 'Timestamp (UTC)' },
                  ],
                }}
                rows={syncRows}
              />
            )}
          </Stack>
        )}
      </Stack>
    </Box>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <DealGraphGlobalPage />
  </React.StrictMode>
);
