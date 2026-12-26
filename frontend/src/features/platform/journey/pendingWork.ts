import { last, pathFor, type Journey } from './journey';
import type { Step } from './PlanEditor';

// Outstanding keys refer to applied steps, not draft tasks or the latest review.
export function pendingWork(j?: Journey) {
  if (!j?.id || !j.product || j.closed || !j.outstanding?.length) return;
  const keys = new Set(j.outstanding);
  const goal = last(j, 'goal');
  const target = pathFor(j.product) + '?step=proof';
  for (const entry of j.entries) {
    if (entry.kind !== 'apply' || !goal || entry.version <= goal.version) continue;
    const steps = entry.data.steps as Step[] | undefined;
    if (!Array.isArray(steps)) continue;
    for (const step of steps) {
      const key = entry.version + ':' + step.ref;
      if (!keys.has(key) || !step.title) continue;
      return {
        title: step.title,
        count: keys.size,
        href: target + ':' + entry.version + ':' + encodeURIComponent(step.ref),
      };
    }
  }
  return { title: 'Review the results of your recent work', count: keys.size, href: target };
}
