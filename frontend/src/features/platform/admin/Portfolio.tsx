import {
  IconBooks,
  IconFileText,
  IconPackages,
  IconUsers,
  IconSparkles,
  IconWorld,
} from '@tabler/icons-react';

import type {
  PackageInstance,
  ProjectWorkspace,
  RequirementIntake,
  Team,
  AIRecommendation,
} from '../types';

import { useProducts, useRecords } from './data';
import { adminLink, Records, useAdminPath } from './Records';
import { Facts, Heading, Load, Next, Missing, Row, Section, human } from './UI';

export default function Portfolio() {
  const { id, view, detail, list, get } = useAdminPath();
  const products = useProducts();
  const packages = useRecords<PackageInstance[]>('packages', '/packages');
  const requirements = useRecords<RequirementIntake[]>('requirements', '/requirements');
  const workspaces = useRecords<ProjectWorkspace[]>('workspaces', '/workspaces');
  const teams = useRecords<Team[]>('teams', '/teams');
  const events = useRecords<AIRecommendation[]>('ai-recommendations', '/ai/recommendations');
  const selected = packages.data?.find(p => p.id === id);
  const stats = (
    <Facts
      items={{
        Products: products.data?.length,
        Requirements: requirements.data?.length,
        'Service plans': packages.data?.length,
        'In delivery or review': packages.data?.filter(p =>
          ['ACTIVE_DELIVERY', 'MILESTONE_REVIEW'].includes(p.status)
        ).length,
        Workspaces: workspaces.data?.length,
        'Blocked workspaces': workspaces.data?.filter(w => w.status === 'BLOCKED').length,
      }}
    />
  );
  return (
    <Load
      sources={{ products, plans: packages, requirements, workspaces, teams, suggestions: events }}
    >
      {view === 'teams' ? (
        <>
          <Heading title="Team directory" action={<Next href="/admin/teams">Manage teams</Next>} />
          <Records
            title="Teams"
            rows={(teams.data || []).map(t => ({
              id: t.id,
              title: t.name,
              sub: t.typicalProjectSize || t.timezone,
              status: t.verificationStatus,
              icon: <IconUsers />,
              href: '/admin/teams?view=profile&team=' + encodeURIComponent(t.id),
            }))}
          />
        </>
      ) : view === 'ai' ? (
        <>
          <Heading
            title="Portfolio activity"
            action={<Next href="/admin/recommendations">AI suggestions</Next>}
          />
          {stats}
          <Records
            title="Recommendations"
            rows={(events.data || []).map(e => ({
              id: e.id,
              title: human(e.recommendationType),
              sub: e.rationale,
              status: e.fallback ? 'Fallback' : e.providerName,
              icon: <IconSparkles />,
              href: '/admin/recommendations?view=events&record=' + encodeURIComponent(e.id),
            }))}
          />
        </>
      ) : id ? (
        <>
          <Heading title={selected?.name || 'Work plan'} back={list} label="Portfolio" />
          {selected ? (
            <>
              <Facts
                items={{
                  Product: selected.productProfile?.name,
                  Summary: selected.summary,
                  Status: selected.status,
                  Workspaces: workspaces.data
                    ?.filter(w => w.packageInstance?.id === id)
                    .map(w => w.name + ' · ' + w.status)
                    .join(', '),
                }}
              />
              <Next
                href={adminLink('/admin/teams', {
                  view: 'matches',
                  planId: id,
                  from: 'plan',
                  planFilter: get('filter'),
                  planQuery: get('q'),
                  planPage: get('page'),
                })}
              >
                Compare teams
              </Next>
              <Row
                href={'/packages?planId=' + encodeURIComponent(id)}
                icon={<IconPackages />}
                title="Open service plan"
              />
            </>
          ) : (
            !packages.isLoading && <Missing />
          )}
        </>
      ) : (
        <>
          <Heading title="Portfolio" action={<Next href="/packages">Service plans</Next>} />
          <Records
            title="Work plans"
            rows={(packages.data || []).map(p => ({
              id: p.id,
              title: p.name,
              sub: p.productProfile?.name || p.summary,
              icon: <IconPackages />,
              href: detail(p.id),
              status: p.status,
            }))}
            searchable
          />
          <Section title="Product records">
            <Row
              href="/products"
              title="Products"
              meta={products.data?.length}
              icon={<IconWorld />}
            />
            <Row
              href="/owner/requirements"
              title="Requirements"
              meta={requirements.data?.length}
              icon={<IconFileText />}
            />
            <Row
              href="/catalog"
              title="Browse services"
              sub="Owner-facing catalog"
              icon={<IconBooks />}
            />
            <Row
              href="/dashboard?view=ai"
              title="Portfolio activity"
              sub="Delivery counts and recommendations"
              icon={<IconSparkles />}
            />
          </Section>
        </>
      )}
    </Load>
  );
}
