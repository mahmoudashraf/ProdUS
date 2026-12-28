'use client';

import {
  Alert,
  Button,
  Checkbox,
  Container,
  Divider,
  FormControlLabel,
  Stack,
  Typography,
} from '@mui/material';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import { engage, watchPrivateAdapter } from '@/features/platform/engage/privateAdapter';
import ReviewAreas from '@/features/platform/review/ReviewAreas';
import { reservedFollowUps, reviewDuration, type ReviewAllowance, type ReviewArea, type SkillCard } from '@/features/platform/review/reviewModel';

type Preview = {
  query: string;
  repository: string;
  privateRepository?: boolean;
  revision: string;
  decisionId: string;
  specialist: string;
  skills: SkillCard[];
  maxAreas: number;
  perTurn: number;
  trackingConsent?: string;
  decisionProfile?: ReviewAllowance['decisionProfile'];
  expiresAt: number;
};

export default function ReviewApproval() {
  const conversationId = useParams<{ conversationId: string }>()?.conversationId ?? '';
  const path = '/conversations/' + encodeURIComponent(conversationId) + '/specialist-approvals';
  const [intent, setIntent] = useState<{ preview: Preview; headers: Record<string, string> }>();
  const [areas, setAreas] = useState<ReviewArea[]>([]);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<'APPROVED' | 'DECLINED' | 'ERROR'>();

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setIntent(undefined);
    setAreas([]);
    setChecked(false);
    setResult(undefined);
    const close = () => {
      active = false;
      clearTimeout(timer);
      setIntent(undefined);
      setResult('ERROR');
    };
    const unsubscribe = watchPrivateAdapter(headers => {
      void engage<Preview>(path + '/review', headers)
        .then(preview => {
          if (!active) return;
          if (preview.trackingConsent !== undefined
            ? !preview.privateRepository || preview.decisionProfile?.profile.id !== 'adaptive.v2'
              || preview.perTurn !== 0 || !/^[0-9a-f]{64}$/.test(preview.trackingConsent)
            : !Number.isSafeInteger(preview.perTurn) || preview.perTurn <= 0) {
            close();
            return;
          }
          setIntent({ preview, headers });
          timer = setTimeout(
            () => setResult(previous => previous ?? 'ERROR'),
            Math.max(0, preview.expiresAt - Date.now())
          );
        })
        .catch(() => {
          if (active) close();
        });
    }, close);
    return () => {
      active = false;
      unsubscribe();
      clearTimeout(timer);
    };
  }, [path]);

  const preview = intent?.preview;
  const optional = reservedFollowUps(preview?.decisionProfile, areas.length);
  const reservationMicros = (areas.length + 1 + optional) * (preview?.perTurn ?? 0);
  const decide = async (approve: boolean) => {
    if (!intent || !preview || busy || (approve && (!checked || !areas.length))) return;
    setBusy(true);
    const { decisionId, repository, revision, specialist, skills } = preview;
    try {
      const response = await engage<{ state: 'APPROVED' | 'DECLINED' }>(
        path + '/decision',
        intent.headers,
        approve
          ? {
              approve,
              retainFindings: true,
              ...(preview.privateRepository ? { approvePrivateRepository: true } : {}),
              ...(preview.decisionProfile ? { approvedDecisionProfile: preview.decisionProfile.pin } : {}),
              ...(preview.trackingConsent ? { trackingConsent: preview.trackingConsent } : {}),
              decisionId,
              repository,
              revision,
              specialist,
              areas,
              reservationMicros,
              digests: Object.fromEntries(
                areas.map(area => [area, skills.find(s => s.area === area)?.digest])
              ),
            }
          : { approve, decisionId }
      );
      setResult(response.state);
    } catch {
      setResult('ERROR');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Container
      component="main"
      maxWidth="md"
      sx={{ py: { xs: 3, md: 5 }, overflowWrap: 'anywhere' }}
    >
      <Stack spacing={2}>
        <Typography color="text.secondary" variant="subtitle1">
          Product conversation
        </Typography>
        <Typography variant="h2" component="h1">
          Approve a repository review
        </Typography>
        {result === 'APPROVED' ? (
          <Alert severity="success">
            Approved. Return to your conversation and send the original message to start.
          </Alert>
        ) : result === 'DECLINED' ? (
          <Alert severity="info">Declined. No review started.</Alert>
        ) : result === 'ERROR' ? (
          <Alert severity="warning">
            This request is no longer available. Check its status in your conversation.
          </Alert>
        ) : !preview ? (
          <Typography role="status">Loading request...</Typography>
        ) : (
          <>
            <Typography sx={{ whiteSpace: 'pre-wrap' }} dir="auto">
              {preview.query}
            </Typography>
            <Stack spacing={0.5} sx={{ borderLeft: 3, borderColor: 'primary.main', pl: 2 }}>
              {preview.privateRepository && (
                <Typography variant="subtitle2">Private GitHub repository</Typography>
              )}
              <Typography variant="h4" component="h2">
                {preview.repository}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Commit {preview.revision}
              </Typography>
              <Typography variant="body2">Specialist: {preview.specialist}</Typography>
            </Stack>
            <Divider />
            <ReviewAreas
              areas={areas}
              availableAreas={preview.skills.map(s => s.area)}
              skills={preview.skills}
              max={preview.maxAreas}
              disabled={busy}
              onPreview={() => setChecked(false)}
              onChange={next => {
                setAreas(next);
                setChecked(false);
              }}
            />
            <Divider />
            <Typography fontWeight={600} aria-live="polite">
              {areas.length
                ? 'Overview + ' +
                  areas.length +
                  (areas.length === 1 ? ' review' : ' reviews') +
                  (optional ? preview.decisionProfile?.profile?.id === 'adaptive.v2'
                    ? ' + 1 optional follow-up to recheck or discover findings in the same topic and session'
                    : ' + 1 optional follow-up on those findings in the same session' : '') +
                  (preview.trackingConsent ? '' : ' · Worker reservation: $' + (reservationMicros / 1000000).toFixed(2))
                : 'No reviews selected'}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {preview.privateRepository && 'When you send, ProdUS will recheck read-only access through your GitHub connection. '}
              Codex may send file paths and code to OpenAI. LoomAI receives findings and references.
              {' '}{preview.trackingConsent
                ? 'This review records usage without a token or spending cap. Provider charges still apply.'
                : 'The reservation excludes manager usage.'} Approval expires at{' '}
              {new Date(preview.expiresAt).toLocaleTimeString()}.
            </Typography>
            {preview.decisionProfile && (
              <Typography variant="body2">{reviewDuration(preview.decisionProfile)}</Typography>
            )}
            <FormControlLabel
              control={
                <Checkbox
                  checked={checked}
                  disabled={busy || !areas.length}
                  onChange={event => setChecked(event.target.checked)}
                />
              }
              label={`I approve one read-only review of this entire ${preview.privateRepository ? 'private ' : ''}repository at this commit, limited to the overview and selected skills in order. Save suggestions and citations in product findings after the review. No work will be assigned.`}
            />
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
              <Button
                variant="contained"
                disabled={!checked || !areas.length || busy}
                onClick={() => decide(true)}
              >
                Approve for this message
              </Button>
              <Button disabled={busy} onClick={() => decide(false)}>
                Decline
              </Button>
            </Stack>
          </>
        )}
      </Stack>
    </Container>
  );
}
