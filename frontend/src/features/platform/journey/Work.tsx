import {
  Alert,
  Button,
  Checkbox,
  FormControlLabel,
  Stack,
  TextField,
  MenuItem,
  Typography,
} from '@mui/material';
import Link from 'next/link';
import { useState } from 'react';

import { Form } from './Controls';
import { savedFindings, type Context, type Fields } from './journey';
import { PlanEditor, type Step } from './PlanEditor';
import { availableEvidence, WorkEvidence } from './WorkEvidence';
import { baseline, Observation, ProofForm, Verification, verificationStatus } from './WorkProof';
import { Assignment, WorkReview } from './WorkReview';

function Choose({
  choices,
  value,
  set,
  label,
  disabled,
}: {
  choices: { id: string; name: string; detail?: string }[];
  value: string;
  set: (s: string) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <TextField
      select
      disabled={!!disabled}
      value={value}
      onChange={e => set(e.target.value)}
      label={label}
      slotProps={{ select: { renderValue: () => choices.find(c => c.id === value)?.name } }}
    >
      <MenuItem value="">None</MenuItem>
      {choices.map(c => (
        <MenuItem
          key={c.id}
          value={c.id}
          aria-label={c.name}
          title={c.detail}
          sx={c.detail ? { display: 'block', whiteSpace: 'normal', overflowWrap: 'anywhere' } : {}}
        >
          {c.name}
          {c.detail && (
            <Typography component="span" display="block" variant="body2" color="text.secondary">
              {c.detail}
            </Typography>
          )}
        </MenuItem>
      ))}
    </TextField>
  );
}

