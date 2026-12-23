import { useState } from 'react';
import Link from 'next/link';
import { useMutation } from '@tanstack/react-query';
import {
  Alert,
  Button,
  Checkbox,
  FormControlLabel,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { groundedAssistantPrompt } from '../assistantPromptGuards';
import AssistantMarkdownRenderer from '../AssistantMarkdownRenderer';
import { postJson } from '../api';
import type { AssistantQueryResponse, ProductProfile } from '../types';
import { ReviewPage, Split } from '../technical/ReviewLayout';
import { ExpertLink, type SupportInfo } from './Support';
import { title, lines, route, text, type Idea } from './model';
const options = ['Do we really need AI?', 'What should we do first?'];
export function Advice({
  product,
  item,
  code,
  support,
  useAnswer,
}: {
  product: ProductProfile;
  item: Idea;
  code: string;
  support: SupportInfo;
  useAnswer: (answer: string) => void;
}) {
  const [question, ask] = useState(options[0]!);
  const [brief, include] = useState(true);
  const [proof, consider] = useState(true);
  const evidence = lines(item.evidenceBasis);
  const { id } = product;
  const sources = [
    brief ? 'Product brief' : null,
    proof && evidence.length ? 'Saved evidence' : null,
  ].filter(Boolean);
  const advice = useMutation({
    mutationFn: async () => {
      const response = await postJson<AssistantQueryResponse, Record<string, unknown>>(
        '/ai/assistant/query-once',
        {
          conversationId: 'opportunity-' + id + '-' + code + '-' + Date.now(),
          mode: 'thinker',
          position: 'page-helper',
          query: groundedAssistantPrompt(
            question +
              ' For the selected opportunity compare AI against a simpler solution. Use only the supplied page context as evidence. Return a short recommendation, why, what is unknown and the smallest practical next step. Do not perform any action.'
          ),
          context: {
            pageType: 'ai-opportunity',
            productId: id,
            pageContext: {
              opportunity: title(item),
              ...(brief
                ? { product: product.name, brief: product.summary, stage: product.businessStage }
                : {}),
              ...(proof && evidence.length ? { evidence } : {}),
            },
          },
        }
      );
      const answer = text(response.answer) || text(response.safeSummary);
      if (
        response.provider !== 'LOOMAI' ||
        response.mode === 'FALLBACK' ||
        response.success === false ||
        response.fallbackReason ||
        !answer
      )
        throw new Error('No advice');
      return { answer, preview: response.metadata?.preview === true };
    },
  });
  const home = route(id, 'opportunity', code);
  return (
    <ReviewPage
      parent={home}
      back="Opportunity"
      title={advice.data ? question : 'Help me decide'}
      sub={title(item)}
    >
      <Split
        aside={
          <>
            <Typography variant="h4">{advice.data ? 'Based on' : 'Your decision'}</Typography>
            <Typography color="text.secondary">
              {advice.data
                ? sources.join(' · ')
                : 'Advice does not change the saved opportunity or start work.'}
            </Typography>
            <Button component={Link} href={advice.data ? home : route(id, 'plan', code)}>
              {advice.data ? 'Keep my original plan' : 'Decide without AI'}
            </Button>
            <ExpertLink id={id} code={code} support={support} />
          </>
        }
      >
        {advice.data ? (
          <>
            <Typography variant="h5">
              {advice.data.preview ? 'Sample advice · Local preview' : 'LoomAI suggestion'}
            </Typography>
            <AssistantMarkdownRenderer text={advice.data.answer} />
            <Stack direction="row" gap={1} flexWrap="wrap">
              <Button variant="contained" onClick={() => useAnswer(advice.data.answer)}>
                Edit before saving
              </Button>
              <Button onClick={() => advice.reset()}>Ask another question</Button>
            </Stack>
          </>
        ) : (
          <>
            <TextField
              label="My question"
              select
              value={question}
              disabled={advice.isPending}
              onChange={e => ask(e.target.value)}
            >
              {options.map(s => (
                <MenuItem value={s} key={s}>
                  {s}
                </MenuItem>
              ))}
            </TextField>
            <Typography variant="h4">What to consider</Typography>
            <FormControlLabel
              disabled={advice.isPending}
              control={<Checkbox checked={brief} onChange={e => include(e.target.checked)} />}
              label={'Product brief · ' + product.name}
            />
            {evidence.length > 0 && (
              <FormControlLabel
                disabled={advice.isPending}
                control={<Checkbox checked={proof} onChange={e => consider(e.target.checked)} />}
                label={'Saved evidence · ' + evidence.join(' ')}
              />
            )}
            {advice.isError && (
              <Alert severity="warning">
                LoomAI did not return usable advice. Your opportunity is unchanged.
              </Alert>
            )}
            <Button
              sx={{ alignSelf: 'flex-start' }}
              disabled={!sources.length || advice.isPending}
              variant="contained"
              onClick={() => advice.mutate()}
            >
              {advice.isPending
                ? 'Preparing your recommendation…'
                : advice.isError
                  ? 'Retry'
                  : 'Get advice'}
            </Button>
          </>
        )}
      </Split>
    </ReviewPage>
  );
}
