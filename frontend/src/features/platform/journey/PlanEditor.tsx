import ArrowDownward from '@mui/icons-material/ArrowDownward';
import ArrowUpward from '@mui/icons-material/ArrowUpward';
import {
  Alert,
  Button,
  Checkbox,
  Divider,
  FormControlLabel,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import Link from 'next/link';
import { useContext, useState } from 'react';

import { FormMemory } from './Controls';
import { type Context, type Fields, type Journey } from './journey';
import { availableEvidence, conflictingReviewLinks, evidenceSummary, WorkEvidence } from './WorkEvidence';

export type Step = {
  ref: string;
  title: string;
  proof: string;
  kind: string;
  dependsOn: string[];
  evidenceRefs?: string[];
  assignee?: string;
  route?: string;
  workspace?: string;
  service?: string;
  risks?: string[];
  workspaceName?: string;
  serviceName?: string;
  selected?: { title: string; state?: string }[];
  createMilestone?: boolean;
  expectedMilestone?: { title: string; proof: string };
  observation?: Fields;
  technicalCheck?: boolean;
};

const diy = { workspace: '', service: '', risks: [] as string[] };

function draft(s: Step, saved: boolean) {
  // A suggestion supplies a brief, never an assignment or scanner selection.
  const obs = saved && s.observation;
  return {
    ref: s.ref,
    kind: s.kind,
    title: s.title,
    proof: s.proof,
    dependsOn: s.dependsOn,
    evidenceRefs: s.evidenceRefs ?? [],
    assignee: saved ? (s.assignee ?? 'Me') : 'Me',
    ...(obs && {
      observation: { review: obs.review, step: obs.step, index: obs.index, basis: obs.basis },
    }),
    ...(saved && s.route === 'workspace'
      ? { workspace: s.workspace!, service: s.service!, risks: s.risks ?? [] }
      : diy),
  };
}
type Draft = ReturnType<typeof draft>;

function toggle(list: string[], id: string) {
  return list.includes(id) ? list.filter(k => k !== id) : [...list, id];
}

function candidates(j: Journey, service: string) {
  return j.choices?.risks?.filter(r => !r.workspace && (!r.service || r.service === service)) ?? [];
}

function assignmentIssue(j: Journey, steps: Draft[], step: Draft) {
  if (!step.workspace) return '';
  if (!j.choices?.workspaces?.some(w => w.id === step.workspace))
    return 'This workspace is unavailable. Choose another workspace or DIY.';
  if (!j.choices.services?.length) return 'No service is available. Choose DIY to continue.';
  if (!j.choices.services.some(s => s.id === step.service))
    return 'Choose a service for this workspace.';
  const other = steps.findIndex(
    s => s !== step && s.workspace === step.workspace && s.service === step.service
  );
  if (other >= 0)
    return (
      'Task ' +
      (other + 1) +
      ' uses this service in the same workspace. Each service can be assigned only once per workspace in a plan. Combine the fixes or choose a different destination.'
    );
  if (step.risks.some(id => !candidates(j, step.service).some(r => r.id === id)))
    return 'A selected finding is no longer available. Clear the selection before previewing.';
  return '';
}

function Destination({
  j,
  steps,
  step,
  update,
}: {
  j: Journey;
  steps: Draft[];
  step: Draft;
  update: (changes: Partial<Draft>) => void;
}) {
  const { workspace, service, risks } = step;
  const options = candidates(j, service);
  const issue = assignmentIssue(j, steps, step);
  return (
    <>
      <TextField
        select
        label="Workspace (none for DIY)"
        value={workspace}
        onChange={e => update({ ...diy, workspace: e.target.value })}
        slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
      >
        <MenuItem value="">Do it yourself</MenuItem>
        {j.choices?.workspaces?.map(w => (
          <MenuItem key={w.id} value={w.id}>
            {w.name}
          </MenuItem>
        ))}
      </TextField>
      {workspace && (
        <TextField
          select
          required
          label="Service"
          value={service}
          onChange={e => update({ service: e.target.value, risks: [] })}
        >
          {j.choices?.services?.map(s => (
            <MenuItem key={s.id} value={s.id}>
              {s.name}
            </MenuItem>
          ))}
        </TextField>
      )}
      {issue && <Alert severity="warning">{issue}</Alert>}
      {service && (
        <Stack>
          <Typography variant="subtitle2">Existing scanner findings (optional)</Typography>
          <Typography variant="body2" color="text.secondary">
            {!options.length
              ? 'No matching findings available.'
              : risks.length
                ? risks.length + ' selected'
                : 'No findings selected'}
          </Typography>
          {options.map(r => {
            const taken = steps.findIndex(s => s !== step && s.risks.includes(r.id));
            const checked = risks.includes(r.id);
            return (
              <FormControlLabel
                key={r.id}
                label={r.name + (taken < 0 ? '' : ' (selected for task ' + (taken + 1) + ')')}
                control={
                  <Checkbox
                    checked={checked}
                    disabled={taken >= 0 || (!checked && risks.length >= 20)}
                    onChange={() => update({ risks: toggle(risks, r.id) })}
                  />
                }
              />
            );
          })}
          {!!risks.length && (
            <Button sx={{ alignSelf: 'flex-start' }} onClick={() => update({ risks: [] })}>
              Clear findings
            </Button>
          )}
        </Stack>
      )}
    </>
  );
}

export function PlanEditor({
  j,
  review,
  save,
  busy,
  go,
  steps: initial,
  onCancel,
}: Pick<Context, 'j' | 'review' | 'save' | 'busy' | 'go'> & {
  steps: Step[];
  onCancel?: () => void;
}) {
  const memory = useContext(FormMemory);
  const key = memory?.step + ':work:' + j.version;
  const [steps, setSteps] = useState<Draft[]>(
    () =>
      (memory?.drafts.get(key)?.steps as Draft[] | undefined) ??
      initial.map(s => draft(s, !!onCancel))
  );
  const change = (next: Draft[]) => {
    setSteps(next);
    memory?.drafts.set(key, { steps: next });
  };
  const move = (index: number, by: number) => {
    const next = [...steps];
    next.splice(index + by, 0, ...next.splice(index, 1));
    change(next);
  };
  const evidence = availableEvidence(j, review);
  const unavailable = (s: Draft) =>
    s.evidenceRefs.filter(ref => !evidence.some(e => ref === 'e' + e.version));
  const managed = steps.some(s => s.workspace);
  const conflict = conflictingReviewLinks(j, review, steps);
  const invalid = conflict || steps.some(
    s =>
      !s.title.trim() ||
      !s.proof.trim() ||
      !s.assignee.trim() ||
      assignmentIssue(j, steps, s) ||
      unavailable(s).length
  );
  return (
    <Stack
      component="form"
      spacing={2}
      onSubmit={event => {
        event.preventDefault();
        if (busy || invalid) return;
        save(
          'preview',
          {
            steps: steps.map(s => ({
              ...s,
              title: s.title.trim(),
              proof: s.proof.trim(),
              assignee: s.assignee.trim(),
              route: s.workspace ? 'workspace' : 'DIY',
            })),
          },
          'preview'
        );
      }}
    >
      <Typography color="text.secondary">
        Highest priority first. Prerequisites stay ahead of the tasks that depend on them.
      </Typography>
      {conflict && (
        <Alert severity="warning">A review finding is unavailable or linked more than once. Check the evidence links before previewing.</Alert>
      )}
      {steps.map((s, i) => {
        const update = (patch: Partial<Draft>) =>
          change(steps.map(item => (item === s ? { ...s, ...patch } : item)));
        const missing = unavailable(s);
        return (
          <Stack key={s.ref} spacing={1.75} role="group" aria-label={'Task ' + (i + 1)}>
            {i > 0 && <Divider />}
            <Stack direction="row" alignItems="center">
              <Typography variant="h5" sx={{ flex: 1 }}>
                Priority {i + 1}
              </Typography>
              {steps.length > 1 && (
                <>
                  <Tooltip title="Move up">
                    <span>
                      <IconButton
                        aria-label={'Move task ' + (i + 1) + ' up'}
                        disabled={!i || s.dependsOn.includes(steps[i - 1]!.ref)}
                        onClick={() => move(i, -1)}
                      >
                        <ArrowUpward />
                      </IconButton>
                    </span>
                  </Tooltip>
                  <Tooltip title="Move down">
                    <span>
                      <IconButton
                        aria-label={'Move task ' + (i + 1) + ' down'}
                        disabled={i === steps.length - 1 || steps[i + 1]!.dependsOn.includes(s.ref)}
                        onClick={() => move(i, 1)}
                      >
                        <ArrowDownward />
                      </IconButton>
                    </span>
                  </Tooltip>
                </>
              )}
            </Stack>
            <TextField
              label={'Task ' + (i + 1)}
              name={'title' + i}
              required
              multiline
              value={s.title}
              onChange={e => update({ title: e.target.value.replace(/[\r\n]+/g, ' ') })}
              slotProps={{ htmlInput: { maxLength: 250 } }}
            />
            <TextField
              label={'Proof for task ' + (i + 1)}
              name={'proof' + i}
              required
              value={s.proof}
              multiline
              minRows={2}
              onChange={e => update({ proof: e.target.value })}
              slotProps={{ htmlInput: { maxLength: 500 } }}
            />
            <Stack spacing={1}>
              <WorkEvidence j={j} refs={s.evidenceRefs} />
              {!!missing.length && (
                <Alert
                  severity="warning"
                  action={
                    <Button
                      onClick={() =>
                        update({
                          evidenceRefs: s.evidenceRefs.filter(ref => !missing.includes(ref)),
                        })
                      }
                    >
                      Remove unavailable links
                    </Button>
                  }
                >
                  Some evidence is unavailable or already used in saved work.
                </Alert>
              )}
              {!!evidence.length && (
                <details>
                  <Typography component="summary" variant="body2" sx={{ cursor: 'pointer' }}>
                    Edit evidence links
                  </Typography>
                  <Stack>
                    {evidence.map(e => {
                      const ref = 'e' + e.version;
                      const checked = s.evidenceRefs.includes(ref);
                      return (
                        <FormControlLabel
                          key={ref}
                          label={evidenceSummary(e)}
                          control={
                            <Checkbox
                              checked={checked}
                              disabled={!checked && s.evidenceRefs.length >= 24}
                              onChange={() => update({ evidenceRefs: toggle(s.evidenceRefs, ref) })}
                            />
                          }
                        />
                      );
                    })}
                  </Stack>
                </details>
              )}
            </Stack>
            {i > 0 && (
              <Stack>
                <Typography variant="subtitle2">Depends on</Typography>
                {steps.slice(0, i).map((prev, n) => (
                  <FormControlLabel
                    key={prev.ref}
                    label={'Task ' + (n + 1) + ': ' + prev.title}
                    control={
                      <Checkbox
                        checked={s.dependsOn.includes(prev.ref)}
                        onChange={() => update({ dependsOn: toggle(s.dependsOn, prev.ref) })}
                      />
                    }
                  />
                ))}
              </Stack>
            )}
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.75}>
              <TextField
                fullWidth
                select
                label="Work type"
                name={'kind' + i}
                value={s.kind}
                onChange={e => update({ kind: e.target.value, ...diy })}
              >
                <MenuItem value="test">Technical check</MenuItem>
                <MenuItem value="operations">Operations</MenuItem>
                <MenuItem value="fix">Fix</MenuItem>
              </TextField>
              <TextField
                fullWidth
                required
                label="Responsible person (note only)"
                name={'assignee' + i}
                value={s.assignee}
                onChange={e => update({ assignee: e.target.value })}
                slotProps={{ htmlInput: { maxLength: 120 } }}
              />
            </Stack>
            {s.kind === 'fix' ? (
              <Destination j={j} steps={steps} step={s} update={update} />
            ) : (
              <Typography variant="body2" color="text.secondary">
                Do it yourself. Only fixes can use a workspace service.
              </Typography>
            )}
          </Stack>
        );
      })}
      {j.product && !j.choices?.workspaces?.length && (
        <Button component={Link} href={'/products/' + j.product + '?tab=workspaces'}>
          Create a workspace
        </Button>
      )}
      <Button type="submit" variant="contained" disabled={busy || invalid}>
        {managed || onCancel ? 'Preview changes' : 'Preview suggested tasks as DIY work'}
      </Button>
      {onCancel ? (
        <Button onClick={onCancel}>Back to preview</Button>
      ) : (
        <Button onClick={() => go('plan')}>Prepare my own work instead</Button>
      )}
    </Stack>
  );
}
