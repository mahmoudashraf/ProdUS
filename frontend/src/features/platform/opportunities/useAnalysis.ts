import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import useAuth from '@/hooks/useAuth';
import { getJson, postFormData, postJson } from '../api';
import {
  buildAiOpportunityAcceptancePayload,
  defaultAiOpportunitySelection,
  emptyAiOpportunitySelection,
  type AiOpportunitySelectionState,
} from '../ownerProductAiOpportunityModel';
import {
  analysisForm,
  basis,
  goals,
  isOutdated,
  isUsable,
  proofMissing,
  route,
  type Upload,
  type Analysis,
  type Saved,
} from './model';
import type { ProductProfile, ProductAiOpportunityAcceptanceResponse } from '../types';
import { summary, useNotes } from './notes';

type Pending = {
  result: Analysis;
  basedOn: string;
  goal: string;
  selection: AiOpportunitySelectionState;
  when: string;
};
export const size = (s: AiOpportunitySelectionState) =>
  Object.values(s).reduce((n, list: string[]) => n + list.length, 0);
export function useAnalysis(product: ProductProfile) {
  const id = product.id;
  const { user } = useAuth();
  const client = useQueryClient();
  const router = useRouter();
  const notes = useNotes(id);
  const [goal, choose] = useState(goals[0]!);
  const [note, describe] = useState('');
  const [uploads, attach] = useState<Upload[]>([]);
  const [notice, announce] = useState('');
  const base = '/products/' + id;
  const load = () => getJson<Saved>(base + '/ai-opportunities');
  const saved = useQuery({ queryKey: ['product-ai-opportunities', id], queryFn: load });
  const key = ['opportunity-review', user?.id, id];
  // A single-use approval token stays in memory, never in browser storage or URLs.
  const { data: pending } = useQuery<Pending | null>({
    queryKey: key,
    queryFn: () => null,
    enabled: false,
    staleTime: Infinity,
    gcTime: 1800000,
  });
  const result = pending?.result;
  const [choice, setChoice] = useState<{ id: string; selection: AiOpportunitySelectionState }>();
  const selection =
    choice && choice.id === result?.intent.id
      ? choice.selection
      : pending?.selection || emptyAiOpportunitySelection;
  const select = (s: AiOpportunitySelectionState) => {
    if (!pending) return;
    setChoice({ id: pending.result.intent.id, selection: s });
    client.setQueryData(key, { ...pending, selection: s });
  };
  const [now, tick] = useState(Date.now);
  const expiry = Date.parse(result?.intent.expiresAt || '');
  useEffect(() => {
    if (!Number.isFinite(expiry) || expiry <= now) return;
    const timer = setTimeout(() => tick(Date.now()), Math.min(2147483647, expiry - Date.now() + 1));
    return () => clearTimeout(timer);
  }, [expiry, now]);
  const expired = !!result && isOutdated(result);
  const stale = !!pending && (!saved.data || pending.basedOn !== basis(product, saved.data));
  const missing = !!result && proofMissing(result);
  const valid = !!result && isUsable(result) && !expired && !stale && !missing;
  function navigateIfHere(view: string, url: string) {
    const q = new URLSearchParams(window.location.search);
    if (window.location.pathname === base && q.get('tab') === 'ai' && q.get('view') === view)
      router.replace(url);
  }
  const analyze = useMutation({
    mutationFn: async () => {
      if (!saved.data) throw new Error('No product');
      const basedOn = basis(product, saved.data);
      const response = await postFormData<Analysis>(
        base + '/ai-assisted/analyze',
        analysisForm(goal, note, uploads),
        { timeoutMs: 360000 }
      );
      if (!response.intent || !response.analysis || response.analysisMode !== 'AI_OPPORTUNITIES')
        throw new Error('Incomplete response');
      return {
        result: response,
        basedOn,
        goal,
        when: new Date().toISOString(),
        selection: emptyAiOpportunitySelection,
      };
    },
    onMutate: () => announce(''),
    onSuccess: next => {
      setChoice(undefined);
      client.setQueryData(key, next);
      if (isUsable(next.result)) {
        if (!notes.save({ history: [summary(next.result, goal), ...notes.history].slice(0, 10) }))
          announce('This analysis could not be added to your local history.');
        attach([]);
        describe('');
      }
      navigateIfHere('refresh', route(id, 'refresh-review'));
    },
  });
  const accept = useMutation({
    mutationFn: async () => {
      if (!valid || !pending || !result || !size(selection)) throw new Error('Invalid selection');
      const fresh = await load();
      if (
        fresh.product.id !== id ||
        basis(fresh.product, fresh) !== pending.basedOn ||
        isOutdated(result)
      ) {
        client.setQueryData(['product-ai-opportunities', id], fresh);
        throw new Error('changed');
      }
      return postJson<ProductAiOpportunityAcceptanceResponse, Record<string, unknown>>(
        base + '/ai-opportunities/accept',
        buildAiOpportunityAcceptancePayload(result, selection, fresh)
      );
    },
    onSuccess: async response => {
      setChoice(undefined);
      client.setQueryData(key, null);
      const counts = [
        [response.acceptedUseCases, 'opportunities'],
        [response.acceptedServiceRecommendations, 'service recommendations'],
        [response.acceptedScannerFocusAreas, 'checks'],
        [response.acceptedNextSteps, 'next steps'],
      ]
        .filter(([n]) => typeof n === 'number')
        .map(pair => pair.join(' '));
      announce(
        'Saved for ' +
          product.name +
          ': ' +
          counts.join(', ') +
          '. No services or workspaces were added.'
      );
      await Promise.all(
        [
          ['products'],
          ['product-ai-opportunities', id],
          ['productization-engine', id, 'diagnoses'],
          ['productization-engine', id, 'ship-confidence'],
          ['scanner-summary', id],
          ['productization-cart'],
        ].map(queryKey => client.invalidateQueries({ queryKey }))
      );
      navigateIfHere('refresh-review', route(id));
    },
  });
  const all = result ? defaultAiOpportunitySelection(result) : emptyAiOpportunitySelection;
  return {
    saved,
    notes,
    goal,
    choose,
    note,
    describe,
    uploads,
    attach,
    notice,
    pending,
    result,
    selection,
    select,
    all,
    expired,
    stale,
    missing,
    valid,
    analyze,
    accept,
  };
}
export type Review = ReturnType<typeof useAnalysis>;
