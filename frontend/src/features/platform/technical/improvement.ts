import { last, type Journey } from '../journey/journey';
import type { Work } from '../talent/model';
import { noteStatus, savedForLater, verified, type Note } from './reviewNotes';

export function improvementPlan(j: Journey, notes: Note[], requests: Work[] = []) {
  const goal = last(j, 'goal')?.version ?? 0;
  const candidates = j.improvement?.candidates ?? [];
  const shortlist = j.improvement?.shortlist ?? [];
  const current = notes.filter(
    n =>
      !savedForLater(n) &&
      (!n.saved || n.saved.result === 'complete') &&
      (!n.note || n.note.version > goal) &&
      (n.tasks.length
        ? n.tasks.some(t => t.task.entry.version > goal)
        : n.note
          ? n.note.data.planningEligible === true
          : !n.saved || !j.improvement || candidates.includes(n.id))
  );
  const done = current.filter(verified);
  const requestByNote = new Map<string, Work>();
  const weight: Record<string, number> = {
    DELIVERED: 5,
    ASSIGNED: 4,
    ACCEPTED: 3,
    QUOTED: 2,
    SENT: 1,
  };
  for (const w of requests) {
    if (!w.mine || !w.finding || w.product !== j.product || !weight[w.state]) continue;
    const previous = requestByNote.get(w.finding);
    if (!previous || weight[w.state]! > weight[previous.state]!) requestByNote.set(w.finding, w);
  }
  const eligible = current.filter(
    n =>
      !verified(n) &&
      (n.tasks.length ||
        n.note?.data.planningEligible ||
        (n.suggestion && (!n.saved || !j.improvement || candidates.includes(n.id))))
  );
  const advice = j.improvement?.advice;
  const canAsk = !!(
    j.improvement?.snapshot &&
    j.flags.assistance &&
    !j.optedOut &&
    !j.closed &&
    shortlist.length &&
    shortlist.every(id => eligible.some(n => n.id === id) && !requestByNote.has(id))
  );
  const picked =
    canAsk && advice?.status === 'draft' && shortlist.includes(advice.finding ?? '')
      ? advice.finding
      : undefined;
  function priority(n: Note) {
    if (
      n.tasks.some(
        t =>
          t.task.stale ||
          ['still-open', 'reopened'].includes(String(t.task.reviews[0]?.data.status))
      )
    )
      return 0;
    const state = requestByNote.get(n.id)?.state;
    if (state === 'DELIVERED' || state === 'ACCEPTED') return 1;
    if (state === 'QUOTED') return 2;
    if (state === 'SENT' || state === 'ASSIGNED') return 9;
    if (n.id === picked) return 3;
    if (n.source?.priority === 'high' && !n.tasks.length) return 4;
    if (n.tasks.length) return 5;
    if (n.note) return 6;
    return 7;
  }
  const order = (n: Note) =>
    candidates.includes(n.id) ? candidates.indexOf(n.id) : candidates.length;
  const active = eligible.sort((a, b) => priority(a) - priority(b) || order(a) - order(b));
  const first = active[0];
  const recommended = !!first && first.id === picked;
  const ask = canAsk && first && shortlist.includes(first.id);
  return { active, done, current, first, requestByNote, recommended, ask };
}

export const requestPath = (w: Work) =>
  '/experts?view=requests&request=' + encodeURIComponent(w.id);
export const findingLabel = (n: Note) =>
  n.tasks.some(t => t.task.stale) ? 'Check changed code' : noteStatus(n);
export const short = (text: unknown) => String(text ?? '').slice(0, 7);
