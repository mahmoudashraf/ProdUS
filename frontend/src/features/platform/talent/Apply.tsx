import {
  Alert,
  Button,
  Chip,
  FormControlLabel,
  Checkbox,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { IconArrowRight, IconBrandLinkedin } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';

import useAuth from '@/hooks/useAuth';
import { supabase } from '@/lib/supabase';

import { postJson } from '../api';
import ProfileHeroPanel from '../ProfileHeroPanel';

import { Caption, Money, Pair, Services, Trouble } from './Fields';
import { displayDate, openOffer } from './model';
import { type Me, date, price, status, useSave } from './model';
import { Heading, Sheet, Person, Identity, Tick, Tags } from './Network';
import { PeerPreview } from './PeerProfile';

function Enroll() {
  const { signInWithOAuth } = useAuth();
  const client = useQueryClient();
  const [pending, setPending] = useState(false);
  const [failed, fail] = useState(false);
  const enroll = async () => {
    setPending(true);
    fail(false);
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session?.provider_token) {
        fail(true);
        return;
      }
      // Avoid retaining the provider token in mutation history.
      await postJson('/talent/enroll', { providerToken: data.session.provider_token });
      await client.invalidateQueries({ queryKey: ['talent'] });
    } catch {
      fail(true);
    } finally {
      setPending(false);
    }
  };
  return (
    <Stack spacing={2}>
      <Typography variant="h4">Join as an expert</Typography>
      <Typography>
        Start a private application. Your work is reviewed separately from your LinkedIn sign-in.
      </Typography>
      <Caption>
        Your product account and work stay in place. Joining does not publish your profile.
      </Caption>
      {failed && (
        <Alert severity="warning">
          A recent LinkedIn sign-in is required. Use the account you want to apply with.
        </Alert>
      )}
      <Button
        variant="contained"
        startIcon={<IconBrandLinkedin size={18} />}
        onClick={() => {
          sessionStorage.setItem('provider-sign-in', String(Date.now()));
          void signInWithOAuth('linkedin_oidc').catch(() => fail(true));
        }}
      >
        Sign in with LinkedIn
      </Button>
      <Button onClick={enroll} disabled={pending}>
        Verify my LinkedIn session
      </Button>
    </Stack>
  );
}

