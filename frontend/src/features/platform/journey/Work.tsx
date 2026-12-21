import { Button, Checkbox, FormControlLabel, TextField, MenuItem, Typography } from '@mui/material';
import Link from 'next/link';
import { useState } from 'react';

import { Form } from './Controls';
import { last, savedFindings, type Context, type Fields } from './journey';
import { PlanEditor, type Step } from './PlanEditor';
import { availableEvidence } from './WorkEvidence';
import { WorkReview } from './WorkReview';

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
export function Work(context: Context) {
  const { j, page, save, busy, go, review, source } = context;
  const [workspace, setWorkspace] = useState('');
  const [service, setService] = useState('');
  const [risk, setRisk] = useState('');
  const [obs, setObs] = useState('');
  const [included, setIncluded] = useState<string[]>([]);
  const [work, setWork] = useState('');
  const [proof, setProof] = useState('');
  const [agree, setAgree] = useState(false);
  const draftSteps = (source?.data.output as Fields | undefined)?.steps as Step[] | undefined;
  const options = j.choices;
  const observations = savedFindings(j, review).filter(
    o => !o.planned && (!o.accepted || source?.data.task !== 'journey-plan')
  );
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
    return <PlanEditor key={source?.version} {...context} steps={draftSteps} />;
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
        {observation && !observation.accepted && (
          <Form
            key={obs}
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
          {availableEvidence(j)
            .filter(e => !obs || e.kind !== 'finding')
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
