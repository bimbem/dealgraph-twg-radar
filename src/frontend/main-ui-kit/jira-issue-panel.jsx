import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  ButtonGroup,
  DynamicTable,
  Heading,
  HelperMessage,
  Inline,
  Label,
  Lozenge,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Strong,
  Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';

function formatMoney(n = 0) {
  const rounded = Math.round(Number(n) || 0);
  return `$${rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
}

function tierAppearance(tier) {
  if (tier === 'CHURN_CRITICAL') return 'removed';
  if (tier === 'AT_RISK') return 'moved';
  return 'success';
}

const DealGraphIssuePanel = () => {
  const [impact, setImpact] = useState(null);
  const [selectedDeal, setSelectedDeal] = useState(null);
  const [loading, setLoading] = useState(true);
  const [linking, setLinking] = useState(false);
  const [banner, setBanner] = useState('');
  const [error, setError] = useState(null);

  const loadImpact = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await invoke('getIssueRevenueImpact');
      setImpact(res);
      if (res.availableDeals?.length > 0 && !selectedDeal) {
        setSelectedDeal({
          label: `${res.availableDeals[0].customerName} (${res.availableDeals[0].arrFormatted} | Renewal ${res.availableDeals[0].renewalDate})`,
          value: res.availableDeals[0].slug,
        });
      }
    } catch (err) {
      setError(err?.message || 'Unable to fetch Teamwork Graph revenue impact.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadImpact();
  }, []);

  const handleLinkDeal = async () => {
    if (!selectedDeal?.value) return;
    setLinking(true);
    setBanner('');
    try {
      const res = await invoke('linkDealToCurrentIssue', {
        dealSlug: selectedDeal.value,
      });
      setImpact(res);
      setBanner(
        `Linked customer deal to ${res.issueKey} and synced updated association to Teamwork Graph.`
      );
    } catch (err) {
      setError(err?.message || 'Failed linking deal to Jira ticket.');
    } finally {
      setLinking(false);
    }
  };

  if (loading) {
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="medium" />
        <Text>Querying Teamwork Graph customer orgs & deal ARR impact...</Text>
      </Inline>
    );
  }

  if (error) {
    return (
      <Stack space="space.150">
        <SectionMessage title="DealGraph Error" appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
        <Button onClick={loadImpact}>Retry</Button>
      </Stack>
    );
  }

  if (!impact) return null;

  const dealOptions = (impact.availableDeals || []).map((d) => ({
    label: `${d.customerName} (${d.arrFormatted} | Renewal ${d.renewalDate})`,
    value: d.slug,
  }));

  const dealRows = (impact.impactedDeals || []).map((d) => ({
    key: d.id,
    cells: [
      { key: 'cust', content: <Strong>{d.customerName}</Strong> },
      { key: 'arr', content: <Lozenge appearance="new" isBold>{d.arrFormatted}</Lozenge> },
      {
        key: 'tier',
        content: (
          <Lozenge appearance={tierAppearance(d.riskTier)} isBold>
            {`${d.riskTier} (${d.healthScore}/100)`}
          </Lozenge>
        ),
      },
      { key: 'days', content: <Text>{`${d.daysToRenewal}d (${d.renewalDate})`}</Text> },
      { key: 'action', content: <Text>{d.nextBestAction}</Text> },
    ],
  }));

  return (
    <Stack space="space.200">
      <SectionMessage
        title={
          impact.impactedDealCount > 0
            ? `Commercial ARR Exposed: ${formatMoney(impact.exposedArrUsd)} across ${
                impact.impactedDealCount
              } Enterprise Renewal(s)`
            : 'Zero Customer Renewals Currently Blocked by This Issue'
        }
        appearance={impact.impactedDealCount > 0 ? 'warning' : 'confirmation'}
      >
        <Stack space="space.075">
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Lozenge
              appearance={impact.impactedDealCount > 0 ? 'removed' : 'success'}
              isBold
            >
              {`Risk-Weighted Exposure: ${formatMoney(impact.riskWeightedUsd)}`}
            </Lozenge>
            <Lozenge appearance="new">
              {`Graph Surface: ${impact.twgContext?.apiSurface || 'Teamwork Graph'}`}
            </Lozenge>
          </Inline>
          <Text>
            Bridges RevOps & Customer Success deal renewals (`atlassian:deal` & `atlassian:customer-org`) directly onto engineering Jira issues.
          </Text>
        </Stack>
      </SectionMessage>

      {banner && (
        <SectionMessage title="Teamwork Graph Association Updated" appearance="confirmation">
          <Text>{banner}</Text>
        </SectionMessage>
      )}

      {dealRows.length > 0 && (
        <DynamicTable
          head={{
            cells: [
              { key: 'cust', content: 'Customer Org' },
              { key: 'arr', content: 'Contract ARR' },
              { key: 'tier', content: 'Renewal Health' },
              { key: 'days', content: 'Renewal Countdown' },
              { key: 'action', content: 'RevOps Recommended Action' },
            ],
          }}
          rows={dealRows}
        />
      )}

      {dealOptions.length > 0 ? (
        <Box>
          <Stack space="space.100">
            <Heading size="small">Associate Teamwork Graph Customer Deal with This Issue</Heading>
            <Label labelFor="dealgraph-select">Select Enterprise Account Renewal</Label>
            <Select
              inputId="dealgraph-select"
              options={dealOptions}
              value={selectedDeal}
              onChange={(val) => setSelectedDeal(val)}
            />
            <HelperMessage>
              Updates the `atlassian:deal` association in Teamwork Graph so RevOps, CS, and CFO dashboards reflect this engineering blocker immediately.
            </HelperMessage>
            <ButtonGroup>
              <Button
                appearance="primary"
                isDisabled={linking}
                onClick={handleLinkDeal}
              >
                {linking ? 'Syncing Graph...' : 'Link Customer Deal to Issue'}
              </Button>
              <Button onClick={loadImpact}>Refresh</Button>
            </ButtonGroup>
          </Stack>
        </Box>
      ) : (
        <SectionMessage title="No Customer Deals Seeded Yet" appearance="information">
          <Text>
            Open Jira Apps (DealGraph Revenue Radar) and click Seed Enterprise Portfolio to ingest 4 enterprise customer deals ($1.42M ARR) into Teamwork Graph.
          </Text>
        </SectionMessage>
      )}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <DealGraphIssuePanel />
  </React.StrictMode>
);
