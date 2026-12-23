import { isPlaceholderProduct } from '../displayOrder';
import { decisionResult } from '../journey/decisionSummary';
import { last, type Journey } from '../journey/journey';
import { pendingWork } from '../journey/pendingWork';
import type {
  ProductizationCart,
  ProjectWorkspace,
  ProductProfile,
  PackageInstance,
} from '../types';

export const home = '/dashboard';
export const routes = {
  products: '/products',
  replies: home + '?focus=replies',
  help: home + '?focus=help',
  workspaces: home + '?focus=workspaces',
  records: home + '?focus=records',
  add: '/products/new',
};

export function hasDraft(cart?: ProductizationCart | null): cart is ProductizationCart {
  const title = cart?.title?.trim();
  const named =
    !!title &&
    !['Product Plan', 'Productization cart', cart?.productProfile?.name + ' Product Plan'].includes(
      title
    );
  return (
    !!cart &&
    cart.status === 'DRAFT' &&
    !isPlaceholderProduct(cart.productProfile) &&
    !!(named || cart.serviceItems.length || cart.talentItems.length || cart.businessGoal?.trim())
  );
}

export const goal = (journey?: Journey) =>
  journey?.id ? String(last(journey, 'goal')?.data.goal ?? '') : '';

export function nextStep(j?: Journey) {
  if (!j?.id) return '';
  const check = pendingWork(j);
  if (check) return 'To verify: ' + check.title;
  if (!j.closed && j.outstanding?.length) return 'Check the results of your recent work.';
  const recent = j.entries.at(-1);
  const outcome =
    recent && ['decision', 'apply', 'proof', 'finding'].includes(recent.kind)
      ? decisionResult(recent)
      : '';
  return j.closed ? outcome || 'Review your saved decision.' : outcome || goal(j);
}

export function linkedWork(
  product: ProductProfile,
  workspaces: ProjectWorkspace[],
  packages: PackageInstance[]
) {
  const assigned = workspaces.filter(w => w.packageInstance?.productProfile?.id === product.id);
  const attention =
    assigned.find(w => w.status === 'BLOCKED') ||
    assigned.find(w => w.status === 'MILESTONE_REVIEW');
  const active = assigned.find(w => w.status !== 'CLOSED' && w.status !== 'DELIVERED');
  const plan = packages.find(p => p.productProfile?.id === product.id);
  if (attention)
    return {
      urgent: true,
      blocked: attention.status === 'BLOCKED',
      text: (attention.status === 'BLOCKED' ? 'Blocked: ' : 'Review milestone: ') + attention.name,
    };
  return {
    urgent: false,
    blocked: false,
    text: active ? 'Workspace: ' + active.name : plan ? 'Work plan: ' + plan.name : '',
  };
}

export const stageName = (stage: string) =>
  stage ? stage.charAt(0) + stage.slice(1).toLowerCase() : 'Product';

export const pageSize = 6;
export const pageNumber = (param: string | null, total: number) =>
  Math.max(1, Math.min(Math.ceil(total / pageSize), Math.floor(Number(param)) || 1));
