import { Alert, Box, Button, Stack, TextField, Typography } from '@mui/material';
import {
  IconCopy,
  IconExternalLink,
  IconLink,
  IconLinkOff,
  IconLock,
  IconRefresh,
} from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { demoCapabilities } from '@/config/demoCapabilities';

import { getJson, deleteJson } from './api';
import { shareSectionOptions, shareAudienceOptions } from './ownerWorkspaceShareOptions';
import { dateText, linkState, type Route } from './sharing/model';
import Reader from './sharing/Reader';
import { Next, ReviewPage, Row } from './technical/ReviewLayout';
import type { ProductShareLink, PublicProductShare } from './types';

const internal = (x: ProductShareLink) => x.audience === 'INTERNAL_ONLY';
const access = (x: ProductShareLink) => (internal(x) ? 'Internal only' : 'Anyone with the link');
const expiry = (x: ProductShareLink) =>
  x.revokedAt
    ? 'Revoked ' + dateText(x.revokedAt)
    : x.expiresAt
      ? (linkState(x) === 'Expired' ? 'Expired ' : 'Expires ') + dateText(x.expiresAt)
      : 'No expiry';
const label = (x: ProductShareLink) =>
  x.frozen
    ? x.source?.workspaceName || (x.source ? 'Product report' : 'Product introduction')
    : 'Live product summary';
export function LinkList({ links, r }: { links: ProductShareLink[]; r: Route }) {
  if (!links.length) return <Typography color="text.secondary">No links yet.</Typography>;
  return (
    <Box>
      {links.map(x => (
        <Row
          key={x.id}
          icon={
            internal(x) ? (
              <IconLock size={19} />
            ) : linkState(x) !== 'Active' ? (
              <IconLinkOff size={19} />
            ) : x.frozen ? (
              <IconLink size={19} />
            ) : (
              <IconRefresh size={19} />
            )
          }
          href={r.to('details', { linkId: x.id })}
          title={x.title}
          before={
            <Box
              component="span"
              fontSize={12}
              fontWeight={600}
              color={linkState(x) === 'Active' ? 'success.dark' : 'text.secondary'}
            >
              {linkState(x)}
            </Box>
          }
          hint={[label(x), ...(linkState(x) === 'Active' ? [access(x)] : []), expiry(x)].join(
            ' · '
          )}
        />
      ))}
    </Box>
  );
}

function Copy({ link }: { link: ProductShareLink }) {
  const [state, set] = useState<'idle' | 'copied' | 'manual'>('idle');
  const path = '/share/product/' + encodeURIComponent(link.token);
  const href = typeof window !== 'undefined' ? window.location.origin + path : path;
  return (
    <Stack gap={1}>
      <Stack direction="row" gap={1} flexWrap="wrap">
        <Button
          variant="contained"
          startIcon={<IconCopy size={17} />}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(href);
              set('copied');
            } catch {
              set('manual');
            }
          }}
        >
          {state === 'copied' ? 'Copied' : 'Copy link'}
        </Button>
        <Button
          component="a"
          href={path}
          target="_blank"
          rel="noopener noreferrer"
          endIcon={<IconExternalLink size={16} />}
        >
          Open public page
        </Button>
      </Stack>
      {state === 'manual' && (
        <TextField
          label="Select and copy this link"
          value={href}
          InputProps={{ readOnly: true }}
          onFocus={e => e.target.select()}
        />
      )}
    </Stack>
  );
}

