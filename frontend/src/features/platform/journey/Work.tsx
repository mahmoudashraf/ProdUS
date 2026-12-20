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

import { Form, type Input } from './Controls';
import { last, type Context, type Fields } from './journey';
type Step = {
  ref: string;
  title: string;
  proof: string;
  kind: string;
  route: string;
  assignee: string;
  workspaceName?: string;
  serviceName?: string;
  selected?: { title: string }[];
  createMilestone?: boolean;
  dependsOn: string[];
  evidenceRefs: string[];
  observation?: Fields;
};
function Choose({
  choices,
  value,
  set,
  label,
}: {
  choices: { id: string; name: string }[];
  value: string;
  set: (s: string) => void;
  label: string;
}) {
  return (
    <TextField select value={value} onChange={e => set(e.target.value)} label={label}>
      <MenuItem value="">None</MenuItem>
      {choices.map(c => (
        <MenuItem key={c.id} value={c.id}>
          {c.name}
        </MenuItem>
      ))}
    </TextField>
  );
}
export function Work({ j, page, save, busy, go, review, source }: Context) {
  const [workspace, setWorkspace] = useState('');
  const [service, setService] = useState('');
  const [risk, setRisk] = useState('');
  const [obs, setObs] = useState('');
  const [included, setIncluded] = useState<string[]>([]);
  const [work, setWork] = useState('');
  const [proof, setProof] = useState('');
  const [agree, setAgree] = useState(false);
  const preview = last(j, 'preview');
  const approval = last(j, 'approve');
  const applied = last(j, 'apply');
  const draftSteps = (source?.data.output as Fields | undefined)?.steps as Step[] | undefined;
  const steps = (page === 'preview' ? preview : page === 'approve' ? approval : applied)?.data
    .steps as Step[] | undefined;
  const options = j.choices;
  const observations =
    review?.sourceUpdates?.flatMap((s, i) =>
      s.findings.map((f, k) => ({ id: i + ':' + k, name: f.title, proof: f.verify }))
    ) ||
    review?.evidenceUpdates?.map((s, i) => ({ id: i + ':0', name: s.reason, proof: s.check })) ||
    [];
  const observation = observations.find(o => o.id === obs);
  const riskRows =
    options?.risks?.filter(r => !r.workspace && (!r.service || r.service === service)) || [];
  if (page === 'proof') {
    const choices = j.entries
      .filter(e => e.kind === 'apply')
      .flatMap(e =>
        (e.data.steps as Step[]).map(s => ({
          id: e.version + ':' + s.ref,
          name: s.title + ' · ' + s.proof,
        }))
      );
    const [v, ref] = work.split(':');
    const facts = j.entries
      .filter(e => e.kind === 'fact' && e.version > Number(v))
      .map(e => ({ id: String(e.version), name: String(e.data.text) }));
    return (
      <>
        <Choose
          choices={choices}
          value={work}
          set={s => {
            setWork(s);
            setProof('');
          }}
          label="Which task?"
        />
        <Choose choices={facts} value={proof} set={setProof} label="Evidence after assignment" />
        <Button onClick={() => go('fact')}>Add a new observation</Button>
        <Form
          fields={[
            ['target', 'Version checked', undefined, last(j, 'goal')?.data.revision],
            ['coverage', 'What did you verify?', 'notes'],
            ['status', 'Outcome', ['unverified', 'still-open', 'fixed', 'new', 'reopened']],
          ]}
          action="Record my review"
          busy={busy || !proof}
          submit={d =>
            save('proof', { ...d, work: Number(v), step: ref, fact: Number(proof), accept: agree })
          }
        >
          <FormControlLabel
            label="I checked the same version and accept this evidence as proof of the fix"
            control={<Checkbox checked={agree} onChange={(_, v) => setAgree(v)} />}
          />
        </Form>
      </>
    );
  }
  if (page === 'plan' && draftSteps?.length)
    return (
      <Form
        fields={draftSteps.flatMap(
          (s, i) =>
            [
              ['title' + i, 'Task ' + (i + 1), undefined, s.title],
              ['proof' + i, 'Proof for task ' + (i + 1), 'notes', s.proof],
            ] as Input[]
        )}
        action="Preview suggested tasks as DIY work"
        busy={busy}
        submit={d =>
          save(
            'preview',
            {
              steps: draftSteps.map((s, i) => ({
                ...s,
                title: d['title' + i],
                proof: d['proof' + i],
                route: 'DIY',
                assignee: 'Me',
              })),
            },
            'preview'
          )
        }
      >
        <Button onClick={() => go('plan')}>Prepare my own work instead</Button>
      </Form>
    );
  if (page === 'plan')
    return (
      <>
        {observations.length > 0 && (
          <Choose
            choices={observations}
            label="Saved observation to investigate"
            value={obs}
            set={value => {
              setObs(value);
              setIncluded([]);
            }}
          />
        )}
        {observation && (
          <Form
            key={obs}
            memoryKey={'finding:' + review?.ref + ':' + obs}
            fields={[
              [
                'text',
                'Summary to use for planning (no private content)',
                'notes',
                observation.name,
              ],
            ]}
            action="Accept this finding for planning"
            busy={busy}
            submit={d =>
              save('finding', {
                ...d,
                review: review?.ref,
                step: Number(obs.split(':')[0]),
                index: Number(obs.split(':')[1]),
              })
            }
          />
        )}
        <Typography>
          Do it yourself, or assign a service in this product. No one is hired or invited.
        </Typography>
        {!!options?.workspaces?.length && (
          <Choose
            choices={options.workspaces}
            label="Workspace (none for DIY)"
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
          key={obs + workspace}
          memoryKey={'work:' + review?.ref + ':' + obs + ':' + workspace}
          fields={[
            ['title', 'What needs doing?', undefined, observation?.name],
            ['proof', 'What would prove it worked?', 'notes', observation?.proof],
            ['kind', 'Work type', workspace ? ['fix'] : ['test', 'operations', 'fix']],
            ['assignee', 'Responsible person (note only)', undefined, 'Me'],
          ]}
          busy={busy || (!!workspace && !service)}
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
          {j.entries
            .filter(
              e =>
                ['fact', 'result', 'costs', 'proof'].includes(e.kind) ||
                (!obs && e.kind === 'finding' && e.version > Number(last(j, 'goal')?.version))
            )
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
  if (!steps) return <Button onClick={() => go('plan')}>Prepare work</Button>;
  return (
    <>
      {steps.map(s => {
        const receipt = (
          applied?.data.receipts as
            | Record<string, { workspace?: string; milestones: string[] }>
            | undefined
        )?.[s.ref];
        return (
          <Stack key={s.ref} spacing={1}>
            <Typography variant="h4">{s.title}</Typography>
            <Typography>
              {s.assignee} ·{' '}
              {s.serviceName ? s.workspaceName + ' / ' + s.serviceName : 'Do it yourself'}
            </Typography>
            <Typography>Proof: {s.proof}</Typography>
            {s.observation && (
              <Typography>Linked to one saved observation. Not a confirmed incident.</Typography>
            )}
            {s.serviceName && (
              <Typography>
                {s.createMilestone ? 'One new milestone' : 'Existing service'} ·{' '}
                {s.selected?.map(r => r.title).join(', ') || 'No findings selected'}
              </Typography>
            )}
            {s.dependsOn.length > 0 && <Typography>Requires: {s.dependsOn.join(', ')}</Typography>}
            {page === 'preview' && (
              <FormControlLabel
                label={'Include ' + s.ref}
                control={
                  <Checkbox
                    checked={included.includes(s.ref)}
                    onChange={(_, v) =>
                      setIncluded(v ? [...included, s.ref] : included.filter(k => k !== s.ref))
                    }
                  />
                }
              />
            )}
            {page === 'apply' && receipt?.workspace && (
              <Button
                component={Link}
                href={'/products/' + j.product + '?tab=workspaces&workspace=' + receipt.workspace}
              >
                Open workspace
              </Button>
            )}
          </Stack>
        );
      })}
      <Alert severity="info">No other findings, invitations, charges or release.</Alert>
      {page === 'preview' && (
        <Button
          variant="contained"
          disabled={
            !included.length ||
            busy ||
            !j.flags.execution ||
            j.version !== preview?.version ||
            steps.some(
              s => included.includes(s.ref) && s.dependsOn.some(d => !included.includes(d))
            )
          }
          onClick={() =>
            save('approve', { preview: preview?.version, selected: included }, 'approve')
          }
        >
          Approve selected work
        </Button>
      )}
      {page === 'approve' && (
        <>
          <Button
            variant="contained"
            disabled={busy || !j.flags.execution || approval?.version !== j.version}
            onClick={() => save('apply', { approval: approval?.version }, 'apply')}
          >
            Apply approved changes
          </Button>
          <Button disabled={busy} onClick={() => save('cancel', {})}>
            Withdraw approval
          </Button>
        </>
      )}
      {page === 'apply' && <Button onClick={() => go('proof')}>Check the result</Button>}
    </>
  );
}
