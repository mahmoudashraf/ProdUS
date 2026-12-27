import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import useAuth from '@/hooks/useAuth';

import { getJson, postJson } from '../api';
import type { Note } from '../technical/reviewNotes';

export type Label = { id: string; name: string };
export type Candidate = Label & {
  photo?: string | null;
  completed: number;
  team: boolean;
  leadName: string;
  headline: string;
  skills: string;
  portfolio: string;
  experience: string;
  revision: number;
  capacity: number;
  remaining: number;
  starts: string;
  until: string;
  currency: string;
  fee: number | null;
  services: string[];
  state: string;
  curated: boolean;
  optedIn: boolean;
  ready: boolean;
  note: string | null;
};
export type Me = {
  curatedOnly: boolean;
  enrolled: boolean;
  invited: boolean;
  applications: Candidate[];
  teams: Label[];
  services: Label[];
  displayName?: string;
  headline?: string;
};
export type Panel = {
  settings: { curatedOnly: boolean; revision: number };
  applications: Candidate[];
  recent: { action: string; note?: string; at: string; subject: string }[];
};
export type Product = Label & { stack: string; workspaces: Label[] };
export type Need = {
  product: string;
  services: string[];
  outcome: string;
  proof: string;
  stack: string;
  due: string;
  budget: number | null;
  currency: string;
  finding?: string;
};
export type Match = Pick<
  Candidate,
  | 'id'
  | 'photo'
  | 'headline'
  | 'completed'
  | 'team'
  | 'name'
  | 'portfolio'
  | 'skills'
  | 'experience'
  | 'remaining'
  | 'starts'
  | 'until'
  | 'revision'
  | 'currency'
  | 'fee'
> & {
  lead: string;
  reasons: string[];
  gaps: string[];
  coverage?: { service: string; person: string; lead: boolean }[];
};
export type Place = {
  service: string;
  label: string;
  lead: boolean;
  members: { name: string; consent: string }[];
};
export type Part = { service: string; consent: string; terms: string };
export type Credit = {
  label: string;
  name: string;
  terms: string;
  agreed: boolean;
  evidence: string | null;
};
export type Work = Omit<Need, 'services'> & {
  choices?: Place[];
  roles?: Credit[];
  quotedLead?: string | null;
  team: boolean;
  created: string;
  fixService?: string | null;
  id: string;
  mine: boolean;
  name: string;
  workspace?: string;
  services: string[];
  state: string;
  scope: string;
  total: number;
  validUntil: string;
  delivery: string;
  response: string;
  revision: number;
  available: boolean;
};
export type Activity = { revision: number; action: string; recorded: string; detail?: string };
export const requestPath = (w: Pick<Work, 'id'>) =>
  '/experts?view=requests&request=' + encodeURIComponent(w.id);
export const displayDate = (value: string) =>
  new Date(value.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
export const openOffer = (c: Candidate, m: Me) =>
  c.state === 'VERIFIED' &&
  c.ready &&
  c.optedIn &&
  c.remaining > 0 &&
  c.until >= date() &&
  c.starts <= c.until &&
  (!m.curatedOnly || c.curated);
export const date = (days = 0) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
export const initialBrief = (
  product: string,
  stack: string | undefined,
  service?: string,
  note?: Note
): Need => ({
  product,
  services: service ? [service] : [],
  ...(note ? { finding: note.id } : {}),
  stack: stack?.slice(0, 300) ?? '',
  outcome: note?.source?.recommendation || note?.title || '',
  proof: note?.source?.verify ?? '',
  currency: 'USD',
  budget: null,
  due: date(21),
});
export const price = (amount: number | null, currency: string) =>
  amount === null
    ? 'Quote required'
    : new Intl.NumberFormat('en', { style: 'currency', currency, currencyDisplay: 'code' }).format(
        amount / 100
      );
export const status = (s: string) =>
  (
    ({
      SENT: 'Awaiting quote',
      TEAM_REVIEW: 'Confirming team',
      QUOTED: 'Quote ready',
      ASSIGNED: 'In delivery',
      DELIVERED: 'Evidence ready',
      ACCEPTED: 'Delivery accepted',
      CANCELLED: 'Cancelled',
      DECLINED: 'Declined',
      VERIFIED: 'Verified',
      DRAFT: 'Private draft',
      SUBMITTED: 'Under review',
      CHANGES: 'Changes requested',
      PAUSED: 'Paused',
      REVOKED: 'Revoked',
    }) as Record<string, string>
  )[s] ?? s;

export function useTalent<T>(route: string, enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['talent', user?.id, route],
    queryFn: () => getJson<T>('/talent/' + route),
    enabled: !!user && enabled,
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  });
}
export const useSave = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ path, data }: { path: string; data: object }) =>
      postJson('/talent/' + path, data),
    retry: false,
    onSuccess: async () => {
      await Promise.all(
        [
          'talent',
          'expert-teams',
          'my-teams',
          'journey',
          'workspaces',
          'public-teams',
          'public-expert-profiles',
          'public-team-profile',
          'public-expert-profile',
          'productization-cart',
          'packages',
          'shortlists',
          'teams',
          'expert-profiles',
        ].map(key => client.invalidateQueries({ queryKey: [key] }))
      );
    },
  });
};
export const findPath = (product: string, service?: string, finding?: string) =>
  '/experts?' +
  new URLSearchParams({
    product,
    ...(service ? { service } : {}),
    ...(finding ? { finding } : {}),
  });
export const notePath = (product: string, id: string) =>
  '/products/' + product + '?' + new URLSearchParams({ tab: 'findings', view: 'risks', note: id });
