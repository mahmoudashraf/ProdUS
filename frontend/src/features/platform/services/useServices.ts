import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';

import { getJson } from '../api';
import { useDecisions, useHomeCapabilities } from '../home/useHomeData';
import { today } from '../journey/journey';
import type { Saved } from '../opportunities/model';
import type { ServicesJourneyView } from '../ownerWorkspaceJourneyConfig';
import type { OwnerWorkspaceServicesPaneProps } from '../OwnerWorkspaceServicesPane';
import type {
  ProductDiagnosis,
  RequirementIntake,
  ProductizationCart,
  ProjectWorkspace,
  ServiceModule,
  Team,
  ExpertProfile,
  ScannerRiskSummary,
} from '../types';

import { available, serviceUrl, suggestions } from './model';

export type ServiceContext = {
  savedBrief: RequirementIntake | undefined;
  cart: ProductizationCart | undefined;
  diagnosis: ProductDiagnosis | undefined;
  spaces: ProjectWorkspace[];
  teams: Team[];
  experts: ExpertProfile[];
  notice: string;
  resetNotice: () => void;
  catalogLoading: boolean;
  catalogError: boolean;
  retryCatalog: () => void;
  peopleError: boolean;
  loadingPeople: boolean;
  converting: boolean;
  convert: () => void;
  canStart: boolean;
  name: string;
  changeName: (s: string) => void;
  addingGap: (m: ServiceModule, notes: string) => void;
};

export function useServices(props: OwnerWorkspaceServicesPaneProps) {
  const { recommend, context, plan } = props;
  const params = useSearchParams();
  const get = (key: string) => params?.get(key) || '';
  const product = recommend.product!;
  const { id } = product;
  const all = recommend.catalogModules.filter(available);
  const view = props.detailOpen ? props.view : 'recommend';
  const url = (v: ServicesJourneyView = 'recommend', data: Record<string, string> = {}) =>
    serviceUrl(id, v, data);
  const filter = { search: get('search'), category: get('category'), listPage: get('listPage') };
  const compact = Object.fromEntries(Object.entries(filter).filter(([, v]) => v));
  const source = get('source');
  const item = all.find(m => m.id === get('serviceId'));
  const detail = (m: ServiceModule, from: string = view) =>
    url('detail', { serviceId: m.id, source: from, ...compact });
  const origin = {
    ...(item ? { serviceId: item.id } : {}),
    ...(source ? { source } : {}),
    ...(get('opportunity') ? { opportunity: get('opportunity') } : {}),
    ...(get('risk') ? { risk: get('risk') } : {}),
    ...(get('show') ? { show: get('show') } : {}),
    ...(get('returnTo') ? { returnTo: get('returnTo') } : {}),
    ...(get('fromRun') ? { fromRun: get('fromRun') } : {}),
    ...(get('riskPage') ? { riskPage: get('riskPage') } : {}),
    ...compact,
  };
  const current = useQuery({
    queryKey: ['scanner-current-risks', id],
    retry: false,
    queryFn: async () => {
      const result = await getJson<ScannerRiskSummary>(
        '/scanner/products/' + id + '/risks/current'
      );
      if (result?.productProfileId !== id || !Array.isArray(result.groups))
        throw Error('Current findings unavailable');
      return result;
    },
  });
  const ai = useQuery({
    queryKey: ['product-ai-opportunities', id],
    queryFn: () => getJson<Saved>('/products/' + id + '/ai-opportunities'),
    retry: false,
  });
  const caps = useHomeCapabilities();
  const { decisions, queries } = useDecisions([id], !!caps.data?.enabled);
  const journey = decisions[0];
  const help = !!journey?.flags.help && !journey.closed;
  const other =
    context.cart?.productProfile && context.cart.productProfile.id !== id
      ? context.cart.productProfile
      : undefined;
  const cart = !other && context.cart?.status === 'DRAFT' ? context.cart : undefined;
  const risks = current.isError ? [] : current.data?.groups.flatMap(g => g.risks || []) || [];
  const matches = suggestions(
    id,
    all,
    risks,
    ai.isError ? undefined : ai.data,
    context.diagnosis,
    cart,
    product.businessStage
  );
  const saved = cart?.serviceItems || [];
  const picks = matches.filter(row => !saved.some(i => i.serviceModule.id === row.service.id));
  const requested = plan.selectedProductRequirements;
  const offers = journey?.offers || [];
  const pending =
    journey?.briefs?.filter(
      b =>
        b.state === 'replied' ||
        (b.state === 'quoted' && b.quote && b.quote.valid >= today() && b.quote.due >= today())
    ).length || 0;
  const quotes = props.team.productProposals.filter(p => p.status === 'SUBMITTED').length + pending;
  const problem = current.isError || ai.isError;
  const loading = context.catalogLoading || current.isLoading || ai.isLoading;
  const retry = () => {
    if (current.isError) void current.refetch();
    if (ai.isError) void ai.refetch();
  };
  return {
    ...props,
    view,
    product,
    id,
    url,
    get,
    compact,
    origin,
    filter,
    source,
    item,
    all,
    detail,
    other,
    cart,
    risks,
    picks,
    matches,
    saved,
    requested,
    help,
    offers,
    quotes,
    journey,
    problem,
    loading,
    retry,
    helpError: caps.isError || queries[0]?.isError,
  };
}
export type Flow = ReturnType<typeof useServices>;
