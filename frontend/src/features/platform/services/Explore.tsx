import {
  Alert,
  Box,
  Button,
  LinearProgress,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  IconArrowRight,
  IconBriefcase,
  IconBulb,
  IconClipboardList,
  IconMail,
  IconUsers,
  IconFolders,
  IconSparkles,
  IconReportSearch,
  IconPlus,
} from '@tabler/icons-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { Focus, Next, ReviewPage, Row, Split } from '../technical/ReviewLayout';

import { outcome, pages, searchCatalog } from './model';
import { CatalogError, Estimate, Pager, Search, ServiceRow } from './ServiceList';
import type { Flow } from './useServices';

export function YourWork({ f }: { f: Flow }) {
  const { url, quotes, requested, context, cart, other } = f;
  const first = context.spaces[0];
  return (
    <>
      <Typography variant="h4">Your work</Typography>
      <Box>
        <Row
          icon={<IconClipboardList size={20} />}
          href={url('draft')}
          title="Draft work"
          hint={
            other
              ? 'Linked to ' + other.name
              : cart
                ? f.saved.length || cart.talentItems.length
                  ? [
                      ...f.saved.map(i => i.serviceModule.name),
                      ...cart.talentItems.map(i => i.team?.name || i.expertProfile?.displayName),
                    ]
                      .slice(0, 2)
                      .join(' · ') +
                    (f.saved.length + cart.talentItems.length > 2 ? ' and more' : '')
                  : 'No services saved yet'
                : 'Draft unavailable'
          }
        />
        {first && (
          <Row
            icon={<IconFolders size={20} />}
            href={
              '/products/' +
              f.id +
              '?tab=workspaces' +
              (context.spaces.length === 1 ? '&workspace=' + encodeURIComponent(first.id) : '')
            }
            title={context.spaces.length === 1 ? first.name : 'Active workspaces'}
            hint={
              context.spaces.length === 1
                ? 'Open workspace'
                : context.spaces.length + ' in progress'
            }
          />
        )}
        <Row
          icon={<IconMail size={20} />}
          href={url('quotes')}
          title="Requests & quotes"
          hint={quotes ? quotes + ' to review' : 'See requests and replies'}
        />
        <Row
          icon={<IconBriefcase size={20} />}
          href={url('plan')}
          title="Service plans"
          hint={
            f.plan.selectedPackage?.name ||
            (requested.length === 1
              ? '1 saved brief'
              : requested.length
                ? requested.length + ' saved briefs'
                : 'Plan the work from a brief')
          }
        />
      </Box>
      <Typography variant="h4">Need a person first?</Typography>
      <Typography color="text.secondary">
        Compare specialists and teams, or ask for advice before choosing a service.
      </Typography>
      <Button
        component={Link}
        href={url('team')}
        variant="outlined"
        endIcon={<IconUsers size={18} />}
        sx={{ minHeight: 44 }}
      >
        Browse people
      </Button>
    </>
  );
}
function Suggestions({ f }: { f: Flow }) {
  const first = f.picks[0],
    reason = first?.reasons[0];
  if (!first || !reason)
    return (
      <Focus
        title="What would you like help with?"
        kicker={
          <>
            <IconBulb size={18} />
            No review required
          </>
        }
      >
        <Typography>
          Describe the result you need, even if you don’t know which service to choose.
        </Typography>
        <Next href={f.url('request')}>Request a custom service</Next>
      </Focus>
    );
  const m = first.service;
  return (
    <>
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        gap={1}
        flexWrap="wrap"
      >
        <Typography variant="h4">Recommended for you</Typography>
        {f.picks.length > 3 && (
          <Button component={Link} href={f.url('suggested')}>
            See all {f.picks.length}
          </Button>
        )}
      </Stack>
      <Focus
        title={m.name}
        kicker={
          <>
            <IconReportSearch size={18} />
            {reason.source}
          </>
        }
      >
        <Typography fontWeight={550}>{reason.why}</Typography>
        {outcome(m) && outcome(m) !== reason.why && (
          <Typography color="text.secondary">{outcome(m)}</Typography>
        )}
        <Estimate item={m} />
        {m.suggestedTeamRoles && <Typography variant="body2">{m.suggestedTeamRoles}</Typography>}
        <Stack direction="row" gap={1} flexWrap="wrap">
          <Next href={f.detail(m)}>View service</Next>
          <Button component={Link} href={reason.href} color="inherit">
            See why
          </Button>
        </Stack>
      </Focus>
      <Box>
        {f.picks.slice(1, 3).map(p => (
          <ServiceRow
            key={p.service.id}
            f={f}
            m={p.service}
            reason={p.reasons[0]?.source + ' · ' + p.reasons[0]?.why}
          />
        ))}
      </Box>
    </>
  );
}
export function Explore({ f }: { f: Flow }) {
  const { url, view } = f;
  const router = useRouter();
  if (view === 'saved')
    return (
      <ReviewPage title={f.product.name} parent={url()} back="Services">
        <YourWork f={f} />
      </ReviewPage>
    );
  if (view === 'recommend')
    return (
      <ReviewPage
        title="Services"
        parent={'/products/' + f.id}
        back="Product Details"
        action={
          <Button
            sx={{ display: { md: 'none' }, minHeight: 40 }}
            component={Link}
            href={url('saved')}
            startIcon={<IconFolders size={17} />}
          >
            Your work{f.quotes ? ' · ' + f.quotes : ''}
          </Button>
        }
      >
        <Split
          aside={
            <Box sx={{ display: { xs: 'none', md: 'block' } }}>
              <Stack spacing={1.4}>
                <YourWork f={f} />
              </Stack>
            </Box>
          }
        >
          <Search f={f} />
          <Stack direction="row" flexWrap="wrap" gap={1} justifyContent="space-between">
            {f.picks.length > 0 && (
              <Button component={Link} href={url('request')} startIcon={<IconPlus size={17} />}>
                Request a custom service
              </Button>
            )}
            <Button
              component={Link}
              href={url('team')}
              color="inherit"
              sx={{ display: { md: 'none' } }}
            >
              Browse people
            </Button>
            <Button
              component={Link}
              href={url('advice')}
              sx={{ display: { xs: 'none', md: 'inline-flex' } }}
              color="inherit"
              startIcon={<IconSparkles size={17} />}
            >
              Ask LoomAI
            </Button>
          </Stack>
          <CatalogError f={f} />
          {f.problem && (
            <Alert severity="warning" action={<Button onClick={f.retry}>Retry</Button>}>
              Some review information is unavailable. Suggestions may be incomplete.
            </Alert>
          )}
          {f.loading ? <LinearProgress aria-label="Loading suggestions" /> : <Suggestions f={f} />}
          <Button
            component={Link}
            href={url('advice')}
            sx={{ display: { md: 'none' } }}
            color="inherit"
            startIcon={<IconSparkles size={17} />}
          >
            Ask LoomAI about fit
          </Button>
          {!f.picks.length && !f.loading && f.all.length > 0 && (
            <>
              <Typography variant="h4">Explore services</Typography>
              <Box>
                {f.all.slice(0, 3).map(m => (
                  <ServiceRow key={m.id} f={f} m={m} />
                ))}
              </Box>
            </>
          )}
        </Split>
      </ReviewPage>
    );
  const { search, category, listPage } = f.filter;
  const suggested = view === 'suggested';
  const results = suggested ? f.picks.map(p => p.service) : searchCatalog(f.all, search, category);
  const categories = new Map(
    f.all.map(m => [m.category?.id || 'other', m.category?.name || 'Other'])
  );
  const page = pages(results, listPage);
  return (
    <ReviewPage
      title={suggested ? 'Recommended services' : 'Browse services'}
      parent={url()}
      back="Services"
      sub={f.product.name}
    >
      {!suggested && (
        <Stack gap={1.5} direction={{ xs: 'column', lg: 'row' }}>
          <Box flex={1}>
            <Search f={f} />
          </Box>
          <TextField
            select
            size="small"
            label="Category"
            value={categories.has(category) ? category : ''}
            sx={{ minWidth: 165, maxWidth: { lg: 290 }, '& .MuiSelect-select': { minHeight: 26 } }}
            onChange={e => router.push(url('browse', { search, category: e.target.value }))}
          >
            <MenuItem value="">All categories</MenuItem>
            {Array.from(categories, ([id, label]) => (
              <MenuItem key={id} value={id}>
                {label}
              </MenuItem>
            ))}
          </TextField>
        </Stack>
      )}
      <Split
        aside={
          <>
            <Typography variant="h4">Need something different?</Typography>
            <Button
              component={Link}
              href={url('request', { source: view, ...f.compact })}
              variant="outlined"
            >
              Request a custom service
            </Button>
            <Row
              icon={<IconFolders size={18} />}
              href={'/catalog?productId=' + encodeURIComponent(f.id) + '&view=templates'}
              title="Service packages"
              hint="Compare bundles and templates"
            />
            <Row
              icon={<IconSparkles size={18} />}
              href={url('advice', { source: view, ...f.compact })}
              title="Ask LoomAI about fit"
            />
            <Button component={Link} href={url('draft')} endIcon={<IconArrowRight size={18} />}>
              Review draft work
            </Button>
          </>
        }
      >
        <CatalogError f={f} />
        {f.loading ? (
          <LinearProgress aria-label="Loading services" />
        ) : !results.length ? (
          <Stack gap={1}>
            <Typography variant="h4">
              {suggested ? 'No suggestions yet' : 'No matching services'}
            </Typography>
            <Next href={url('browse')}>{suggested ? 'Browse services' : 'Clear filters'}</Next>
          </Stack>
        ) : (
          <>
            <Typography color="text.secondary">
              {results.length === 1 ? '1 service' : results.length + ' services'}
            </Typography>
            <Box>
              {page.items.map(m => (
                <ServiceRow
                  key={m.id}
                  f={f}
                  m={m}
                  reason={
                    suggested
                      ? f.picks.find(p => p.service.id === m.id)?.reasons[0]?.why
                      : undefined
                  }
                />
              ))}
            </Box>
            <Pager {...page} href={n => url(view, { ...f.compact, listPage: n })} />
          </>
        )}
      </Split>
    </ReviewPage>
  );
}
