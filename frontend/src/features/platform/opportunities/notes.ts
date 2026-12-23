import { useEffect, useState } from 'react';
import useAuth from '@/hooks/useAuth';
import { title, value, type Analysis } from './model';
import {
  collectAiServiceRecommendations,
  selectableNextSteps,
  selectableScannerFocus,
} from '../ownerProductAiOpportunityModel';

export type Step = { key: string; name: string; task: string };
export function summary(a: Analysis, goal: string) {
  return {
    id: a.intent.id,
    when: new Date().toISOString(),
    goal,
    items: (a.aiOpportunityReport?.live ? a.aiOpportunityReport.useCases || [] : []).map(x => ({
      name: title(x),
      value: value(x),
    })),
    extras: [
      ...collectAiServiceRecommendations(a).map(x => x.moduleName || x.moduleCode),
      ...selectableNextSteps(a),
      ...selectableScannerFocus(a),
    ],
  };
}
type Notes = { steps: Step[]; history: ReturnType<typeof summary>[] };
const empty: Notes = { steps: [], history: [] };
// Drafts and summaries only. No analysis tokens, prompts, file contents or download URLs.
export function useNotes(id: string, area: 'opportunities' | 'services' = 'opportunities') {
  const { user } = useAuth();
  const key = user?.id ? 'produs:'+area+':1:' + user.id + ':' + id : '';
  const [state, set] = useState({ key: '', data: empty });
  const [error, fail] = useState(false);
  useEffect(() => {
    fail(false);
    if (!key) return;
    try {
      const data = JSON.parse(sessionStorage.getItem(key) || 'null');
      set({
        key,
        data: data && Array.isArray(data.steps) && Array.isArray(data.history) ? data : empty,
      });
    } catch {
      fail(true);
    }
  }, [key]);
  const data = key && state.key === key ? state.data : empty;
  function save(update: Partial<Notes>) {
    const next = { ...data, ...update };
    try {
      if (!key || key !== state.key) return false;
      sessionStorage.setItem(key, JSON.stringify(next));
      fail(false);
      set({ key, data: next });
      return true;
    } catch {
      fail(true);
      return false;
    }
  }
  return { ...data, error, save, ready: !!key && state.key === key };
}
export type Notebook = ReturnType<typeof useNotes>;
