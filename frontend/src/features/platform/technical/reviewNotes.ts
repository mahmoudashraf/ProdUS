import {
  last,
  savedFindings,
  type Entry,
  type Fields,
  type Journey,
  type ServiceLink,
} from '../journey/journey';
import type { Step } from '../journey/PlanEditor';
import { baseline, verificationStatus, type Task } from '../journey/WorkProof';
import type { ReviewReport, SavedReview, SourceFinding } from '../review/reviewModel';
import type { SourceCitation } from '../review/sourceFindings';

import type { Filter } from './reviews';

export type LinkedTask = {
  key: string;
  task: Task;
  link: ServiceLink | undefined;
  verified: ReturnType<typeof verificationStatus>;
};
export type Note = {
  id: string;
  record: Fields;
  title: string;
  note?: Entry;
  suggestion?: ReturnType<typeof savedFindings>[number];
  source?: SourceFinding;
  saved?: SavedReview;
  tasks: LinkedTask[];
  disposition?: string;
};
export const citations = (n: Note) => (n.record.citations as SourceCitation[] | undefined) ?? [];
export const verified = (n: Note) =>
  !!n.tasks.length && n.tasks.every(t => t.verified !== 'unverified');
export const linked = (n: Note) => n.tasks.find(t => t.link)?.link;
export const savedForLater = (n: Note) =>
  n.disposition === 'later' || n.disposition === 'dismissed';
export const sourceLabel = (n: Note) =>
  n.record.basis === 'owner'
    ? 'Owner note'
    : n.suggestion
      ? 'AI suggestion'
      : n.note
        ? 'Accepted AI finding'
        : 'Planned review finding';
export function noteStatus(n: Note) {
  if (n.saved?.result === 'pending') return 'Awaiting final review';
  if (n.saved?.result === 'incomplete') return 'Incomplete review';
  if (n.disposition === 'dismissed') return 'Dismissed';
  if (n.disposition === 'later') return 'Set aside';
  if (n.suggestion) return 'Needs your review';
  if (!n.tasks.length) return 'Not assigned';
  if (verified(n))
    return n.tasks.every(t => t.verified === 'code')
      ? 'Verified by code review'
      : n.tasks.every(t => t.verified === 'observation')
        ? 'Confirmed manually'
        : 'Checks confirmed';
  if (n.tasks.some(t => t.task.workspace && !t.link)) return 'Check assignment';
  if (n.tasks.some(t => t.task.issue)) return 'Previous scope';
  const state = n.tasks.find(t =>
    ['still-open', 'reopened'].includes(String(t.task.reviews[0]?.data.status))
  )?.task.reviews[0]?.data.status;
  return state === 'reopened' ? 'Reopened' : state ? 'Still open' : 'Needs verification';
}
export function matchesNote(n: Note, filter: Filter) {
  switch (filter) {
    case 'AI suggestions':
      return !!n.suggestion && !savedForLater(n);
    case 'Security':
    case 'Blockers':
      return false;
    case 'Fixed':
      return verified(n);
    case 'Open':
      return !verified(n) && !savedForLater(n);
    case 'In a workspace':
      return !!linked(n);
    case 'Not assigned':
      return !linked(n) && !verified(n) && !savedForLater(n);
    case 'Needs verification':
      return n.tasks.length > 0 && !verified(n);
    case 'Accepted or dismissed':
      return savedForLater(n);
    default:
      return true;
  }
}

export function openTasks(n: Note) {
  return n.tasks.filter(t => !t.task.issue && t.verified === 'unverified');
}

export function nextNote(notes: Note[]) {
  return notes.find(n => openTasks(n).length > 0 && !savedForLater(n));
}

export function noteHeading(n: Note) {
  if (n.title.length <= 120) return n.title;
  const sentence = n.title.match(/^.{18,112}?[.!?](?=\s)/)?.[0];
  return n.source?.title || sentence || n.tasks[0]?.task.step.title || n.title;
}

