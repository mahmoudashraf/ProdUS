import { isInventory, areaLabel, type ReviewReport, type SourceFinding, type SourceUpdate } from './reviewModel';

export type SourceCitation = {
  step: number;
  index: number;
  topic: SourceUpdate['topic'];
  path: string;
  line: number;
};

type FindingGroup = {
  id: string;
  finding: SourceFinding;
  citations: SourceCitation[];
};

// Match the server's exact identity within one report. Incomplete findings stay independent.
function exactKey(f: SourceFinding) {
  const fields = [
    f.title, f.reason, f.impact, f.recommendation, f.verify, f.service, f.priority, f.confidence,
  ];
  if (fields.some(value => typeof value !== 'string' || !value.trim())) return;
  return JSON.stringify([f.path, f.line, ...fields]);
}

export function groupSourceFindings(updates: SourceUpdate[]) {
  const groups = new Map<string, FindingGroup>();
  updates.forEach((update, step) => {
    if (typeof update.topic !== 'string' || isInventory(update.topic)) return;
    update.findings.forEach((finding, index) => {
      if ('evidenceKind' in finding) return;
      const id = step + ':' + index;
      const cited = typeof finding.path === 'string' && finding.path.trim() &&
        Number.isSafeInteger(finding.line) && finding.line > 0;
      const key = cited ? exactKey(finding) ?? id : id;
      const group = groups.get(key) ?? { id, finding, citations: [] };
      if (cited) group.citations.push({ step, index, topic: update.topic, path: finding.path, line: finding.line });
      groups.set(key, group);
    });
  });
  return [...groups.values()];
}

export function citationLabel(citations: SourceCitation[]) {
  return citations.map(c => areaLabel(c.topic) + ' · ' + c.path + ':' + c.line).join(' / ');
}

type InventorySource = Pick<ReviewReport, 'reviewAreas' | 'sourceUpdates' | 'archived'>;

export function hasInventory(review: InventorySource) {
  return review.reviewAreas?.some(isInventory) ||
    review.sourceUpdates?.some(update => isInventory(update.topic) || update.findings.some(f => 'evidenceKind' in f));
}

// Archived assessments cannot attribute their summaries to individual topics.
export function inventoryOnlyForPlanning(review: InventorySource) {
  return hasInventory(review) && (review.archived || !groupSourceFindings(review.sourceUpdates ?? []).length);
}
