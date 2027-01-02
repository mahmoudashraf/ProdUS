import { IconChevronDown, IconCode, IconPackage, IconUsers } from '@tabler/icons-react';

import { reviewAreaLabels as areas } from '@/features/platform/review/reviewModel';

import css from './examples.module.css';

const scans = [
  [
    'Code and repository',
    'Exposed secrets, code patterns, packages, Dockerfiles, infrastructure and Kubernetes configuration.',
  ],
  [
    'Dependencies and containers',
    'Component inventory and known issues in a supplied container image.',
  ],
  ['Live app', 'Page speed, accessibility, HTTPS and baseline checks on an authorized URL.'],
  ['Uploaded evidence', 'Scan reports and results from existing CI runs.'],
  ['Deep review', 'A closer look at specific behavior in the connected repository.'],
];

const packages = [
  'Does my product really work?',
  'Get ready for customers',
  'Make my product faster',
  'Improve customer experience',
  'Protect customer data and work',
  'Simplify my codebase',
  'Prepare for production',
  'Reduce running costs',
  'Improve AI features',
  'Check checkout and payments',
];

const skills = [
  [
    'Product experience',
    [
      areas.CRITICAL_FLOW,
      areas.LIVE_FUNCTIONS,
      areas.FEATURE_GAPS,
      areas.API_CONTRACTS,
      areas.BUSINESS_RULES,
      areas.PAYMENTS,
      areas.AI_QUALITY,
    ],
  ],
  [
    'Performance',
    [
      areas.PERFORMANCE,
      areas.SQL_QUERIES,
      areas.REQUEST_LATENCY,
      areas.FRONTEND_WEIGHT,
      areas.RESOURCE_COST,
      'Team query load',
      'List scaling',
    ],
  ],
  [
    'Reliability',
    [
      areas.RELIABILITY,
      areas.DATA_INTEGRITY,
      areas.INTEGRATIONS,
      areas.ERROR_RECOVERY,
      areas.TEST_GAPS,
    ],
  ],
  [
    'Code quality',
    [areas.ARCHITECTURE, areas.MAINTAINABILITY, areas.CODE_SIZE, areas.AI_CODE_CLEANUP],
  ],
  ['Operations', [areas.ENV_CONFIG, areas.DELIVERY_PIPELINE, areas.DEVOPS, areas.OBSERVABILITY]],
] as const;

export default function ReviewCoverage() {
  return (
    <section className={css.coverage} aria-labelledby="coverage-title">
      <h3 id="coverage-title">What can I check before launch?</h3>
      <p>Available checks depend on the sources you connect and the scope you choose.</p>
      <details>
        <summary>
          <IconCode /> Scans and evidence <small>{scans.length}</small>
          <IconChevronDown />
        </summary>
        <dl>
          {scans.map(([name, copy]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{copy}</dd>
            </div>
          ))}
        </dl>
      </details>
      <details>
        <summary>
          <IconPackage /> Review packages <small>{packages.length}</small>
          <IconChevronDown />
        </summary>
        <ul>
          {packages.map(label => (
            <li key={label}>{label}</li>
          ))}
        </ul>
      </details>
      <details>
        <summary>
          <IconUsers /> Specialist review skills{' '}
          <small>{skills.reduce((total, [, items]) => total + items.length, 0)}</small>
          <IconChevronDown />
        </summary>
        <dl>
          {skills.map(([name, items]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{items.join(' · ')}</dd>
            </div>
          ))}
        </dl>
        <p>{areas.CONTROLS} are a separate inventory of evidence, not a test of effectiveness.</p>
      </details>
    </section>
  );
}