function AssignmentDetails({ focused, children }: { focused: boolean; children: React.ReactNode }) {
  return focused ? (
    <details>
      <summary style={{ cursor: 'pointer' }}>Version, assignment and evidence</summary>
      {children}
    </details>
  ) : (
    <>{children}</>
  );
}
function CheckWork({ j, go, save, busy, proofTarget, origin, note }: Context) {
  const focused = origin === 'note';
  const [work, setWork] = useState(proofTarget ?? '');
  const [proof, setProof] = useState('');
  const choices = j.entries
    .filter(e => e.kind === 'apply')
    .reverse()
    .flatMap(entry =>
      (entry.data.steps as Step[])
        .filter(
          step =>
            !focused ||
            !note ||
            step.evidenceRefs?.includes('e' + note.version) ||
            (!!note.data.identity && step.observation?.identity === note.data.identity)
        )
        .map(step => ({
          id: entry.version + ':' + step.ref,
          name: step.title + ' · ' + step.proof,
          detail: 'Saved work ' + entry.version + ' · ' + (step.assignee || 'No owner recorded'),
          entry,
          step,
        }))
    );
  const selected = choices.find(c => c.id === work);
  const task = selected && baseline(j, selected.entry, selected.step);
  const fact = task?.facts.find(e => String(e.version) === proof);
  return (
    <>
      {!work && choices.length > 0 && (
        <Stack spacing={1}>
          <Typography variant="h4">Work to verify</Typography>
          {choices.map(c => {
            const status = verificationStatus(baseline(j, c.entry, c.step));
            return (
              <Button
                key={c.id}
                onClick={() => {
                  setWork(c.id);
                  setProof('');
                  go('proof:' + c.id);
                }}
                sx={{
                  textAlign: 'left',
                  justifyContent: 'space-between',
                  gap: 2,
                  py: 1,
                  borderBottom: 1,
                  borderColor: 'divider',
                }}
              >
                <Stack component="span">
                  <Typography component="span" fontWeight={600}>
                    {c.step.title}
                  </Typography>
                  <Typography component="span" variant="body2" color="text.secondary">
                    {c.step.assignee || 'No owner recorded'}
                  </Typography>
                </Stack>
                <Typography component="span" variant="body2" sx={{ flexShrink: 0 }}>
                  {status === 'code'
                    ? 'Code fix verified'
                    : status === 'observation'
                      ? 'Evidence verified'
                      : 'Check task'}
                </Typography>
              </Button>
            );
          })}
        </Stack>
      )}
      {!focused && (choices.length > 1 || !selected) && (
        <Choose
          choices={choices}
          value={selected?.id ?? ''}
          set={id => {
            setWork(id);
            setProof('');
            go(id ? 'proof:' + id : 'proof');
          }}
          label="Which task?"
        />
      )}
      {work && !task && (
        <Alert severity="warning">
          This task is unavailable. Choose saved work from this decision.
        </Alert>
      )}
      {!choices.length &&
        (!focused || note?.data.planningEligible === true ? (
          <Button onClick={() => go('plan')}>Prepare work</Button>
        ) : (
          <Alert severity="info">No tasks are linked to this finding.</Alert>
        ))}
      {task && (
        <>
          <Stack spacing={1}>
            <Typography variant="h4">{task.step.title}</Typography>
            <Typography>Agreed proof: {task.step.proof}</Typography>
            {task.revision && (
              <Typography variant="body2" color="text.secondary">
                Version: {task.revision.slice(0, 12)} ·{' '}
                {task.workspace
                  ? j.linkedServices?.[work]?.lead
                    ? 'Lead: ' + j.linkedServices[work]?.lead
                    : 'No confirmed service lead'
                  : 'Owner: ' + (task.step.assignee || 'Not recorded')}
              </Typography>
            )}
            <WorkEvidence j={j} refs={task.step.evidenceRefs ?? []} />
            <AssignmentDetails focused={focused || (!!origin && origin !== 'home')}>
              <Stack spacing={1}>
                {task.goal && <Typography>Decision: {task.goal}</Typography>}
                <Typography variant="body2">
                  Version: {task.revision || 'Not recorded'} · Owner:{' '}
                  {task.step.assignee || 'Not recorded'}
                  {' · '}Assigned: {task.assigned ? task.assigned + ' (UTC)' : 'Date unavailable'}
                </Typography>
                {task.workspace && task.step.workspaceName && (
                  <Typography>Workspace: {task.step.workspaceName}</Typography>
                )}
                <Assignment j={j} task={task} />
                <Button
                  sx={{ alignSelf: 'flex-start' }}
                  onClick={() => go('apply:' + task.entry.version)}
                >
                  View saved work
                </Button>
              </Stack>
            </AssignmentDetails>
          </Stack>
          {task.stale && (
            <Alert severity="warning">
              The connected code changed. Check this task again before launch.
            </Alert>
          )}
          <Verification j={j} task={task} detailed />
          {task.issue ? (
            <Alert severity="warning">{task.issue}</Alert>
          ) : (
            <Typography variant="body2">
              {task.facts.length ? 'Choose' : 'No matching evidence yet. Add'} an observed{' '}
              {task.topics.join(' or ')} result dated {task.assigned} (UTC) or later.
            </Typography>
          )}
        </>
      )}
      {task?.issue ? (
        <Button onClick={() => go('plan')}>Plan work for the current decision</Button>
      ) : (
        <>
          {!!task?.facts.length && (
            <Choose
              choices={task.facts.map(e => ({
                id: String(e.version),
                name: String(e.data.text),
                detail: [e.data.date, e.data.source, e.data.direction].join(' · '),
              }))}
              value={fact ? proof : ''}
              set={setProof}
              label="Evidence after assignment"
            />
          )}
          {fact && (
            <Stack spacing={0.5}>
              <Typography>{String(fact.data.text)}</Typography>
              <Observation fact={fact} />
            </Stack>
          )}
          <Button
            sx={{ alignSelf: 'flex-start' }}
            onClick={() => go(task ? 'fact:proof:' + work : 'fact:proof')}
          >
            Add a new observation
          </Button>
          {task && (
            <ProofForm key={work + ':' + proof} task={task} fact={fact} busy={busy} save={save} />
          )}
        </>
      )}
    </>
  );
}

