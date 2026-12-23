import { Alert, Box, Button, IconButton, Stack, TextField, Typography } from '@mui/material';
import { IconTrash, IconUsers, IconBriefcase, IconClipboardText } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import useAuth from '@/hooks/useAuth';

import OwnerProductCreationPanel from '../OwnerProductCreationPanel';
import OwnerServiceBriefIntakePanel from '../OwnerServiceBriefIntakePanel';
import OwnerServicePlanDetailPanel from '../OwnerServicePlanDetailPanel';
import { Next, ReviewPage, Row, Split } from '../technical/ReviewLayout';

import { fromDetail } from './Detail';
import { terms, pages, briefKey } from './model';
import { contact } from './People';
import { DraftWarning, Pager } from './ServiceList';
import type { Flow } from './useServices';

export function Draft({ f }: { f: Flow }) {
  const { context: c, cart, team, product, recommend: r, url } = f;
  const [confirm, set] = useState(false);
  const readiness = cart?.startReadiness;
  const talent = cart?.talentItems || [];
  const lines = [
    ...f.saved.map(line => ({
      id: line.id,
      label: line.serviceModule.name,
      sub: terms(line.serviceModule),
      href: f.detail(line.serviceModule),
      remove: () => r.onRemoveService(line.id),
      busy: r.isRemovingService,
    })),
    ...talent.map(line => ({
      id: line.id,
      label: line.team?.name || line.expertProfile?.displayName || 'Saved person',
      sub: line.team ? 'Delivery team' : 'Specialist',
      href: url('profile', {
        member: line.team ? 't:' + line.team.id : 'e:' + line.expertProfile?.id,
        source: 'draft',
      }),
      remove: () => team.onRemoveTalent(line.id),
      busy: team.isRemovingTalent,
    })),
  ];
  const page = pages(lines, f.get('page'));
  return (
    <ReviewPage parent={url()} back="Services" title="Draft work" sub={product.name}>
      <DraftWarning f={f} />
      {f.other ? (
        <Next href="/dashboard">Go to Home</Next>
      ) : !cart ? (
        <Alert severity="info">
          No editable draft is available. <Link href="/owner/project-cart">Review saved work</Link>
        </Alert>
      ) : (
        <Split
          aside={
            <>
              <Typography variant="h4">Start delivery</Typography>
              <Typography>
                {readiness?.summary || 'Create a workspace from the services in this draft.'}
              </Typography>
              {readiness?.gaps?.map((gap, i) => (
                <Box key={i}>
                  <Typography fontWeight={600}>{gap.title}</Typography>
                  <Typography>{gap.description}</Typography>
                  {gap.serviceModule && !r.cartServiceIds.has(gap.serviceModule.id) && (
                    <Button
                      disabled={r.isAddingService}
                      onClick={() => c.addingGap(gap.serviceModule!, gap.description || gap.title)}
                    >
                      Add {gap.serviceModule.name}
                    </Button>
                  )}
                </Box>
              ))}
              {c.canStart && !!f.saved.length && (
                <>
                  <TextField
                    label="Workspace name"
                    value={c.name}
                    placeholder={product.name + ' product workspace'}
                    onChange={e => c.changeName(e.target.value)}
                  />
                  {confirm ? (
                    <>
                      <Alert severity="info">
                        Create a new workspace for {product.name} with {lines.length}{' '}
                        {lines.length === 1 ? 'selection' : 'selections'} from this draft?
                      </Alert>
                      <Button
                        disabled={c.converting}
                        variant="contained"
                        onClick={() => {
                          set(false);
                          c.convert();
                        }}
                      >
                        Confirm workspace
                      </Button>
                      <Button onClick={() => set(false)}>Cancel</Button>
                    </>
                  ) : (
                    <Button variant="contained" disabled={c.converting} onClick={() => set(true)}>
                      Create workspace
                    </Button>
                  )}
                </>
              )}
              <Button component={Link} href="/owner/project-cart">
                Edit draft and review requirements
              </Button>
              <Button component={Link} href={url('plan')}>
                View service plans
              </Button>
            </>
          }
        >
          {lines.length ? (
            <>
              <Typography variant="h4">Saved, not yet assigned</Typography>
              <Box>
                {page.items.map(line => (
                  <Stack key={line.id} direction="row" alignItems="center" gap={0.75}>
                    <Box flex={1} minWidth={0}>
                      <Row
                        href={line.href}
                        title={line.label}
                        hint={line.sub}
                        icon={<IconClipboardText size={18} />}
                      />
                    </Box>
                    <IconButton
                      aria-label={'Remove ' + line.label}
                      disabled={line.busy || c.converting}
                      onClick={line.remove}
                    >
                      <IconTrash size={18} />
                    </IconButton>
                  </Stack>
                ))}
              </Box>
              <Pager {...page} href={n => url('draft', { page: n })} />
            </>
          ) : (
            <Typography>Nothing saved yet.</Typography>
          )}
          <Stack direction="row" flexWrap="wrap" gap={1}>
            <Button variant="outlined" component={Link} href={url('browse')}>
              Browse services
            </Button>
            <Button component={Link} href={url('team')}>
              Find people
            </Button>
          </Stack>
        </Split>
      )}
    </ReviewPage>
  );
}
function PrepareQuote({
  f,
  goal,
  serviceId,
}: {
  f: Flow;
  goal: string;
  serviceId?: string | null | undefined;
}) {
  const router = useRouter();
  const { user } = useAuth();
  const client = useQueryClient();
  return (
    <Button
      variant="outlined"
      disabled={!user}
      onClick={() => {
        if (!user) return;
        const dest = new URL(contact(f), window.location.origin);
        if (serviceId) dest.searchParams.set('serviceId', serviceId);
        else dest.searchParams.delete('serviceId');
        if (goal.trim()) {
          // Pass the private text in memory, never as part of the shareable URL.
          const ref = crypto.randomUUID();
          client.setQueryData(briefKey(user.id, f.id, ref), goal.trim());
          dest.searchParams.set('briefRef', ref);
        }
        router.push(dest.pathname + dest.search);
      }}
    >
      Prepare a quote request
    </Button>
  );
}
export function Brief({ f }: { f: Flow }) {
  const { plan: p, url } = f;
  const [previous] = useState(f.context.savedBrief?.id);
  const saved =
    f.context.savedBrief?.id !== previous && f.context.savedBrief?.productProfile?.id === f.id
      ? f.context.savedBrief
      : undefined;
  return (
    <ReviewPage {...fromDetail(f)} title="Request a service" sub={f.product.name}>
      <Split
        aside={
          <>
            <Typography variant="h4">Prefer to talk it through?</Typography>
            <Typography color="text.secondary">
              Ask a specialist for an estimate. You’ll review the brief before they see it.
            </Typography>
            {f.help ? (
              <PrepareQuote
                f={f}
                goal={saved?.businessGoal || p.requirementFormValues.businessGoal}
                serviceId={
                  saved
                    ? saved.requestedServiceModule?.id
                    : p.requirementFormValues.requestedServiceModuleId
                }
              />
            ) : (
              <Next href={url('team', f.origin)}>Browse people</Next>
            )}
            <Row icon={<IconBriefcase size={18} />} href={url('plan')} title="Service plans" />
          </>
        }
      >
        <OwnerServiceBriefIntakePanel
          selectedProduct={p.selectedProduct}
          savedBrief={saved}
          values={p.requirementFormValues}
          requirements={p.selectedProductRequirements}
          catalogModules={f.all}
          isCreatingRequirement={p.isCreatingRequirement}
          isBuildingPackage={p.isBuildingPackage}
          onValueChange={p.onRequirementValueChange}
          onSubmit={p.onSubmitRequirement}
          onBuildPackage={p.onBuildPackage}
          initialService={f.item?.id}
        />
      </Split>
    </ReviewPage>
  );
}
export function Plans({ f }: { f: Flow }) {
  const { plan: p, url } = f;
  return (
    <ReviewPage parent={url()} back="Services" title="Service plans" sub={f.product.name}>
      <Split
        aside={
          <>
            <Next href={url('request', { source: 'plan' })}>Request a service</Next>
            <Row
              href={url('draft')}
              icon={<IconClipboardText size={20} />}
              title="Draft work"
              hint="Edit selected services and people"
            />
            <Row href={url('team')} icon={<IconUsers size={20} />} title="Specialists and teams" />
            <Row
              href="/packages"
              icon={<IconBriefcase size={20} />}
              title="All service plans"
              hint="Milestones, scope and costs"
            />
            <Button component={Link} href="/owner/requirements">
              All requirements
            </Button>
          </>
        }
      >
        {p.showProductCreation && (
          <OwnerProductCreationPanel
            values={p.productFormValues}
            isCreating={p.isCreatingProduct}
            onValueChange={p.onProductValueChange}
            onSubmit={p.onSubmitProduct}
          />
        )}
        {p.selectedPackage ? (
          <OwnerServicePlanDetailPanel {...p} />
        ) : (
          <Typography>
            No service plan yet. Save a brief or select individual services for your draft.
          </Typography>
        )}
        <Typography variant="h4">Saved briefs</Typography>
        {!f.requested.length && (
          <Typography color="text.secondary">No saved briefs for this product.</Typography>
        )}
        {f.requested.map(r => (
          <Stack key={r.id} spacing={0.6} borderTop={1} borderColor="divider" pt={1}>
            <Typography fontWeight={600}>
              {r.requestedServiceModule?.name || 'Custom work'}
            </Typography>
            <Typography>{r.businessGoal}</Typography>
            {f.help && (
              <PrepareQuote f={f} goal={r.businessGoal} serviceId={r.requestedServiceModule?.id} />
            )}
            <Button
              disabled={p.isBuildingPackage}
              onClick={() => p.onBuildPackage(r.id)}
              sx={{ alignSelf: 'flex-start' }}
            >
              Create plan
            </Button>
          </Stack>
        ))}
      </Split>
    </ReviewPage>
  );
}
