import { Alert, Box, Button, LinearProgress, Stack, TextField, Typography } from '@mui/material';
import {
  IconBriefcase,
  IconListCheck,
  IconSearch,
  IconUsers,
  IconFolders,
} from '@tabler/icons-react';
import Link from 'next/link';
import { useState } from 'react';

import { route as opportunityUrl } from '../opportunities/model';
import { useNotes } from '../opportunities/notes';
import { ReviewPage, Next, Split, Focus, Row } from '../technical/ReviewLayout';
import { filterFor, reviewsFor } from '../technical/reviews';
import type { ServiceModule } from '../types';

import { outcome, serviceUrl } from './model';
import { DraftWarning, Estimate, CatalogError } from './ServiceList';
import type { Flow } from './useServices';

export function parentOf(f: Flow) {
  if (f.source === 'finding' && f.get('risk')) {
    const href = reviewsFor(f.id).finding(
      f.get('risk'),
      filterFor(f.get('show')),
      Number(f.get('riskPage')) || 1
    );
    return {
      parent:
        href +
        (f.get('returnTo') === 'product'
          ? '&origin=product'
          : f.get('returnTo') === 'home'
            ? '&origin=home'
            : '') +
        '&task=service&serviceId=' +
        encodeURIComponent(f.get('serviceId')),
      back: 'Finding and service',
    };
  }
  if (f.source === 'analysis' && f.get('opportunity'))
    return {
      parent: opportunityUrl(f.id, 'opportunity', f.get('opportunity')),
      back: 'AI opportunity',
    };
  if (f.source === 'browse' || f.source === 'suggested')
    return {
      parent: f.url(f.source, f.compact),
      back: f.source === 'browse' ? 'Browse services' : 'Recommended services',
    };
  if (f.source === 'actions')
    return { parent: '/products/' + f.id + '?tab=actions&view=plan', back: 'Action Plan' };
  if (f.source === 'analysis')
    return { parent: '/products/' + f.id + '?tab=ai&view=details', back: 'Analysis & LoomAI fit' };
  if (f.source === 'draft') return { parent: f.url('draft'), back: 'Draft work' };
  if (f.source === 'plan') return { parent: f.url('plan'), back: 'Service plans' };
  return { parent: f.url(), back: 'Services' };
}
export function fromDetail(f: Flow) {
  return f.item ? { parent: f.url('detail', f.origin), back: f.item.name } : parentOf(f);
}
export function ServiceSteps({ productId }: { productId: string }) {
  const { steps } = useNotes(productId, 'services');
  if (!steps.length) return null;
  return (
    <Stack spacing={1}>
      <Typography variant="h4">My own steps</Typography>
      {steps.map(s => (
        <Row
          key={s.key}
          icon={<IconListCheck size={18} />}
          title={s.task}
          hint={s.name + ' · In this tab'}
          href={serviceUrl(productId, 'solo', { serviceId: s.key, source: 'actions' })}
        />
      ))}
    </Stack>
  );
}
function Solo({ f, m }: { f: Flow; m: ServiceModule }) {
  const notes = useNotes(f.id, 'services');
  const saved = notes.steps.find(n => n.key === m.id);
  const [draft, edit] = useState<string>();
  const [notice, say] = useState('');
  const task = draft ?? saved?.task ?? m.workflowSteps ?? m.ownerOutcome ?? m.name;
  const save = (remove = false) => {
    const rest = notes.steps.filter(s => s.key !== m.id);
    if (
      notes.save({
        steps: remove ? rest : [{ key: m.id, name: m.name, task: task.trim() }, ...rest],
      })
    ) {
      say(remove ? 'Removed from your action plan.' : 'Saved in this tab. No service was added.');
      if (remove) edit('');
    }
  };
  return (
    <ReviewPage
      {...(f.source === 'actions' ? parentOf(f) : fromDetail(f))}
      title="Do it myself"
      sub={m.name}
    >
      <Split
        aside={
          <>
            <Typography variant="h4">What to check</Typography>
            <Typography>{m.acceptanceCriteria || m.expectedDeliverables || outcome(m)}</Typography>
            <Button component={Link} href={f.url('team', f.origin)}>
              Find people
            </Button>
          </>
        }
      >
        <TextField
          label="My next step"
          value={task}
          onChange={e => {
            edit(e.target.value);
            say('');
          }}
          multiline
          minRows={3}
        />
        <Typography color="text.secondary">
          Your step stays in this browser tab until you close it.
        </Typography>
        {notes.error && <Alert severity="error">Unable to save in this browser.</Alert>}
        {notice && <Alert severity="success">{notice}</Alert>}
        <Stack direction="row" flexWrap="wrap" gap={1}>
          {saved && task.trim() === saved.task ? (
            <Next href={'/products/' + f.id + '?tab=actions&view=plan'}>Open Action Plan</Next>
          ) : (
            <Button
              variant="contained"
              disabled={!notes.ready || !task.trim()}
              onClick={() => save()}
            >
              Save to action plan
            </Button>
          )}
          {saved && <Button onClick={() => save(true)}>Remove step</Button>}
        </Stack>
      </Split>
    </ReviewPage>
  );
}
export default function Detail({ f }: { f: Flow }) {
  const m = f.item;
  if (!m)
    return (
      <ReviewPage
        {...parentOf(f)}
        title={f.context.catalogLoading ? 'Loading service' : 'Service unavailable'}
      >
        <CatalogError f={f} />
        {f.context.catalogLoading ? (
          <LinearProgress />
        ) : (
          <Next href={f.url('browse')}>Browse services</Next>
        )}
      </ReviewPage>
    );
  if (f.view === 'solo') return <Solo key={m.id} f={f} m={m} />;
  const reasons = f.matches.find(s => s.service.id === m.id)?.reasons || [];
  const line = f.saved.find(s => s.serviceModule.id === m.id);
  const { recommend: r, url, origin } = f;
  return (
    <ReviewPage {...parentOf(f)} title={m.name} sub={f.product.name}>
      <Split
        aside={
          <>
            <Typography variant="h4">Who can help?</Typography>
            <Typography>
              {m.suggestedTeamRoles || 'Compare available specialists and teams.'}
            </Typography>
            <Box sx={{ display: { xs: 'none', md: 'block' } }}>
              <Next href={url('team', origin)}>Find people</Next>
            </Box>
            <Row
              icon={<IconListCheck size={19} />}
              href={url('solo', origin)}
              title="Do it myself"
              hint="Plan your next step"
            />
            <Row
              icon={<IconUsers size={19} />}
              href={url('request', origin)}
              title="Customize the request"
            />
            <Row
              icon={<IconSearch size={19} />}
              href={url('advice', origin)}
              title="Ask LoomAI about fit"
            />
          </>
        }
      >
        <Focus
          title="What you’ll get"
          kicker={
            <>
              <IconBriefcase size={18} />
              {m.category?.name || 'Service'}
            </>
          }
        >
          <Typography>{outcome(m) || 'Confirm the deliverables with a specialist.'}</Typography>
          {m.expectedDeliverables && outcome(m) !== m.expectedDeliverables && (
            <Typography>{m.expectedDeliverables}</Typography>
          )}
          <Stack spacing={0.75}>
            <Typography variant="body2" color="text.secondary">
              Full service estimate
            </Typography>
            <Estimate item={m} />
          </Stack>
          <Box sx={{ display: { md: 'none' } }}>
            <Next href={url('team', origin)}>Find people</Next>
          </Box>
          <DraftWarning f={f} />
          <Stack gap={1} direction="row" flexWrap="wrap">
            {line ? (
              <Next href={url('draft')}>Review draft work</Next>
            ) : (
              <Button
                variant="outlined"
                disabled={!f.cart || r.isAddingService}
                onClick={() => r.onAddService(m, m.category?.name)}
              >
                {r.isAddingService ? 'Saving…' : 'Save to draft'}
              </Button>
            )}
            {line && (
              <Button
                color="inherit"
                disabled={r.isRemovingService}
                onClick={() => r.onRemoveService(line.id)}
              >
                Remove from draft
              </Button>
            )}
            {f.context.spaces.length > 0 && (
              <Button
                variant="outlined"
                component={Link}
                href={url('scope', origin)}
                startIcon={<IconFolders size={18} />}
              >
                Add to workspace
              </Button>
            )}
          </Stack>
          <Typography variant="body2">
            Saving to a draft doesn’t hire anyone or change a workspace.
          </Typography>
        </Focus>
        {!!reasons.length && (
          <Box>
            <Typography variant="h4">Why this service?</Typography>
            {reasons.map((reason, i) => (
              <Row
                key={i}
                href={reason.href}
                icon={<IconSearch size={18} />}
                title={reason.why}
                hint={reason.source}
              />
            ))}
          </Box>
        )}
        {m.requiredInputs && (
          <Box>
            <Typography variant="h4">What you’ll need</Typography>
            <Typography mt={1}>{m.requiredInputs}</Typography>
          </Box>
        )}
        <Box component="details">
          <summary>Scope and completion criteria</summary>
          {Object.entries({
            Description: m.description,
            Steps: m.workflowSteps,
            'Acceptance criteria': m.acceptanceCriteria,
            Evidence: m.requiredEvidenceTypes,
            'AI assistance': m.aiAssistanceTags,
            'Service code': m.stableCode,
          }).map(
            ([label, v]) =>
              v && (
                <Typography key={label} mb={1}>
                  <strong>{label}: </strong>
                  {v}
                </Typography>
              )
          )}
          <Typography>
            {m.humanReviewRequired ? 'Human review required.' : 'No mandatory human review.'}
          </Typography>
        </Box>
      </Split>
    </ReviewPage>
  );
}
