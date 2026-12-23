import { Alert, Box, Stack } from '@mui/material';
import { PastelChip, appleColors } from './PlatformComponents';
import AssistantMarkdownRenderer from './AssistantMarkdownRenderer';
import type { AssistantQueryResponse } from './types';
export type FixedChatMessage = {
  id: string;
  role: 'assistant' | 'user';
  text: string;
  response?: AssistantQueryResponse;
  error?: boolean;
};
export default function OwnerWorkspaceChatMessages({
  messages,
  inOpportunities,
}: {
  messages: FixedChatMessage[];
  inOpportunities: boolean;
}) {
  return (
    <>
      {messages.map(message => (
        <Box
          key={message.id}
          sx={{
            alignSelf: message.role === 'user' ? 'flex-end' : 'stretch',
            maxWidth: message.role === 'user' ? '84%' : '100%',
            borderRadius: 1,
            border: message.role === 'assistant' ? '1px solid #edf2f7' : '1px solid #dbeafe',
            bgcolor: message.role === 'user' ? '#eef6ff' : message.error ? '#fff7ed' : '#fbfdff',
            p: 0.95,
          }}
        >
          {message.error && message.role === 'assistant' && (
            <Alert severity="warning" sx={{ mb: 0.85, borderRadius: 1 }}>
              This is an AI failure state, not a generated recommendation.
            </Alert>
          )}
          <AssistantMarkdownRenderer
            text={
              message.id === 'welcome' && inOpportunities
                ? 'Ask about the value, alternatives or first step. Chat cannot change your saved opportunities.'
                : message.text
            }
          />
          {message.response && (
            <Stack direction="row" spacing={0.65} flexWrap="wrap" useFlexGap sx={{ mt: 0.85 }}>
              <PastelChip
                label={
                  message.error
                    ? 'AI unavailable'
                    : message.response.metadata?.preview
                      ? 'Local sample'
                      : 'LoomAI'
                }
                accent={message.error ? appleColors.amber : appleColors.purple}
                bg={message.error ? '#fff4dc' : '#f1efff'}
              />
              {message.response.sources?.length ? (
                <PastelChip
                  label={`${message.response.sources.length} sources`}
                  accent={appleColors.green}
                  bg="#e7f8ee"
                />
              ) : null}
              {message.response.providerRequestId && (
                <PastelChip
                  label={`trace ${message.response.providerRequestId.slice(0, 8)}`}
                  accent={appleColors.cyan}
                  bg="#e4f9fd"
                />
              )}
              {message.response.fallbackReason && (
                <PastelChip
                  label={message.response.fallbackReason}
                  accent={appleColors.amber}
                  bg="#fff4dc"
                />
              )}
            </Stack>
          )}
        </Box>
      ))}
    </>
  );
}