export function taskSummary(n: Note) {
  const pending = openTasks(n);
  const service = pending.find(t => t.link)?.link ?? linked(n);
  return [
    pending.length
      ? pending.length + (pending.length === 1 ? ' check left' : ' checks left')
      : noteStatus(n),
    service?.serviceName,
    service?.workspaceName,
    service && (service.lead ? 'Lead: ' + service.lead : 'No service lead'),
  ]
    .filter(Boolean)
    .join(' · ');
}

// Keep one record for the exact observation; a fix and its separate owner check
// are two pieces of work, not two findings. Never reconcile by title or filename.
export function reviewNotes(j: Journey, reports: ReviewReport[] = []) {
  const notes = new Map<string, Note>();
  const byRef = new Map<string, Note>();
  const goal = last(j, 'goal')?.version ?? 0;
  function get(record: Fields, fallback: string, title: string) {
    const id = String(record.identity || fallback);
    const n: Note = notes.get(id) ?? { id, record, title, tasks: [] };
    notes.set(id, n);
    return n;
  }
  for (const e of j.entries) {
    if (e.kind === 'finding') {
      const n = get(e.data, 'e' + e.version, String(e.data.text));
      n.note = e;
      n.record = e.data;
      n.title = String(e.data.text);
      byRef.set('e' + e.version, n);
    }
    if (e.kind !== 'apply') continue;
    for (const step of (e.data.steps as Step[]) || []) {
      const key = e.version + ':' + step.ref;
      const targets = new Set((step.evidenceRefs ?? []).map(r => byRef.get(r)));
      if (step.observation) targets.add(get(step.observation, key, step.title));
      if (![...targets].some(Boolean)) continue;
      const task = baseline(j, e, step);
      const link = j.linkedServices?.[key];
      const confirmed =
        link &&
        task.workspace === link.workspace &&
        step.service === link.service &&
        (task.receipt as Fields)?.module === link.module
          ? link
          : undefined;
      for (const n of targets)
        if (n) n.tasks.push({ key, task, link: confirmed, verified: verificationStatus(task) });
    }
  }
  const stored = (j.savedReviews ?? []).filter(r => r.productId === j.product);
  const current = reports.filter(
    r =>
      !stored.some(s => s.ref === r.ref) &&
      !(
        r.productId !== j.product ||
        r.retainsFindings ||
        r.outcome !== 'completed' ||
        r.awaitingFinal ||
        r.archived ||
        !(r.expiresAt > Date.now())
      )
  );
  for (const r of [...stored.map(s => ({ ...s, timeline: [] })), ...current]) {
    for (const item of savedFindings(j, r)) {
      const [step, index] = item.id.split(':').map(Number);
      const detail = r.sourceUpdates?.[step!]?.findings[index!];
      const known = [...notes.values()].find(
        n => n.record.basis !== 'owner' && item.matches(n.record)
      );
      // Saved runs arrive newest first. Keep the original citation and task together.
      if (known?.saved) continue;
      const n =
        known ??
        get(
          {
            identity: item.identity,
            review: r.ref,
            step,
            index,
            revision: r.source?.revision,
            repository: r.source?.repository,
            citations: item.citations,
          },
          r.ref + ':' + item.id,
          item.name
        );
      if (detail && 'recommendation' in detail) {
        n.source = detail;
        n.title = detail.title;
      }
      if ('origin' in r) n.saved = r;
      if (!known) {
        n.suggestion = item;
        n.disposition = String(
          j.entries.findLast(e => e.kind === 'triage' && e.version > goal && item.matches(e.data))
            ?.data.state ?? 'open'
        );
      }
    }
  }
  const priority = (n: Note) =>
    verified(n) ? 4 : savedForLater(n) ? 3 : n.tasks.length ? 0 : n.note ? 1 : 2;
  return [...notes.values()].sort((a, b) => priority(a) - priority(b));
}
