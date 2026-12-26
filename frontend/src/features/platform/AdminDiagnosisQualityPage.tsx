'use client';
import { Alert, Button, Stack, Box, Checkbox, FormControlLabel, Typography } from '@mui/material';
import { IconListCheck, IconPlayerPlay } from '@tabler/icons-react';
import { useMutation, useQueryClient, useQuery, skipToken } from '@tanstack/react-query';
import { useState } from 'react';

import useAuth from '@/hooks/useAuth';

import { useRecords } from './admin/data';
import { Result } from './admin/QualityResult';
import { useAdminPath, Records } from './admin/Records';
import {
  Heading,
  Load,
  Facts,
  More,
  Note,
  Section,
  Next,
  Missing,
  date,
  toneFor,
} from './admin/UI';
import { postJson } from './api';
import type { DiagnosisQualityFixture, DiagnosisQualityRun } from './types';

const path = '/admin/diagnosis-quality';
export default function AdminDiagnosisQualityPage() {
  const { user } = useAuth();
  const client = useQueryClient();
  const { view, id, detail, list, router } = useAdminPath();
  const [selection, select] = useState<string[]>([]);
  const [bad, setBad] = useState(true);
  const fixtures = useRecords<DiagnosisQualityFixture[]>(
    'diagnosis-quality-fixtures',
    '/productization-engine/diagnosis-quality/fixtures'
  );
  const key = ['admin-quality-result', user?.id];
  const { data: latest } = useQuery<DiagnosisQualityRun>({ queryKey: key, queryFn: skipToken });
  const run = useMutation({
    mutationFn: () =>
      postJson<DiagnosisQualityRun, object>('/productization-engine/diagnosis-quality/run', {
        ...(selection.length ? { fixtureIds: selection } : {}),
        includeBadExamples: bad,
      }),
    onSuccess: result => {
      client.setQueryData(key, result);
      router.push(path + '?view=results');
    },
  });
  const examples = fixtures.data || [];
  const result = latest?.fixtures.find(r => r.fixtureId === id);
  const results = view === 'results';
  const order = { FAIL: 0, WARN: 1, PASS: 2 };
  return (
    <Load sources={{ examples: fixtures }}>
      <Heading
        title={results ? (id ? 'Example result' : 'Quality results') : 'Diagnosis quality'}
        back={results ? (id ? list : path) : '/dashboard'}
        label={results ? (id ? 'Quality results' : 'Diagnosis quality') : 'Overview'}
        sub={
          !results
            ? 'Check how internal examples map to services. No founder records, live scanners or AI calls are involved.'
            : undefined
        }
      />
      {results ? (
        !latest ? (
          <Alert severity="info">
            These results are no longer in this session. Run the examples again.
          </Alert>
        ) : id ? (
          result ? (
            <Result result={result} />
          ) : (
            <Missing />
          )
        ) : (
          <>
            <Note
              title={
                latest.passCount +
                ' passed, ' +
                latest.warnCount +
                ' warnings, ' +
                latest.failCount +
                ' failed'
              }
              status={latest.status}
              tone={toneFor(latest.status)}
            >
              {date(latest.generatedAt)} · {latest.fixtureCount} examples · This session only
            </Note>
            <Records
              title="Examples"
              rows={[...latest.fixtures]
                .sort(
                  (a, b) => order[a.status] - order[b.status] || a.overallScore - b.overallScore
                )
                .map(r => ({
                  id: r.fixtureId,
                  title: r.name,
                  sub: r.sourceApp + ' · ' + r.prototypeType,
                  status: r.status,
                  icon: <IconListCheck />,
                  meta: r.overallScore + '%',
                  href: detail(r.fixtureId),
                }))}
            />
            <Facts
              items={{
                'Average score': latest.averageScore + '%',
                'Service matches':
                  latest.totalMatchedServices + ' / ' + latest.totalExpectedServices,
                'Unresolved codes': latest.unresolvedCatalogCodeCount,
              }}
            />
            {latest.nextActions.length > 0 && (
              <Section title="Next steps">
                <ul>
                  {latest.nextActions.map(n => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              </Section>
            )}
          </>
        )
      ) : (
        <>
          {run.error && (
            <Alert severity="error">
              The quality check failed. Try again. Earlier results have not been replaced.
            </Alert>
          )}
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            alignItems={{ sm: 'center' }}
            justifyContent="space-between"
            gap={1}
          >
            <FormControlLabel
              control={
                <Checkbox
                  checked={bad}
                  onChange={e => setBad(e.target.checked)}
                  disabled={run.isPending}
                />
              }
              label="Include examples of poor diagnoses"
            />
            <Button
              variant="contained"
              disabled={!examples.length || run.isPending || !!fixtures.error}
              startIcon={<IconPlayerPlay size={18} />}
              onClick={() => run.mutate()}
            >
              {run.isPending
                ? 'Checking examples...'
                : selection.length
                  ? 'Check selected (' + selection.length + ')'
                  : 'Check all examples'}
            </Button>
          </Stack>
          <Section
            title="Internal examples"
            action={
              <Button
                disabled={!examples.length || run.isPending}
                onClick={() => select(selection.length ? [] : examples.map(x => x.id))}
              >
                {selection.length ? 'Clear selection' : 'Select all'}
              </Button>
            }
          >
            {examples.map(f => (
              <Box sx={{ py: 1.5, borderTop: 1, borderColor: 'divider' }} key={f.id}>
                <FormControlLabel
                  control={
                    <Checkbox
                      disabled={run.isPending}
                      checked={selection.includes(f.id)}
                      onChange={e =>
                        select(
                          e.target.checked
                            ? [...selection, f.id]
                            : selection.filter(i => i !== f.id)
                        )
                      }
                    />
                  }
                  label={<strong>{f.name}</strong>}
                />
                <Box sx={{ pl: 4 }}>
                  <Typography>{f.description}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {f.sourceApp} · {f.prototypeType} · {f.findingCount} findings
                  </Typography>
                  <More title="Expected matches">
                    <Facts
                      items={{
                        Services: f.expectedServiceCodes.join(', '),
                        Areas: f.expectedReadinessAreas.join(', '),
                      }}
                    />
                  </More>
                </Box>
              </Box>
            ))}
            {fixtures.data && !examples.length && (
              <Alert severity="info">No examples available.</Alert>
            )}
          </Section>
          {latest && <Next href="?view=results">Last results</Next>}
        </>
      )}
    </Load>
  );
}
