'use client';

import { Alert, Button } from '@mui/material';
import {
  IconActivity,
  IconChecklist,
  IconSparkles,
  IconHistory,
  IconRobot,
} from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { useRecords } from './admin/data';
import { Records, useAdminPath } from './admin/Records';
import {
  Confirm,
  Heading,
  Load,
  Note,
  Row,
  Next,
  Missing,
  Facts,
  More,
  date,
  human,
  toneFor,
} from './admin/UI';
import { AdminAiOperationsBriefPanel } from './AdminRecommendationAuditPanels';
import { postJson } from './api';
import type { AdminReadiness, AIRecommendation, LoomAIKnowledgeSync, LoomAIStatus } from './types';

const sections: Record<string, string> = {
  readiness: 'LoomAI readiness',
  brief: 'Operations brief',
  gates: 'Production checks',
  events: 'Recommendation history',
};
const provider = (e: AIRecommendation) =>
  e.fallback ? 'Fallback' : e.providerName || 'Source not recorded';
export default function AdminRecommendationsPage() {
  const { href, get, view, id, detail, list, overview, overviewLabel, fromOverview } =
    useAdminPath();
  const events = useRecords<AIRecommendation[]>('ai-recommendations', '/ai/recommendations');
  const runtime = useRecords<LoomAIStatus>('loomai-status', '/ai/loomai/status');
  const checks = useRecords<AdminReadiness>('production-readiness', '/admin/production-readiness');
  const event = events.data?.find(e => e.id === id),
    gate = checks.data?.gates.find(g => g.key === id);
  const sub = Object.hasOwn(sections, view) ? sections[view] : undefined;
  const returnEvent = view === 'readiness' ? get('event') : '';
  const title = !sub
    ? 'AI suggestions'
    : !id
      ? sub
      : view === 'events'
        ? 'Recommendation'
        : 'Production check';
  const fallback = events.data?.filter(e => e.fallback).length;
  return (
    <Load sources={{ suggestions: events, LoomAI: runtime, checks }}>
      <Heading
        title={title}
        back={
          returnEvent
            ? href({ view: 'events', record: returnEvent, event: '' })
            : fromOverview || !sub
              ? overview
              : id
                ? list
                : '/admin/recommendations'
        }
        label={
          returnEvent
            ? 'recommendation'
            : fromOverview || !sub
              ? overviewLabel
              : id
                ? sub
                : 'AI suggestions'
        }
      />
      {!sub && (
        <>
          <Row
            href="?view=events"
            title="Recommendation history"
            sub="What founders received and why"
            status={
              fallback
                ? fallback + (fallback === 1 ? ' fallback event' : ' fallback events')
                : undefined
            }
            tone={fallback ? 'warning' : 'neutral'}
            icon={<IconHistory />}
          />
          <Row
            href="?view=readiness"
            title="LoomAI readiness"
            sub="Provider setup and knowledge sync"
            status={
              runtime.data ? (runtime.data.configured ? 'Configured' : 'Not configured') : undefined
            }
            icon={<IconActivity />}
          />
          <Row
            href="?view=gates"
            title="Production checks"
            status={checks.data?.overallStatus}
            sub={date(checks.data?.generatedAt)}
            icon={<IconChecklist />}
          />
          <Row
            href="?view=brief"
            title="Operations brief"
            sub="Ask LoomAI to summarize current risks"
            icon={<IconSparkles />}
          />
        </>
      )}
      {view === 'events' &&
        (id ? (
          event ? (
            <>
              <Note
                title={human(event.recommendationType)}
                status={provider(event)}
                tone={event.fallback ? 'warning' : 'neutral'}
                action={
                  event.fallback ? (
                    <Next href={href({ view: 'readiness', event: id, record: '' })}>
                      Check LoomAI
                    </Next>
                  ) : null
                }
              >
                {event.fallback
                  ? 'A fallback was recorded instead of an AI answer. ' +
                    (event.fallbackReason || 'No reason supplied.')
                  : event.rationale || 'No rationale supplied.'}
              </Note>
              <Facts
                items={{
                  'Event type': event.recommendationType,
                  Provider: event.providerName,
                  Source: event.sourceEntityType,
                  'Source ID': event.sourceEntityId,
                  Confidence:
                    typeof event.confidence === 'number'
                      ? Math.round(event.confidence * 100) + '%'
                      : 'Not recorded',
                  Rationale: event.fallback ? event.rationale : null,
                  Feedback: event.humanFeedback,
                  Date: date(event.createdAt),
                }}
              />
              <More title="Provider trace">
                <Facts
                  items={{
                    'Event ID': event.id,
                    'Prompt version': event.promptVersion,
                    'Provider request': event.providerRequestId,
                    'Fallback reason': event.fallbackReason,
                  }}
                />
              </More>
            </>
          ) : (
            !events.isLoading && <Missing />
          )
        ) : (
          <Records
            title="Events"
            filterLabel="Source"
            searchable
            rows={(events.data || []).map(e => ({
              id: e.id,
              title: human(e.recommendationType),
              sub: [e.sourceEntityType, e.sourceEntityId].filter(Boolean).join(' · '),
              icon: <IconRobot />,
              status: provider(e),
              meta: date(e.createdAt),
              href: detail(e.id),
            }))}
          />
        ))}
      {view === 'readiness' && runtime.data && <Readiness runtime={runtime.data} />}
      {view === 'brief' && (
        <AdminAiOperationsBriefPanel
          readiness={checks.data}
          recommendations={events.data || []}
          loomAIStatus={runtime.data}
        />
      )}
      {view === 'gates' &&
        (id ? (
          gate ? (
            <>
              <Note title={gate.title} status={gate.status} tone={toneFor(gate.status)}>
                {gate.detail}
              </Note>
              <Facts
                items={{
                  Area: gate.area,
                  'Next step': gate.remediation,
                  Checked: date(checks.data?.generatedAt),
                }}
              />
            </>
          ) : (
            !checks.isLoading && <Missing />
          )
        ) : (
          <Records
            title={'Overall: ' + (checks.data?.overallStatus || 'Not available')}
            rows={(checks.data?.gates || []).map(g => ({
              id: g.key,
              title: g.title,
              status: g.status,
              sub: g.area,
              icon: <IconChecklist />,
              href: detail(g.key),
            }))}
          />
        ))}
    </Load>
  );
}
function Readiness({ runtime: r }: { runtime: LoomAIStatus }) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const sync = useMutation({
    mutationFn: () => postJson<LoomAIKnowledgeSync, object>('/ai/loomai/knowledge-sync', {}),
    onSuccess: () => client.invalidateQueries({ queryKey: ['loomai-status'] }),
    onSettled: () => setOpen(false),
  });
  const result = sync.data;
  return (
    <>
      <Facts
        items={{
          Environment: r.environment,
          Enabled: r.enabled,
          Configured: r.configured,
          'Knowledge sync': r.knowledgeSyncConfigured,
          'Read actions': r.activeReadActions?.length,
          'Assistant sessions': r.assistantSessionConfigured,
          'Assistant queries': r.assistantQueryConfigured,
        }}
      />
      {result && (
        <Note title="Knowledge sync" status={result.status} tone={toneFor(result.status)}>
          <Facts
            items={{
              Records: result.recordCount,
              Accepted: result.succeededOperations,
              Total: result.totalOperations,
              Failed: result.failedOperations,
              Request: result.providerRequestId,
              Reason: result.fallbackReason,
            }}
          />
        </Note>
      )}
      {sync.error && (
        <Alert severity="error">Knowledge sync failed. Check the provider before retrying.</Alert>
      )}
      <Button
        variant="outlined"
        sx={{ mt: 2 }}
        disabled={!r.knowledgeSyncConfigured || sync.isPending}
        onClick={() => setOpen(true)}
      >
        Sync knowledge
      </Button>
      {open && (
        <Confirm
          title="Sync catalog knowledge?"
          action="Sync knowledge"
          pending={sync.isPending}
          onClose={() => setOpen(false)}
          onAccept={() => sync.mutate()}
        >
          This sends the approved knowledge records to LoomAI. It will not retry a founder’s
          recommendation.
        </Confirm>
      )}
    </>
  );
}