export function LinkDetails({
  r,
  link,
  view,
  queryKey,
}: {
  r: Route;
  link: ProductShareLink;
  view: string;
  queryKey: readonly unknown[];
}) {
  const router = useRouter(),
    client = useQueryClient();
  const path = r.path + '/' + encodeURIComponent(link.id);
  const active = linkState(link) === 'Active',
    inside = internal(link),
    canEdit = demoCapabilities.publicLinks;
  const detail = r.to('details', { linkId: link.id });
  const current = useQuery({
    queryKey: [...queryKey, link.id, 'preview'],
    queryFn: () => getJson<PublicProductShare>(path + '/preview'),
    enabled: canEdit && active && view === 'recipient',
    gcTime: 0,
    retry: false,
  });
  const revoke = useMutation({
    mutationFn: () => deleteJson<ProductShareLink>(path),
    onSuccess: async removed => {
      client.setQueryData<ProductShareLink[]>(queryKey, items =>
        items?.map(item => (item.id === link.id ? removed : item))
      );
      await client.invalidateQueries({ queryKey });
      router.replace(r.to('links'));
    },
  });
  if (canEdit && view === 'revoke' && active)
    return (
      <ReviewPage
        back="Link details"
        parent={detail}
        title={inside ? 'Revoke internal record?' : 'Revoke this link?'}
        sub={link.title}
      >
        <Typography>
          {inside
            ? 'This record will become inactive.'
            : 'Anyone with this link will lose access. Copies already saved can’t be removed.'}{' '}
          Other links won’t change.
        </Typography>
        {revoke.isError && (
          <Alert severity="error">
            Could not revoke this link. Check your connection and try again.
          </Alert>
        )}
        <Stack direction="row" flexWrap="wrap" gap={1}>
          <Button
            variant="contained"
            color="error"
            disabled={revoke.isPending}
            onClick={() => revoke.mutate()}
          >
            {revoke.isPending ? 'Revoking…' : 'Confirm revocation'}
          </Button>
          <Button component={Link} href={detail}>
            Cancel
          </Button>
        </Stack>
      </ReviewPage>
    );
  if (canEdit && view === 'recipient' && active)
    return (
      <ReviewPage
        parent={detail}
        back="Link details"
        title={inside ? 'Internal record' : 'Recipient preview'}
        sub={
          inside
            ? 'Not available publicly.'
            : access(link) + (link.frozen ? ' · Fixed copy' : ' · Updates with the product')
        }
      >
        {current.isError || (!current.isPending && current.data?.productId !== link.productId) ? (
          <Alert
            severity="warning"
            action={<Button onClick={() => void current.refetch()}>Retry</Button>}
          >
            This preview is unavailable.
          </Alert>
        ) : current.data?.productId === link.productId ? (
          <>
            {!inside && <Copy link={link} />}
            <Reader data={current.data} preview />
          </>
        ) : (
          <Typography>Loading preview…</Typography>
        )}
      </ReviewPage>
    );
  const ready = canEdit && view === 'ready' && active;
  return (
    <ReviewPage
      parent={r.to('links')}
      back="Shared links"
      title={ready ? (inside ? 'Internal record saved' : 'Link ready') : 'Link details'}
      sub={link.title}
    >
      {ready && (
        <Alert severity="success">
          {inside ? 'No public link was created.' : 'Link created. Nobody has been notified.'}
        </Alert>
      )}
      <Stack spacing={1}>
        <Typography variant="h4">
          {label(link)}
          {link.source
            ? ' · ' + dateText(link.source.createdAt) + ' · v' + link.source.version
            : ''}
        </Typography>
        <Typography>
          {linkState(link)} · {expiry(link)}
        </Typography>
        {active && (
          <Typography>
            {access(link)}
            {inside
              ? ''
              : link.frozen
                ? ' · This copy won’t change.'
                : ' · The content changes with the product.'}
          </Typography>
        )}
      </Stack>
      {active && canEdit && (
        <Stack gap={1.5} alignItems="flex-start">
          {ready && !inside && <Copy link={link} />}
          {(!ready || inside) && (
            <Next href={r.to('recipient', { linkId: link.id })}>
              {inside ? 'Review record' : 'Preview and copy'}
            </Next>
          )}
          <Button
            color="error"
            component={Link}
            href={r.to('revoke', { linkId: link.id })}
            startIcon={<IconLinkOff size={17} />}
          >
            Revoke
          </Button>
        </Stack>
      )}
      <Typography>
        Audience label: {shareAudienceOptions.find(o => o.value === link.audience)?.label}
      </Typography>
      <Typography>
        Includes:{' '}
        {shareSectionOptions
          .filter(s => link.visibleSections.includes(s.value))
          .map(s =>
            link.source?.workspaceName && s.value === 'LAUNCH_STATUS' ? 'Workspace status' : s.label
          )
          .join(', ')}
        {link.ownerNote ? ', founder note' : ''}
        {link.viewerActionUrl ? ', contact button' : ''}
      </Typography>
      {!inside && (
        <Typography color="text.secondary">
          {link.accessCount} {link.accessCount === 1 ? 'view' : 'views'}
          {link.lastAccessedAt ? ' · Last opened ' + dateText(link.lastAccessedAt) : ''}
        </Typography>
      )}
    </ReviewPage>
  );
}
