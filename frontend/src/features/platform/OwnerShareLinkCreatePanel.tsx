import {
  Alert,
  Button,
  Checkbox,
  Divider,
  FormControlLabel,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { IconEye, IconLock, IconSettings } from '@tabler/icons-react';
import Link from 'next/link';
import { useState } from 'react';

import {
  shareAudienceOptions,
  shareExpiryOptions,
  shareSectionOptions,
  type ShareExpiryMode,
} from './ownerWorkspaceShareOptions';
import { dateOnly, dateText, request, type Draft, type Route } from './sharing/model';
import { ReviewPage, Split } from './technical/ReviewLayout';
import type { ProductShareAudience, ProductShareLinkRequest, LaunchReadinessReport } from './types';

type Props = {
  r: Route;
  draft: Draft;
  update: (d: Draft) => void;
  settings: boolean;
  report: LaunchReadinessReport | null;
  onPreview: (payload: ProductShareLinkRequest) => void;
};
export default function OwnerShareLinkCreatePanel({
  r,
  draft: d,
  update,
  settings,
  report,
  onPreview,
}: Props) {
  const [error, setError] = useState('');
  const change = (patch: Partial<Draft>) => {
    setError('');
    update({ ...d, ...patch });
  };
  const inside = d.audience === 'INTERNAL_ONLY';
  const access = (
    <Alert severity="info">
      {inside
        ? 'Internal record only. There is no public page or link to copy.'
        : 'Anyone with this link can read it.'}
      {!inside && d.audience !== 'PUBLIC_SUMMARY'
        ? ' An audience label does not limit access.'
        : ''}
    </Alert>
  );
  if (settings)
    return (
      <ReviewPage parent={r.to('create')} back="Sharing options" title="Link settings">
        <Stack maxWidth={560} spacing={2.5}>
          <TextField
            label="Private label"
            placeholder={r.name}
            inputProps={{ maxLength: 255 }}
            value={d.title}
            onChange={e => change({ title: e.target.value })}
          />
          <TextField
            label="Audience label"
            select
            value={d.audience}
            onChange={e => change({ audience: e.target.value as ProductShareAudience })}
          >
            {shareAudienceOptions.map(o => (
              <MenuItem key={o.value} value={o.value}>
                {o.label}
              </MenuItem>
            ))}
          </TextField>
          {access}
          {!inside && (
            <>
              <Typography variant="h4">Optional contact button</Typography>
              <TextField
                label="Button label"
                value={d.viewerActionLabel}
                placeholder="Contact the founder"
                inputProps={{ maxLength: 255 }}
                onChange={e => change({ viewerActionLabel: e.target.value })}
              />
              <TextField
                label="Destination"
                placeholder="https://… or mailto:…"
                value={d.viewerActionUrl}
                inputProps={{ maxLength: 255 }}
                onChange={e => change({ viewerActionUrl: e.target.value })}
              />
            </>
          )}
          <Button
            component={Link}
            href={r.to('create')}
            variant="contained"
            sx={{ alignSelf: 'flex-start' }}
          >
            Done
          </Button>
        </Stack>
      </ReviewPage>
    );
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const parent = r.viaReport ? r.to('report') : r.to();
  return (
    <ReviewPage
      parent={parent}
      back={r.viaReport ? r.report : 'Sharing and reports'}
      title="Choose what to share"
      sub={
        r.name +
        ' · ' +
        (report
          ? r.report + ' · ' + dateText(report.createdAt) + ' · v' + report.reportVersion
          : 'Product introduction')
      }
    >
      <Split
        aside={
          <>
            <Typography variant="h4">Who can read it?</Typography>
            {access}
            <TextField
              select
              label="Expires"
              value={d.expiry}
              onChange={e => change({ expiry: e.target.value as ShareExpiryMode })}
            >
              {shareExpiryOptions.map(o => (
                <MenuItem key={o.value} value={o.value}>
                  {o.label}
                </MenuItem>
              ))}
            </TextField>
            {d.expiry === 'custom' && (
              <TextField
                type="date"
                label="Expiry date"
                InputLabelProps={{ shrink: true }}
                inputProps={{ min: dateOnly(tomorrow) }}
                value={d.date}
                onChange={e => change({ date: e.target.value })}
              />
            )}
            <TextField
              multiline
              minRows={2}
              inputProps={{ maxLength: 2000 }}
              label="Note for the reader (optional)"
              value={d.ownerNote}
              onChange={e => change({ ownerNote: e.target.value })}
            />
            <Button
              component={Link}
              href={r.to('settings')}
              startIcon={<IconSettings size={18} />}
              sx={{ alignSelf: 'flex-start' }}
            >
              {inside ? 'Link settings' : 'Link settings and contact'}
            </Button>
          </>
        }
      >
        <Typography variant="h4">Included in the report</Typography>
        <Stack divider={<Divider />}>
          {shareSectionOptions
            .filter(o => !!report || o.value === 'PRODUCT_SUMMARY')
            .map(({ value, label, detail }) =>
              value === 'PRODUCT_SUMMARY' ? (
                <Stack direction="row" key={value} py={1.5} gap={1.2} alignItems="center">
                  <IconLock size={18} />
                  <Typography>Product summary</Typography>
                  <Typography ml="auto" variant="body2" color="text.secondary">
                    Always
                  </Typography>
                </Stack>
              ) : (
                <FormControlLabel
                  key={value}
                  sx={{
                    mx: 0,
                    py: 1,
                    alignItems: 'flex-start',
                    '& .MuiCheckbox-root': { p: 0.25, mr: 1 },
                    '& .MuiTypography-root': { fontSize: 14 },
                  }}
                  control={
                    <Checkbox
                      checked={d.visibleSections.includes(value)}
                      onChange={(_, yes) =>
                        change({
                          visibleSections: yes
                            ? [...d.visibleSections, value]
                            : d.visibleSections.filter(k => k !== value),
                        })
                      }
                    />
                  }
                  label={
                    <Stack>
                      <span>
                        {r.space && value === 'LAUNCH_STATUS' ? 'Workspace status' : label}
                      </span>
                      <Typography component="span" color="text.secondary" variant="body2">
                        {detail}
                      </Typography>
                    </Stack>
                  }
                />
              )
            )}
        </Stack>
        <Typography variant="body2" color="text.secondary">
          Private notes, files, code and individual findings stay out.
        </Typography>
      </Split>
      {error && <Alert severity="error">{error}</Alert>}
      <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5} alignItems={{ sm: 'center' }}>
        <Button
          variant="contained"
          sx={{ minHeight: 44 }}
          endIcon={<IconEye size={17} />}
          onClick={() => {
            try {
              onPreview(request(d, r.name + ' update', report));
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          {inside ? 'Review internal record' : 'Preview as recipient'}
        </Button>
        <Typography variant="body2" color="text.secondary">
          {inside ? 'Owner only' : 'Fixed copy · Nothing shared yet'}
        </Typography>
      </Stack>
    </ReviewPage>
  );
}
