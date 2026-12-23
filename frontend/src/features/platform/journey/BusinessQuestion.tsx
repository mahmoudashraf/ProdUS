import { IconArrowRight, IconChartPie, IconUsers, IconScale } from '@tabler/icons-react';
import { Button, ButtonBase, Stack, TextField, Typography } from '@mui/material';
import { useContext, useRef, useState } from 'react';

import { FormMemory } from './Controls';
import type { Context, Fields } from './journey';

const prompts = [
  [IconUsers, 'Customers', 'Who would pay for this, and why?'],
  [IconScale, 'Competitors', 'Why switch from the alternatives?'],
  [IconChartPie, 'Running costs', 'What would it cost to operate?'],
] as const;

export default function BusinessQuestion({
  j,
  busy,
  save,
  values,
}: Pick<Context, 'j' | 'busy' | 'save'> & { values: Fields }) {
  const memory = useContext(FormMemory);
  const key = memory?.step + ':business';
  const draft = memory?.drafts.get(key);
  const [question, setQuestion] = useState(String(draft?.goal ?? values.goal ?? ''));
  const input = useRef<HTMLTextAreaElement>(null);
  const scope = [
    ['audience', 'Who is it for?', 200, 'Not sure yet'],
    ['geography', 'Market or location', 120, 'Unknown'],
    ['constraints', 'Time or budget limits', 400, 'Unknown'],
    ['milestone', 'Next milestone', 100, j.product ? 'Next release' : 'First customer'],
    ['revision', 'Version', 120, j.product ? 'Current product' : 'Idea'],
  ] as const;
  const remember = (field: string, value: string) => {
    memory?.drafts.set(key, { ...memory?.drafts.get(key), [field]: value });
    if (field === 'goal') {
      setQuestion(value);
      memory?.question(value);
    }
  };
  const onlyPrompt = !j.product && prompts.some(([, , p]) => question.trim() === p);
  const canSave = !!question.trim() && question.length <= 400 && !onlyPrompt && !busy;
  const addPrompt = (prompt: string) => {
    const base = question.trimEnd();
    const prior = prompts.find(([, , p]) => base.endsWith(p));
    const text = prior ? base.slice(0, -prior[2].length).trimEnd() : base;
    remember('goal', text ? text + '\n' + prompt : prompt);
    input.current?.focus();
    if (!text && !j.product) requestAnimationFrame(() => input.current?.setSelectionRange(0, 0));
  };
  return (
    <Stack
      component="form"
      spacing={2.5}
      onSubmit={e => {
        e.preventDefault();
        if (!canSave) return;
        const form = new FormData(e.currentTarget);
        const data: Fields = { goal: question.trim() };
        for (const [field, , , fallback] of scope)
          data[field] = String(form.get(field) || '').trim() || fallback;
        save('goal', data);
      }}
    >
      <TextField
        label={
          j.product
            ? 'What business question should we review?'
            : 'What are you thinking of building?'
        }
        placeholder={
          j.product
            ? 'Is our monthly price sustainable as support grows?'
            : 'A booking app for photo studios that collects deposits automatically.'
        }
        value={question}
        required
        multiline
        minRows={3}
        fullWidth
        name="goal"
        inputRef={input}
        onChange={e => remember('goal', e.target.value)}
        helperText={
          question.length > 400
            ? 'Shorten your question to 400 characters.'
            : onlyPrompt
              ? 'What is the idea behind this question?'
              : undefined
        }
        error={question.length > 400}
        slotProps={{ inputLabel: { shrink: true }, htmlInput: { maxLength: 400 } }}
        sx={{
          '& .MuiOutlinedInput-root': {
            bgcolor: 'background.paper',
            fontSize: '1rem',
            lineHeight: 1.55,
          },
        }}
      />
      <Stack spacing={1.25}>
        <Typography component="h2" variant="h5">
          Questions to consider
        </Typography>
        <Stack
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: 'repeat(3,minmax(0,1fr))' },
            gap: 1.25,
          }}
        >
          {prompts.map(([Icon, label, prompt]) => {
            const selected = question.trimEnd().endsWith(prompt);
            return (
              <ButtonBase
                key={label}
                aria-pressed={selected}
                onClick={() => addPrompt(prompt)}
                sx={{
                  p: 2,
                  gap: 1.25,
                  alignItems: { xs: 'center', sm: 'flex-start' },
                  flexDirection: { xs: 'row', sm: 'column' },
                  textAlign: 'left',
                  justifyContent: 'flex-start',
                  border: 1,
                  borderColor: selected ? 'primary.main' : 'divider',
                  borderRadius: '8px',
                  bgcolor: selected ? 'action.selected' : 'background.paper',
                  '&:hover,&:focus-visible': {
                    borderColor: 'primary.main',
                    bgcolor: 'action.hover',
                  },
                }}
              >
                <Icon size={24} stroke={1.6} style={{ flexShrink: 0 }} />
                <Stack component="span" spacing={0.5}>
                  <Typography component="span" variant="h5">
                    {label}
                  </Typography>
                  <Typography component="span" variant="body2" color="text.secondary">
                    {prompt}
                  </Typography>
                </Stack>
              </ButtonBase>
            );
          })}
        </Stack>
      </Stack>
      <details>
        <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
          Audience, market and limits (optional)
        </summary>
        <Stack spacing={2} mt={2}>
          {scope.map(([field, label, limit, fallback]) => (
            <TextField
              key={field}
              name={field}
              label={label}
              defaultValue={
                draft?.[field] ?? (values[field] === fallback ? '' : values[field]) ?? ''
              }
              slotProps={{ htmlInput: { maxLength: limit } }}
              onChange={e => remember(field, e.target.value)}
            />
          ))}
        </Stack>
      </details>
      {j.id && (
        <Typography color="text.secondary">
          A new question starts a fresh review. Earlier notes stay in your history.
        </Typography>
      )}
      <Button
        variant="contained"
        type="submit"
        disabled={!canSave}
        endIcon={<IconArrowRight size={19} />}
        sx={{ alignSelf: { sm: 'flex-start' }, minHeight: 46 }}
      >
        {j.id ? 'Save new question' : 'Save and continue'}
      </Button>
    </Stack>
  );
}
