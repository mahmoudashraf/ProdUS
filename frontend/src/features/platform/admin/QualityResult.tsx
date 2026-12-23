import { IconBooks } from '@tabler/icons-react';

import type { DiagnosisQualityFixtureResult } from '../types';

import { Facts, More, Note, Section, Row, toneFor } from './UI';

export function Result({ result: r }: { result: DiagnosisQualityFixtureResult }) {
  return (
    <>
      <Note
        title={r.name}
        status={r.status + ' · ' + r.overallScore + '%'}
        tone={toneFor(r.status)}
      >
        {r.generatedDiagnosis}
      </Note>
      <Facts
        items={{
          Source: r.sourceApp,
          Type: r.prototypeType,
          'Expected services': r.expectedServiceCodes.join(', ') || 'None',
          'Suggested services': r.actualServiceCodes.join(', ') || 'None',
          'Matching services': r.matchedServiceCodes.join(', ') || 'None',
          'Missing from catalog': r.unresolvedCatalogCodes.join(', '),
          'Expected areas': r.expectedReadinessAreas.join(', '),
          'Reported areas': r.actualReadinessAreas.join(', '),
          'Generic statements': r.genericIssues.join('; '),
          'Reviewer notes': r.reviewerNotes,
        }}
      />
      <More title="Score breakdown">
        <Facts
          items={{
            Category: r.categoryScore,
            'Service mapping': r.serviceMappingScore,
            Catalog: r.catalogResolutionScore,
            Specificity: r.specificityScore,
            'Avoids generic advice': r.nonGenericScore,
            'Poor examples': r.badExampleScore,
          }}
        />
      </More>
      <Section title="Finding matches">
        {r.findings.map(f => (
          <More
            key={f.sourceTool + ':' + f.title}
            title={
              f.title +
              (f.serviceMatched && f.categoryMatched && f.catalogResolved
                ? ' · Matched'
                : ' · Review')
            }
          >
            <Facts
              items={{
                Source: f.sourceTool,
                Severity: f.severity,
                'Expected category': f.expectedCategory,
                'Actual category': f.actualCategory,
                'Expected service': f.expectedServiceCode,
                'Actual service': f.actualServiceCode || 'Unmapped',
                Resolved: f.catalogResolved,
                Service: f.resolvedServiceName,
                Area: f.actualReadinessArea,
                'Business risk': f.businessRisk,
                Evidence: f.evidenceRequired,
                Reason: f.mappingReason,
                Confidence: f.mappingConfidence,
              }}
            />
          </More>
        ))}
      </Section>
      {r.badDiagnosisExamples.length > 0 && (
        <More title="Poor diagnosis examples">
          {r.badDiagnosisExamples.map(b => (
            <Facts
              key={b.text}
              items={{ Text: b.text, Detected: b.caught, Issues: b.issues.join('; ') }}
            />
          ))}
        </More>
      )}
      <Section title="Check the catalog">
        {Array.from(new Set([...r.expectedServiceCodes, ...r.actualServiceCodes])).map(code => (
          <Row
            key={code}
            icon={<IconBooks />}
            title={code}
            sub="Find service"
            href={
              '/admin/catalog?view=services&example=' +
              encodeURIComponent(r.fixtureId) +
              '&q=' +
              encodeURIComponent(code)
            }
          />
        ))}
      </Section>
    </>
  );
}