export function Work(context: Context) {
  const { j, page, save, busy, review, source } = context;
  const team = context.destination === 'team';
  const [workspace, setWorkspace] = useState(
    team && j.choices?.workspaces?.length === 1 ? j.choices.workspaces[0]!.id : ''
  );
  const [service, setService] = useState('');
  const [risk, setRisk] = useState('');
  const [obs, setObs] = useState('');
  const [included, setIncluded] = useState<string[]>(
    context.note ? ['e' + context.note.version] : []
  );
  if (page === 'proof') return <CheckWork key={j.id + ':' + context.proofTarget} {...context} />;
  const output = source?.data.output as Fields | undefined;
  const draftSteps =
    source?.version === j.version &&
    source?.data.task === 'journey-plan' &&
    output?.nextAction === 'prepare-plan'
      ? (output.steps as Step[])
      : undefined;
  const options = j.choices;
  const observations = savedFindings(j, review).filter(
    o => !o.planned && (!o.accepted || source?.data.task !== 'journey-plan')
  );
  const observation = observations.find(o => o.id === obs);
  const evidence = availableEvidence(j, review).filter(e => !obs || e.kind !== 'finding');
  const riskRows =
    options?.risks?.filter(r => !r.workspace && (!r.service || r.service === service)) || [];
  if (page === 'plan' && draftSteps?.length)
    return <PlanEditor key={source?.version} {...context} steps={draftSteps} />;
  if (
    page === 'plan' &&
    context.origin === 'note' &&
    (!context.note || !evidence.includes(context.note))
  )
    return (
      <Alert severity="warning">
        This finding is no longer available for a new assignment. Check the saved work first.
      </Alert>
    );
  if (page === 'plan')
    return (
      <>
        {observations.length > 0 && (
          <Choose
            choices={observations}
            label="Saved observation to investigate"
            value={observation?.id ?? ''}
            set={value => {
              setObs(value);
              setIncluded([]);
            }}
          />
        )}
        {observation?.detail && <Typography variant="body2">{observation.detail}</Typography>}
        {observation && !observation.accepted && (
          <Form
            key={'finding:' + obs}
            memoryKey={'finding:' + review?.ref + ':' + obs}
            fields={[
              [
                'text',
                'Summary to use for planning (no private content)',
                'notes',
                observation.summary,
              ],
            ]}
            action="Accept this finding for planning"
            busy={busy}
            submit={d =>
              save('finding', {
                ...d,
                review: review?.ref,
                ...(review?.archived && { basis: 'assessment' }),
                step: Number(obs.split(':')[0]),
                index: Number(obs.split(':')[1]),
              })
            }
          />
        )}
        <Typography>
          {team
            ? 'Choose a workspace and service. You can assign its lead after approval.'
            : 'Do it yourself, or assign a service in this product. No one is hired or invited.'}
        </Typography>
        {!!options?.workspaces?.length && (
          <Choose
            choices={options.workspaces}
            label={team ? 'Workspace' : 'Workspace (none for DIY)'}
            value={workspace}
            set={s => {
              setWorkspace(s);
              setService('');
              setRisk('');
            }}
          />
        )}
        {j.product && !options?.workspaces?.length && (
          <Button component={Link} href={'/products/' + j.product + '?tab=workspaces'}>
            Create a workspace
          </Button>
        )}
        {workspace && (
          <Choose
            choices={options?.services || []}
            label="Service"
            value={service}
            set={s => {
              setService(s);
              setRisk('');
            }}
          />
        )}
        {service && (
          <Choose
            choices={riskRows}
            label="Link an existing finding (optional)"
            value={risk}
            set={setRisk}
          />
        )}
        <Form
          key={'work:' + obs + ':' + workspace}
          memoryKey={
            'work:' + review?.ref + ':' + obs + ':' + workspace + ':' + context.note?.version
          }
          fields={[
            [
              'title',
              'What needs doing?',
              context.note ? 'notes' : undefined,
              observation?.name ??
                (context.note ? String(context.note.data.text).slice(0, 250) : undefined),
            ],
            ['proof', 'What would prove it worked?', 'notes', observation?.proof],
            ['kind', 'Work type', workspace ? ['fix'] : ['fix', 'operations']],
            ['assignee', 'Responsible person (note only)', undefined, 'Me'],
          ]}
          busy={
            busy ||
            (team && !workspace) ||
            (!!workspace && !service) ||
            (!!obs && !observation) ||
            included.some(ref => !evidence.some(e => 'e' + e.version === ref))
          }
          action="Preview changes"
          submit={d =>
            save(
              'preview',
              {
                steps: [
                  {
                    ...d,
                    ref: 's1',
                    dependsOn: [],
                    evidenceRefs: included,
                    route: workspace ? 'workspace' : 'DIY',
                    workspace,
                    service,
                    risks: risk ? [risk] : [],
                    ...(observation && {
                      observation: {
                        review: review?.ref,
                        ...(review?.archived && { basis: 'assessment' }),
                        step: Number(obs.split(':')[0]),
                        index: Number(obs.split(':')[1]),
                      },
                    }),
                  },
                ],
              },
              'preview'
            )
          }
        >
          {context.note && (
            <Typography variant="body2">
              Linked finding: {String(context.note.data.text)}
            </Typography>
          )}
          {evidence
            .filter(e => e !== context.note)
            .map(e => (
              <FormControlLabel
                key={e.version}
                label={
                  'Link ' +
                  e.kind +
                  ': ' +
                  String(e.data.text || e.data.notes || e.data.period || e.data.coverage)
                }
                control={
                  <Checkbox
                    checked={included.includes('e' + e.version)}
                    onChange={(_, v) =>
                      setIncluded(
                        v
                          ? [...included, 'e' + e.version]
                          : included.filter(k => k !== 'e' + e.version)
                      )
                    }
                  />
                }
              />
            ))}
        </Form>
      </>
    );
  return <WorkReview key={page + ':' + (source?.version ?? j.version)} {...context} />;
}
