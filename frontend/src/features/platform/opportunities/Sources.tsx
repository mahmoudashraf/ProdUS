import { Box, Stack, Typography } from '@mui/material';
import { confidence, lines, type Analysis } from './model';
import { List } from './Details';
export function Sources({ result }: { result: Analysis }) {
  const report = result.aiOpportunityReport?.live ? result.aiOpportunityReport : undefined;
  const fit = result.loomaiIntegrationOverview?.live ? result.loomaiIntegrationOverview : undefined;
  return (
    <Box component="details">
      <summary>Analysis, LoomAI fit & sources</summary>
      <Stack spacing={1.5}>
        <Typography variant="body2">
          {result.aiSharedDocuments.length} shared files · {result.attachments.length} attached
        </Typography>
        <Typography>
          {[
            report?.opportunityScore != null
              ? 'Opportunity score: ' + report.opportunityScore
              : null,
            confidence(report?.confidence),
          ]
            .filter(Boolean)
            .join(' · ')}
        </Typography>
        <List
          label="Opportunity summary"
          items={lines([report?.summary || '', report?.strategicRationale || ''])}
        />
        <List
          label="LoomAI fit"
          items={lines(
            [fit?.summary || '', fit?.recommendedStartingPoint || ''],
            fit?.capabilities
          )}
        />
        <List label="Decisions" items={lines(fit?.ownerDecisions)} />
        <List label="Risks" items={lines(fit?.risks)} />
        <List label="Assumptions" items={lines(report?.assumptions, result.analysis.assumptions)} />
        <List
          label="Missing evidence"
          items={lines(report?.missingEvidence, result.analysis.missingEvidence)}
        />
        <List
          label="Sources"
          items={lines(report?.sourceInsights, fit?.sourceInsights, result.analysis.sourceInsights)}
        />
        {result.analysis.documentUsage?.map((doc, i) => (
          <Box key={i}>
            <Typography>
              {doc.fileName} · {doc.status === 'USED' ? 'Used' : 'Not used'}
            </Typography>
            <List label="File evidence" items={lines(doc.evidence, [doc.reason || ''])} />
          </Box>
        ))}
      </Stack>
    </Box>
  );
}