type Selection = { team: boolean; id?: string; rates?: boolean };
function Application({ me, target, close }: { me: Me; target: Selection; close: () => void }) {
  const prior = me.applications.find(a => a.id === target.id);
  const [services, set] = useState(prior?.services ?? []);
  const [fee, cost] = useState<number | null>(prior?.fee ?? null);
  const [currency, unit] = useState(prior?.currency ?? 'USD');
  const [page, go] = useState(target.rates ? 2 : 0);
  const [name, setName] = useState(
    prior?.name ??
      (target.team ? me.teams.find(t => t.id === target.id)?.name : me.displayName) ??
      ''
  );
  const [headline, setHeadline] = useState(
    prior?.headline ?? (target.team ? '' : me.headline) ?? ''
  );
  const [skills, setSkills] = useState(prior?.skills ?? '');
  const [photo, setPhoto] = useState(prior?.photo ?? '');
  const stages = ['Profile', 'Expertise', 'Availability'];
  const save = useSave();
  return (
    <Sheet
      aside={
        <>
          <Typography variant="h4">Listing preview</Typography>
          <Stack direction="row" gap={1.5} alignItems="center">
            <Person person={{ name: name || 'Profile', photo, team: target.team }} />
            <Stack>
              <Typography variant="h3">{name || 'Your name'}</Typography>
              <Caption>
                {headline || (target.team ? 'Delivery team' : 'Independent expert')}
              </Caption>
            </Stack>
          </Stack>
          <Tags skills={skills} />
          {services.length > 0 && (
            <Typography>
              {me.services
                .filter(s => services.includes(s.id))
                .map(s => s.name)
                .join(' · ')}
            </Typography>
          )}
          <Typography variant="h4">
            {fee ? 'From ' : ''}
            {price(fee, currency)}
          </Typography>
          <Tick>LinkedIn connected</Tick>
          <Caption>
            Only reviewers see a submitted application. Public listing also needs your opt-in,
            professional approval and any required pool selection.
          </Caption>
        </>
      }
    >
      <Stack
        component="form"
        spacing={2}
        onSubmit={e => {
          e.preventDefault();
          if (page < 2) {
            go(page + 1);
            return;
          }
          const data = Object.fromEntries(new FormData(e.currentTarget));
          const submit =
            (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'submit';
          save.mutate(
            {
              path: 'applications',
              data: {
                ...data,
                photo: photo.startsWith('/assets/') ? undefined : photo,
                capacity: Number(data.capacity),
                optedIn: !!data.optedIn,
                team: target.team,
                teamId: target.team ? target.id : undefined,
                revision: prior?.revision ?? 0,
                fee,
                currency,
                services,
                submit,
              },
            },
            { onSuccess: close }
          );
        }}
      >
        <Typography variant="h3">
          {target.team ? 'Team application' : 'Individual application'}
        </Typography>
        <Stack direction="row" gap={0.75}>
          {stages.map((stage, i) => (
            <Button
              key={stage}
              onClick={() => go(i)}
              disabled={i > page}
              sx={{
                flex: 1,
                px: 0.25,
                borderRadius: 0,
                borderBottom: 2,
                borderColor: page === i ? 'primary.main' : 'divider',
                color: page === i ? 'text.primary' : 'text.secondary',
              }}
            >
              {stage}
            </Button>
          ))}
        </Stack>
        {prior?.state === 'VERIFIED' && (
          <Alert severity="warning">
            Editing this profile removes it from matching until it is reviewed again.
          </Alert>
        )}
        <Stack
          component="fieldset"
          disabled={page !== 0 && page !== 2}
          spacing={2}
          sx={{ border: 0, p: 0, m: 0, minWidth: 0, display: page === 0 ? 'flex' : 'none' }}
        >
          <Pair>
            <TextField
              label={target.team ? 'Team name' : 'Display name'}
              name="name"
              value={name}
              onChange={e => setName(e.target.value)}
              required={page === 0}
              inputProps={{ maxLength: 100 }}
            />
            <TextField
              label="Headline"
              name="headline"
              value={headline}
              onChange={e => setHeadline(e.target.value)}
              required={page === 0}
              inputProps={{ maxLength: 180 }}
            />
          </Pair>
          <TextField
            label={target.team ? 'Team logo URL (optional)' : 'Profile photo URL (optional)'}
            type="url"
            value={photo.startsWith('/assets/') ? '' : photo}
            onChange={e => setPhoto(e.target.value)}
            inputProps={{ pattern: 'https://.+', maxLength: 600 }}
            placeholder="https://"
          />
        </Stack>
        <Stack
          component="fieldset"
          disabled={page === 0}
          spacing={2}
          sx={{ border: 0, p: 0, m: 0, minWidth: 0, display: page === 1 ? 'flex' : 'none' }}
        >
          <Services
            choices={me.services}
            value={services}
            change={set}
            limit={12}
            required={page === 1}
          />
          <TextField
            required={page === 1}
            label="Skills"
            name="skills"
            value={skills}
            onChange={e => setSkills(e.target.value)}
            inputProps={{ maxLength: 500 }}
          />
          <TextField
            required={page === 1}
            label="Relevant delivery experience"
            multiline
            minRows={3}
            name="experience"
            defaultValue={prior?.experience}
            inputProps={{ maxLength: 1000 }}
          />
          <TextField
            required={page === 1}
            type="url"
            label="Portfolio (HTTPS)"
            name="portfolio"
            defaultValue={prior?.portfolio}
            inputProps={{ maxLength: 255 }}
          />
        </Stack>
        <Stack
          component="fieldset"
          disabled={page !== 2}
          spacing={2}
          sx={{ border: 0, p: 0, m: 0, minWidth: 0, display: page === 2 ? 'flex' : 'none' }}
        >
          <Pair>
            <TextField
              required={page === 2}
              type="number"
              inputProps={{ min: 1, max: 20 }}
              label="Concurrent projects"
              name="capacity"
              defaultValue={prior?.capacity ?? 1}
            />
            <Money
              label="Starting price (optional)"
              value={fee}
              change={cost}
              currency={currency}
              select={unit}
            />
          </Pair>
          <Pair>
            <TextField
              type="date"
              required
              label="Available from"
              name="starts"
              defaultValue={prior?.starts ?? date()}
              InputLabelProps={{ shrink: true }}
            />
            <TextField
              type="date"
              required
              label="Offer valid through"
              name="until"
              defaultValue={prior?.until ?? date(60)}
              inputProps={{ min: date() }}
              InputLabelProps={{ shrink: true }}
            />
          </Pair>
          <FormControlLabel
            control={<Checkbox name="optedIn" defaultChecked={prior?.optedIn ?? false} />}
            label="Show my profile and receive requests once eligible"
          />
        </Stack>
        <Trouble error={save.error} />
        <Stack direction="row" gap={1} flexWrap="wrap">
          {page > 0 && <Button onClick={() => go(page - 1)}>Back</Button>}
          {page < 2 ? (
            <Button
              type="submit"
              key={'next' + page}
              variant="contained"
              disabled={page === 1 && !services.length}
              endIcon={<IconArrowRight size={17} />}
            >
              Continue
            </Button>
          ) : (
            <>
              <Button
                disabled={save.isPending || !services.length}
                variant="contained"
                type="submit"
                value="submit"
              >
                Submit for review
              </Button>
              <Button disabled={save.isPending || !services.length} type="submit" value="draft">
                Save draft
              </Button>
            </>
          )}
          <Button onClick={close}>Cancel</Button>
        </Stack>
      </Stack>
    </Sheet>
  );
}

export function Apply({ me }: { me: Me }) {
  const params = useSearchParams();
  const person = me.applications.find(p => !p.team);
  const privateTeam = me.teams.find(t => t.id === params?.get('team'));
  const edit = me.applications.find(
    a => a.id === params?.get('edit') && !['PAUSED', 'REVOKED'].includes(a.state)
  );
  const [target, set] = useState<Selection | undefined>(() =>
    edit
      ? { team: edit.team, id: edit.id, rates: params?.get('rates') === '1' }
      : params?.get('new') === 'team' && person?.state === 'VERIFIED'
        ? privateTeam
          ? { team: true, id: privateTeam.id }
          : { team: true }
        : undefined
  );
  const save = useSave();
  return (
    <Stack gap={2.5}>
      <Heading
        title={target ? 'Your application' : 'Professional profile'}
        sub={me.enrolled ? undefined : 'Join the expert network'}
        action={
          <Button component={Link} href="/experts?view=requests">
            Service requests
          </Button>
        }
      />
      {me.invited && (
        <Alert severity="info">
          You have a launch partner invitation. Verification and pool selection are separate.
        </Alert>
      )}
      {!me.enrolled ? (
        <Sheet>
          <Enroll />
        </Sheet>
      ) : target ? (
        <Application me={me} target={target} close={() => set(undefined)} />
      ) : (
        <>
          {person && (
            <ProfileHeroPanel
              title={person.name}
              subtitle={person.headline}
              avatarUrl={person.photo || undefined}
              coverUrl="/assets/images/profile/img-profile2.jpg"
              status={status(person.state)}
              statusColor={person.state === 'VERIFIED' ? 'success' : 'default'}
              action={
                !['REVOKED', 'PAUSED'].includes(person.state) && (
                  <Button variant="outlined" onClick={() => set({ team: false, id: person.id })}>
                    Edit application
                  </Button>
                )
              }
            />
          )}
          <Sheet
            aside={
              <>
                <Typography variant="h4">Identity & availability</Typography>
                <Chip
                  label="LinkedIn sign-in confirmed"
                  color="success"
                  sx={{ alignSelf: 'start' }}
                />
                <Caption>Team applications require a verified lead.</Caption>
                {person && (
                  <Button component={Link} href="/experts?view=rates" variant="outlined">
                    Availability & rates
                  </Button>
                )}
                <Typography variant="h4">Collaboration</Typography>
                {person && <PeerPreview />}
                <Button component={Link} href="/experts?view=teams">
                  My teams & invitations
                </Button>
                {person?.state === 'VERIFIED' && (
                  <>
                    {me.teams
                      .filter(t => !me.applications.some(a => a.id === t.id))
                      .map(t => (
                        <Button key={t.id} onClick={() => set({ team: true, id: t.id })}>
                          Apply for {t.name}
                        </Button>
                      ))}
                    <Button variant="outlined" onClick={() => set({ team: true })}>
                      Apply as a team
                    </Button>
                  </>
                )}
              </>
            }
          >
            <Trouble error={save.error} />
            {!person && (
              <Button variant="contained" onClick={() => set({ team: false })}>
                Create expert profile
              </Button>
            )}
            {[...(person ? [person] : []), ...me.applications.filter(a => a.team)].map(a => (
              <Stack
                key={a.id}
                spacing={1.5}
                sx={a.team ? { borderTop: 1, borderColor: 'divider', pt: 2 } : {}}
              >
                {a.team ? (
                  <Identity person={a} verified={a.state === 'VERIFIED'} />
                ) : (
                  <Typography variant="h3">What I bring</Typography>
                )}
                {(a.team || openOffer(a, me)) && (
                  <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
                    {openOffer(a, me) && (
                      <Chip label="Open to requests" size="small" color="success" />
                    )}
                    {a.team && (
                      <Chip
                        size="small"
                        color={a.state === 'VERIFIED' ? 'success' : 'default'}
                        label={status(a.state)}
                      />
                    )}
                  </Stack>
                )}
                <Tags skills={a.skills} />
                <Typography>{a.experience}</Typography>
                <Typography variant="h4">Services</Typography>
                <Caption>
                  {me.services
                    .filter(s => a.services.includes(s.id))
                    .map(s => s.name)
                    .join(' · ')}
                </Caption>
                <Typography>
                  {price(a.fee, a.currency)} · {a.remaining}{' '}
                  {a.remaining === 1 ? 'opening' : 'openings'} · Valid to {displayDate(a.until)}
                </Typography>
                <Caption>
                  {a.team ? 'Team' : 'Individual'} ·{' '}
                  {a.curated ? 'Launch pool' : 'Not in launch pool'} ·{' '}
                  {a.optedIn ? 'Opted in' : 'Private'}
                </Caption>
                {a.note && <Alert severity="info">{a.note}</Alert>}
                {a.state === 'VERIFIED' && (
                  <Button
                    disabled={save.isPending}
                    onClick={() =>
                      save.mutate({
                        path: 'applications/' + a.id + '/visibility',
                        data: { enabled: !a.optedIn, revision: a.revision },
                      })
                    }
                  >
                    {a.optedIn ? 'Stop new requests' : 'Opt in to matching'}
                  </Button>
                )}
                {a.team && !['REVOKED', 'PAUSED'].includes(a.state) && (
                  <Button variant="outlined" onClick={() => set({ team: a.team, id: a.id })}>
                    Edit application
                  </Button>
                )}
              </Stack>
            ))}
          </Sheet>
        </>
      )}
    </Stack>
  );
}
