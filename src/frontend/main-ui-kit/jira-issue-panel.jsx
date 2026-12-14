import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  ButtonGroup,
  Heading,
  HelperMessage,
  Inline,
  Label,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Strong,
  Tag,
  TagGroup,
  Text,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const revenueBannerStyle = xcss({
  backgroundColor: 'color.background.accent.purple.subtlest',
  padding: 'space.200',
  borderRadius: '8px',
});

const dealCardStyle = xcss({
  backgroundColor: 'color.background.accent.red.subtlest',
  padding: 'space.150',
  borderRadius: '8px',
});

function formatMoney(n = 0) {
  const rounded = Math.round(Number(n) || 0);
  return `$${rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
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
          label: `${res.availableDeals[0].customerName} (${res.availableDeals[0].arrFormatted} • Renews ${res.availableDeals[0].renewalDate})`,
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
      setBanner(`Associated Teamwork Graph deal with ${res.issueKey}.`);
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
        <Text>Traversing Teamwork Graph commercial ARR exposure...</Text>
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
    label: `${d.customerName} (${d.arrFormatted} • Renews ${d.renewalDate})`,
    value: d.slug,
  }));

  return (
    <Stack space="space.200">
      <Box xcss={revenueBannerStyle}>
        <Stack space="space.100">
          <Inline spread="space-between" alignBlock="center" shouldWrap>
            <Lozenge appearance="new" isBold>TEAMWORK GRAPH COMMERCIAL CONTEXT</Lozenge>
            <Lozenge appearance={impact.impactedDealCount > 0 ? 'removed' : 'success'} isBold>
              {impact.impactedDealCount > 0
                ? `${impact.impactedDealCount} RENEWAL(S) BLOCKED`
                : '0 RENEWALS BLOCKED'}
            </Lozenge>
          </Inline>
          <Heading size="large">
            {`${formatMoney(impact.exposedArrUsd)} Contract ARR Exposed`}
          </Heading>
          <Text>
            {`Risk-Weighted Churn Exposure: ${formatMoney(impact.riskWeightedUsd)} • Graph Surface: ${
              impact.twgContext?.apiSurface || 'Teamwork Graph'
            }`}
          </Text>
        </Stack>
      </Box>

      {banner && (
        <SectionMessage title="Graph Association Synced" appearance="confirmation">
          <Text>{banner}</Text>
        </SectionMessage>
      )}

      {(impact.impactedDeals || []).map((d) => (
        <Box key={d.id} xcss={dealCardStyle}>
          <Stack space="space.100">
            <Inline spread="space-between" alignBlock="center" shouldWrap>
              <Heading size="small">{`${d.customerName} — ${d.dealName}`}</Heading>
              <Lozenge appearance="removed" isBold>
                {`Renews in ${d.daysToRenewal}d (${d.renewalDate})`}
              </Lozenge>
            </Inline>
            <TagGroup>
              <Tag text={`Contract: ${d.arrFormatted}`} color="purple" />
              <Tag text={d.slaTier} color="red" />
              <Tag text={`CSM: ${d.csmOwner}`} color="teal" />
            </TagGroup>
            <ProgressBar
              ariaLabel="Account renewal health"
              value={Math.min(1, Math.max(0.05, d.healthScore / 100))}
            />
            <Text><Strong>Executive Save Action:</Strong> {d.nextBestAction}</Text>
          </Stack>
        </Box>
      ))}

      {dealOptions.length > 0 && (
        <Stack space="space.100">
          <Label labelFor="dealgraph-select">Link Another Teamwork Graph Renewal to This Ticket</Label>
          <Select
            inputId="dealgraph-select"
            options={dealOptions}
            value={selectedDeal}
            onChange={(val) => setSelectedDeal(val)}
          />
          <HelperMessage>
            Updates the `atlassian:deal` association in Teamwork Graph so RevOps and CFO forecasts reflect this ticket immediately.
          </HelperMessage>
          <ButtonGroup>
            <Button appearance="primary" isDisabled={linking} onClick={handleLinkDeal}>
              {linking ? 'Syncing Graph...' : 'Associate Deal in Teamwork Graph'}
            </Button>
            <Button onClick={loadImpact}>Refresh</Button>
          </ButtonGroup>
        </Stack>
      )}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <DealGraphIssuePanel />
  </React.StrictMode>
);
