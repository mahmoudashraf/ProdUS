'use client';
import { Alert } from '@mui/material';
import {
  IconBooks,
  IconFolder,
  IconHistory,
  IconLayersIntersect,
  IconChecklist,
  IconRobot,
  IconFileDescription,
} from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { CatalogRecord } from './admin/CatalogRecord';
import { useRecords } from './admin/data';
import { Records, useAdminPath } from './admin/Records';
import { Heading, Row, Load, Next } from './admin/UI';
import { AdminCatalogCreateCategoryPanel } from './AdminCatalogDetailPanels';
import { type CategoryPayload } from './adminCatalogModel';
import { postJson } from './api';
import type {
  AuditEvent,
  ServiceCategory,
  ServiceModule,
  PackageTemplate,
  CatalogRule,
  CatalogTemplateDefinition,
  AICapabilityConfig,
} from './types';

const empty: CategoryPayload = { name: '', slug: '', description: '', sortOrder: 0, active: true };
const names: Record<string, string> = {
  categories: 'Categories',
  services: 'Services',
  templates: 'Package templates',
  rules: 'Matching rules',
  ai: 'AI capabilities',
  definitions: 'Template definitions',
  audit: 'Audit history',
  new: 'New category',
};
const status = (active: boolean) => (active ? 'Active' : 'Inactive');
export default function AdminCatalogPage() {
  const { view, id, detail, list, router, get } = useAdminPath();
  const categories = useRecords<ServiceCategory[]>('catalog-categories', '/catalog/categories');
  const services = useRecords<ServiceModule[]>(
    'catalog-modules-admin',
    '/catalog/modules?visibleOnly=false'
  );
  const templates = useRecords<PackageTemplate[]>(
    'catalog-package-templates',
    '/catalog/package-templates'
  );
  const rules = useRecords<CatalogRule[]>('catalog-rules', '/catalog/rules');
  const definitions = useRecords<CatalogTemplateDefinition[]>(
    'catalog-template-definitions',
    '/catalog/template-definitions'
  );
  const ai = useRecords<AICapabilityConfig[]>(
    'catalog-ai-capabilities',
    '/catalog/ai-capabilities'
  );
  const audit = useRecords<AuditEvent[]>('admin-audit-events', '/admin/audit-events');
  const client = useQueryClient();
  const [form, setForm] = useState(empty);
  const create = useMutation({
    mutationFn: () => postJson<ServiceCategory, CategoryPayload>('/admin/catalog/categories', form),
    onSuccess: async c => {
      setForm(empty);
      await client.invalidateQueries({ queryKey: ['catalog-categories'] });
      router.replace('/admin/catalog?view=categories&record=' + encodeURIComponent(c.id));
    },
  });
  const groups = [
    {
      key: 'services',
      icon: <IconBooks />,
      rows: (services.data || []).map(s => ({
        id: s.id,
        title: s.name,
        sub: s.category?.name,
        search: [s.stableCode, s.slug, s.description].join(' '),
        status: !s.active ? 'Inactive' : s.visible ? 'Visible' : 'Hidden',
      })),
    },
    {
      key: 'categories',
      icon: <IconFolder />,
      rows: (categories.data || []).map(c => ({
        id: c.id,
        title: c.name,
        sub: c.description,
        status: status(c.active),
      })),
    },
    {
      key: 'templates',
      icon: <IconLayersIntersect />,
      rows: (templates.data || []).map(t => ({
        id: t.id,
        title: t.name,
        sub: t.description,
        status: status(t.active),
      })),
    },
    {
      key: 'rules',
      icon: <IconChecklist />,
      rows: (rules.data || []).map(r => ({
        id: r.id,
        title: r.recommendedModule?.name || r.slug,
        sub: r.message || r.ruleType,
        status: r.severity,
        search: r.triggerKey,
      })),
    },
    {
      key: 'ai',
      icon: <IconRobot />,
      rows: (ai.data || []).map(a => ({
        id: a.id,
        title: a.name,
        sub: a.capabilityType,
        status: a.enabled ? 'Enabled' : 'Disabled',
      })),
    },
    {
      key: 'definitions',
      icon: <IconFileDescription />,
      rows: (definitions.data || []).map(d => ({
        id: d.id,
        title: d.name,
        sub: d.templateType,
        status: status(d.active),
      })),
    },
    {
      key: 'audit',
      icon: <IconHistory />,
      rows: (audit.data || []).map(e => ({
        id: e.id,
        title: e.action,
        sub: e.entityType + ' · ' + (e.actorEmail || 'Unknown actor'),
        status: e.riskLevel,
      })),
    },
  ];
  const group = groups.find(g => g.key === view);
  const fromExample = get('example');
  const sectionName = group || view === 'new' ? names[view] : undefined;
  const back = !sectionName
    ? '/dashboard'
    : id
      ? list
      : fromExample
        ? '/admin/diagnosis-quality?view=results&record=' + encodeURIComponent(fromExample)
        : view === 'new'
          ? '/admin/catalog?view=categories'
          : '/admin/catalog';
  const sources = { categories, services, templates, rules, definitions, ai, audit };
  return (
    <Load sources={sources}>
      <Heading
        title={sectionName || 'Service catalog'}
        back={back}
        label={
          !sectionName
            ? 'Overview'
            : id
              ? sectionName
              : fromExample
                ? 'example result'
                : view === 'new'
                  ? 'Categories'
                  : 'Service catalog'
        }
        action={view === 'categories' && !id ? <Next href="?view=new">New category</Next> : null}
      />
      {view === 'new' ? (
        <>
          {create.error && (
            <Alert severity="error">
              Category creation failed. Check the name and slug, then try again.
            </Alert>
          )}
          <AdminCatalogCreateCategoryPanel
            form={form}
            onChange={setForm}
            isCreating={create.isPending}
            onSubmit={e => {
              e.preventDefault();
              if (!create.isPending) create.mutate();
            }}
          />
        </>
      ) : group ? (
        id ? (
          <CatalogRecord
            view={view}
            id={id}
            categories={categories.data || []}
            services={services.data || []}
            rules={rules.data || []}
            templates={templates.data || []}
            definitions={definitions.data || []}
            ai={ai.data || []}
            audit={audit.data || []}
            loading={Object.values(sources).some(q => q.isLoading)}
          />
        ) : (
          <Records
            key={view}
            searchable
            title={view === 'audit' ? 'Events' : 'Records'}
            filterLabel={view === 'audit' ? 'Risk' : view === 'rules' ? 'Severity' : 'Status'}
            rows={group.rows.map(r => ({ ...r, href: detail(r.id), icon: group.icon }))}
          />
        )
      ) : (
        groups.map(g => (
          <Row
            key={g.key}
            title={names[g.key]}
            href={'?view=' + g.key}
            icon={g.icon}
            meta={g.rows.length + ' ' + (g.rows.length === 1 ? 'record' : 'records')}
          />
        ))
      )}
    </Load>
  );
}
