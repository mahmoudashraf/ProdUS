import {
  Alert,
  Box,
  Button,
  Chip,
  IconButton,
  LinearProgress,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  IconArrowLeft,
  IconArrowRight,
  IconBook2,
  IconChecklist,
  IconMessageCircle,
  IconPlus,
  IconRefresh,
  IconUsers,
} from '@tabler/icons-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';

import { Caption, Trouble } from './Fields';
import { type Me, useSave, useTalent } from './model';
import { Heading, Sheet, Person } from './Network';
import { CopyChecks, type Target } from './SavedChecks';

const home = '/experts?view=knowledge&section=';
const base = 'knowledge';
type Kind = 'EXAMPLE' | 'QUESTION' | 'ANSWER';
type Body = { title: string; problem: string; approach: string; proof: string; steps: string };
type Post = {
  id: string;
  revision: number;
  version: number;
  kind: Kind;
  audience: string;
  text: Body;
  question: string | null;
  service: string;
  state: string;
  feedback: string | null;
  credits: { name: string; role: string; approved: boolean | null }[];
  author: boolean;
  contributor: boolean;
  approved: boolean;
  visible: boolean;
  ready: boolean;
  delivery: string | null;
  questionVersion: number | null;
};
type Library = { posts: Post[]; peer: boolean; enrolled: boolean; deliveries: Target[] };
const copy = {
  QUESTION: ['Question', 'Context', 'What I tried', 'Where I need help'],
  EXAMPLE: [
    'Example title',
    'Problem and constraints',
    'Options and chosen approach',
    'Evidence and limits',
  ],
  ANSWER: ['Answer title', 'What to check', 'Suggested approach', 'How to verify'],
} as const;
const kind = { QUESTION: 'Question', EXAMPLE: 'Worked example', ANSWER: 'Answer' };
const states: Record<string, string> = {
  DRAFT: 'Private draft',
  CONSENT: 'Contributor review',
  IN_REVIEW: 'In moderation',
  PUBLISHED: 'Published',
  RETURNED: 'Returned',
  APPEALED: 'Appeal pending',
  REPORTED: 'Under review',
};
const service = (me: Me, p: Post) =>
  me.services.find(s => s.id === p.service)?.name ?? 'Service unavailable';
const audience = (id: string) => (id === 'PEERS' ? 'Verified peers' : 'All enrolled members');
const path = (p: Post, section: string) => home + section + '&post=' + p.id;
const tone = (p: Post) => (p.state === 'PUBLISHED' && !p.visible ? 'Not listed' : states[p.state]);
const accent = { QUESTION: '#216b8a', EXAMPLE: '#147362', ANSWER: '#a34626' };

function Illustration({ label, kind: k }: { label: string; kind: Kind }) {
  return (
    <Box
      sx={{
        position: 'relative',
        overflow: 'hidden',
        bgcolor: accent[k],
        px: 2,
        py: 2.25,
        minHeight: 104,
        borderRadius: 1,
        display: 'flex',
        alignItems: 'end',
      }}
    >
      <Box
        component="img"
        src={
          '/assets/images/profile/' +
          (k === 'EXAMPLE' ? 'profile-back-8.png' : 'profile-back-1.png')
        }
        alt=""
        sx={{
          position: 'absolute',
          right: 0,
          top: 0,
          width: '36%',
          height: '100%',
          objectFit: 'cover',
          clipPath: 'polygon(28% 0,100% 0,100% 100%,0 100%)',
        }}
      />
      <Stack gap={1} maxWidth="67%" color="#fff">
        {k === 'EXAMPLE' ? <IconBook2 size={23} /> : <IconMessageCircle size={23} />}
        <Typography variant="h4" color="inherit">
          {label}
        </Typography>
      </Stack>
    </Box>
  );
}

function Preview({ p, me, review = false }: { p: Post; me: Me; review?: boolean }) {
  const fields = copy[p.kind];
  const lines = p.text.steps.split('\n').filter(Boolean);
  return (
    <Stack gap={2}>
      <Caption>
        {service(me, p)} · {audience(p.audience)}
      </Caption>
      <Typography variant="h2" sx={{ fontSize: { xs: 21, sm: 24 } }}>
        {p.text.title}
      </Typography>
      <Stack direction="row" flexWrap="wrap" gap={2}>
        {p.credits.map(c => (
          <Stack key={c.role} direction="row" gap={1} alignItems="center">
            <Person person={c} size={33} />
            <Box>
              <Typography fontWeight={600}>{c.name}</Typography>
              <Caption>
                {c.role === 'LEAD' ? 'Lead' : c.role === 'REVIEWER' ? 'Peer reviewer' : 'Author'}
                {review && p.credits.length > 1 ? (c.approved ? ' · Agreed' : ' · Pending') : ''}
              </Caption>
            </Box>
          </Stack>
        ))}
      </Stack>
      {[p.text.problem, p.text.approach, p.text.proof].map((t, i) => (
        <Box key={fields[i + 1]}>
          <Typography variant="h4" mb={0.5}>
            {fields[i + 1]}
          </Typography>
          <Typography sx={{ whiteSpace: 'pre-wrap' }}>{t}</Typography>
        </Box>
      ))}
      {lines.length > 0 && (
        <Box sx={{ borderLeft: 3, borderColor: 'success.main', pl: 2 }}>
          <Stack direction="row" gap={1} alignItems="center">
            <IconChecklist size={18} />
            <Typography variant="h4">Checks to reuse</Typography>
          </Stack>
          <Stack component="ol" sx={{ pl: 2.5, mb: 0 }} gap={0.75}>
            {Array.from(lines.entries()).map(([position, s]) => (
              <Typography component="li" key={position}>
                {s}
              </Typography>
            ))}
          </Stack>
        </Box>
      )}
    </Stack>
  );
}

function Editor({
  me,
  library,
  mode,
  post,
  question,
  source,
}: {
  me: Me;
  library: Library;
  mode: Kind;
  post: Post | undefined;
  question: Post | undefined;
  source: string | undefined;
}) {
  const [id] = useState(() => post?.id ?? crypto.randomUUID());
  const [revision] = useState(post?.revision ?? 0);
  const [questionVersion] = useState(question?.version);
  const [form, write] = useState<Body>(
    post?.text ?? { title: '', problem: '', approach: '', proof: '', steps: '' }
  );
  const [channel, pick] = useState(post?.service ?? question?.service ?? '');
  const [scope, share] = useState(post?.audience ?? question?.audience ?? 'PEERS');
  const [delivery, select] = useState(post?.delivery ?? source ?? '');
  const save = useSave();
  const router = useRouter();
  const lines = form.steps.trim().split('\n');
  const valid =
    (!form.steps.trim() && mode !== 'EXAMPLE') ||
    (lines.length <= 8 && lines.every(s => s.trim() && s.trim().length <= 200));
  const target = library.deliveries.find(h => h.id === delivery);
  const enabled =
    !!channel &&
    valid &&
    !!form.title.trim() &&
    !!form.approach.trim() &&
    !!form.proof.trim() &&
    !!form.problem.trim() &&
    (delivery ? !!target : library.peer) &&
    !save.isPending &&
    revision === (post?.revision ?? 0);
  const fields = copy[mode];
  if (
    mode === 'ANSWER' &&
    (!question ||
      !question.visible ||
      question.kind !== 'QUESTION' ||
      questionVersion !== question.version ||
      (post && post.questionVersion !== question.version))
  )
    return <Alert severity="warning">This question has changed or is no longer shared.</Alert>;
  return (
    <Sheet
      aside={
        <>
          <Illustration label={kind[mode]} kind={mode} />
          <Typography variant="h4">Before sharing</Typography>
          <Typography>
            Use fictional inputs. Leave out customer names, contacts, private links, code and files.
          </Typography>
          {delivery && (
            <Alert severity="info">
              No delivery notes are copied. Both contributors must approve the example and their
              credit.
            </Alert>
          )}
          <Caption>
            Only you can see a new draft. Every version needs review before publication.
          </Caption>
        </>
      }
    >
      <Typography variant="h3">
        {post
          ? 'Edit draft'
          : mode === 'QUESTION'
            ? 'Ask a peer'
            : mode === 'ANSWER'
              ? 'Write an answer'
              : 'Share an example'}
      </Typography>
      {question && <Typography>{question.text.title}</Typography>}
      {mode === 'EXAMPLE' && library.deliveries.length > 0 && !post && (
        <TextField select label="Credit" value={delivery} onChange={e => select(e.target.value)}>
          {library.peer && <MenuItem value="">My own example</MenuItem>}
          {library.deliveries.map(h => (
            <MenuItem key={h.id} value={h.id} sx={{ whiteSpace: 'normal' }}>
              {h.label}
            </MenuItem>
          ))}
        </TextField>
      )}
      {target && <Caption>Private source: {target.label}</Caption>}
      {!question && (
        <>
          <TextField
            required
            select
            label="Service channel"
            value={channel}
            onChange={e => pick(e.target.value)}
          >
            {me.services.map(s => (
              <MenuItem key={s.id} value={s.id}>
                {s.name}
              </MenuItem>
            ))}
          </TextField>
          <TextField select label="Share with" value={scope} onChange={e => share(e.target.value)}>
            <MenuItem value="PEERS">Verified peers</MenuItem>
            <MenuItem value="ENROLLED">All enrolled members</MenuItem>
          </TextField>
        </>
      )}
      {(['title', 'problem', 'approach', 'proof'] as const).map((field, i) => (
        <TextField
          key={field}
          label={fields[i]}
          required
          value={form[field]}
          multiline={i !== 0}
          {...(i ? { minRows: 2 } : {})}
          inputProps={{ maxLength: [140, 600, 900, 600][i] }}
          onChange={e => write({ ...form, [field]: e.target.value })}
        />
      ))}
      {mode !== 'QUESTION' && (
        <TextField
          label="Reusable checklist"
          required={mode === 'EXAMPLE'}
          multiline
          minRows={3}
          inputProps={{ maxLength: 1400 }}
          helperText="One check per line, up to eight. Maximum 200 characters each."
          value={form.steps}
          error={!valid && form.steps.length > 0}
          onChange={e => write({ ...form, steps: e.target.value })}
        />
      )}
      {post && revision !== post.revision ? (
        <Alert severity="warning">This post changed. Reopen it before saving.</Alert>
      ) : (
        post && (
          <Alert severity="warning">
            Saving removes the current version from circulation. Previous approvals do not carry
            over.
          </Alert>
        )
      )}
      <Trouble error={save.error} />
      <Stack direction="row" gap={1} flexWrap="wrap">
        <Button
          variant="contained"
          disabled={!enabled}
          onClick={() =>
            save.mutate(
              {
                path: base,
                data: {
                  id,
                  revision,
                  kind: mode,
                  service: channel,
                  audience: scope,
                  text: { ...form, steps: form.steps.trim() },
                  handoff: delivery || null,
                  question: question?.id,
                  questionVersion,
                },
              },
              { onSuccess: () => router.push(home + 'mine&post=' + id) }
            )
          }
        >
          Save private draft
        </Button>
        <Button component={Link} href={home + 'mine'}>
          Cancel
        </Button>
      </Stack>
    </Sheet>
  );
}

function Actions({ p, scope }: { p: Post; scope: string }) {
  const save = useSave();
  const router = useRouter();
  const [reason, set] = useState('');
  const joint = p.credits.length > 1;
  const own = p.author || p.contributor;
  const draft = p.author && p.state === 'DRAFT';
  const consent = p.contributor && p.state === 'CONSENT';
  const editable =
    p.author && ['DRAFT', 'IN_REVIEW', 'RETURNED', 'CONSENT', 'PUBLISHED'].includes(p.state);
  const act = (action: string, explain = false) =>
    save.mutate(
      {
        path: base + '/' + p.id,
        data: {
          revision: p.revision,
          action,
          reason: explain ? reason : undefined,
        },
      },
      {
        onSuccess: () => {
          if (['BLOCK', 'REMOVE', 'REPORT'].includes(action)) router.push(home + scope);
        },
      }
    );
  const reasonBox = (
    <TextField
      label="Reason"
      value={reason}
      multiline
      minRows={2}
      inputProps={{ maxLength: 400 }}
      onChange={e => set(e.target.value)}
    />
  );
  return (
    <>
      {own && (
        <>
          <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap">
            <Chip color={p.visible ? 'success' : 'default'} label={tone(p)} size="small" />
            <Caption>Version {p.version}</Caption>
          </Stack>
          {p.feedback && <Alert severity="warning">{p.feedback}</Alert>}
          {!p.ready && (
            <Caption>
              Sharing needs an active service and current peer profiles for each credited expert.
            </Caption>
          )}
          {draft && (
            <>
              <Typography>
                Review the text, credits and audience. No product link or private messages will be
                shared.
              </Typography>
              <Button
                variant="contained"
                disabled={!p.ready || save.isPending}
                onClick={() => act('SUBMIT')}
              >
                {joint ? 'Request contributor approval' : 'Submit for moderation'}
              </Button>
            </>
          )}
          {consent && (
            <>
              {!p.approved && (
                <Button
                  variant="contained"
                  disabled={!p.ready || save.isPending}
                  onClick={() => act('APPROVE')}
                >
                  Approve text and credit
                </Button>
              )}
              <Button disabled={save.isPending} onClick={() => act('DECLINE')}>
                Decline this version
              </Button>
            </>
          )}
          {editable && (
            <Button component={Link} href={path(p, scope) + '&edit=1'}>
              Edit text
            </Button>
          )}
          {p.author && p.state === 'RETURNED' && p.credits.every(c => c.approved) && (
            <details>
              <summary>Appeal this decision</summary>
              <Stack gap={1} mt={1}>
                {reasonBox}
                <Button
                  disabled={!reason.trim() || save.isPending}
                  onClick={() => act('APPEAL', true)}
                >
                  Send appeal
                </Button>
              </Stack>
            </details>
          )}
          <details>
            <summary>Withdraw post</summary>
            <Caption>
              Removes the shared text and any saved copies from view. The original delivery stays
              private.
            </Caption>
            <Button color="error" disabled={save.isPending} onClick={() => act('REMOVE')}>
              Remove from knowledge
            </Button>
          </details>
        </>
      )}
      {!own && p.visible && (
        <details>
          <summary>Report or block</summary>
          <Stack gap={1.5} mt={1}>
            {reasonBox}
            <Button disabled={!reason.trim() || save.isPending} onClick={() => act('REPORT', true)}>
              Report for review
            </Button>
            <Caption>
              Blocking the credited authors hides their posts and closes open role conversations
              between you.
            </Caption>
            <Button color="error" disabled={save.isPending} onClick={() => act('BLOCK')}>
              Block credited authors
            </Button>
          </Stack>
        </details>
      )}
      <Trouble error={save.error} />
    </>
  );
}

function Invitation({ p }: { p: Post }) {
  const [role, select] = useState('');
  const [body, write] = useState('');
  const [sent, confirm] = useState('');
  const matches = useTalent<
    {
      id: string;
      teamName: string;
      title: string;
      profile: string;
      revision: number;
    }[]
  >('knowledge/' + p.id + '/invitations');
  const save = useSave();
  const eligible = matches.data ?? [];
  const pick = eligible.find(r => r.id === role);
  if (sent)
    return (
      <Alert
        severity="success"
        action={
          <Button component={Link} href={'/experts?view=teams&tab=roles&role=' + sent}>
            View role
          </Button>
        }
      >
        Invitation sent
      </Alert>
    );
  if (matches.error) return <Trouble error={matches.error} />;
  if (!eligible.length) return null;
  return (
    <Stack gap={1.25}>
      <Typography variant="h4">Invite {p.credits[0]?.name} to a role</Typography>
      <TextField
        select
        label="Your opening"
        value={pick?.id ?? ''}
        onChange={e => select(e.target.value)}
      >
        {eligible.map(r => (
          <MenuItem key={r.id} value={r.id} sx={{ whiteSpace: 'normal' }}>
            {r.title} · {r.teamName}
          </MenuItem>
        ))}
      </TextField>
      <TextField
        multiline
        minRows={2}
        inputProps={{ maxLength: 600 }}
        value={body}
        label="Personal invitation"
        onChange={e => write(e.target.value)}
      />
      <Caption>Only the invitation and role are sent. Joining needs their agreement.</Caption>
      <Button
        variant="outlined"
        startIcon={<IconUsers size={18} />}
        disabled={!pick || !body.trim() || save.isPending}
        onClick={() =>
          pick &&
          save.mutate(
            {
              path: 'peers/roles/' + role + '/respond',
              data: { message: body, profile: pick.profile, revision: pick.revision },
            },
            { onSuccess: () => confirm(role) }
          )
        }
      >
        Invite to role
      </Button>
      <Trouble error={save.error} />
    </Stack>
  );
}

function Entry({
  me,
  p,
  section,
  library,
}: {
  me: Me;
  p: Post;
  section: string;
  library: Library;
}) {
  const answers = library.posts.filter(a => a.visible && a.question === p.id);
  const question = library.posts.find(
    q => q.id === p.question && q.visible && p.questionVersion === q.version
  );
  return (
    <>
      <Sheet
        aside={
          <>
            <Illustration label={kind[p.kind]} kind={p.kind} />
            <Actions p={p} scope={section} />
            {p.visible && !!p.text.steps && <CopyChecks id={p.id} revision={p.revision} />}
            {library.peer &&
              p.visible &&
              !p.author &&
              p.credits.length === 1 &&
              me.teams.length > 0 && <Invitation p={p} />}
          </>
        }
      >
        {question && (
          <Button
            component={Link}
            href={path(question, 'questions')}
            startIcon={<IconArrowLeft size={16} />}
            sx={{
              alignSelf: 'start',
              maxWidth: '100%',
              whiteSpace: 'normal',
              textAlign: 'left',
              overflowWrap: 'anywhere',
            }}
          >
            {question.text.title}
          </Button>
        )}
        <Preview p={p} me={me} review={p.author || p.contributor} />
      </Sheet>
      {p.kind === 'QUESTION' && p.visible && (
        <>
          <Stack
            direction="row"
            justifyContent="space-between"
            gap={1}
            flexWrap="wrap"
            alignItems="center"
          >
            <Typography variant="h3">Answers ({answers.length})</Typography>
            {library.peer && (
              <Button
                component={Link}
                href={home + 'questions&new=ANSWER&question=' + p.id}
                startIcon={<IconMessageCircle size={17} />}
                variant="outlined"
              >
                Write an answer
              </Button>
            )}
          </Stack>
          {!answers.length && <Caption>No published answers yet.</Caption>}
          {answers.map(a => (
            <Box key={a.id} sx={{ borderLeft: 3, borderColor: 'success.main', pl: 2 }}>
              <Typography variant="h4">{a.text.title}</Typography>
              <Caption>{a.credits[0]?.name}</Caption>
              <Typography mt={1}>{a.text.approach}</Typography>
              <Button
                component={Link}
                href={path(a, 'questions')}
                endIcon={<IconArrowRight size={16} />}
              >
                View answer
              </Button>
            </Box>
          ))}
        </>
      )}
    </>
  );
}

export function KnowledgeReview({ me }: { me: Me }) {
  const queue = useTalent<{ post: Post; reason: string | null }[]>('knowledge/moderation');
  const [selected, pick] = useState('');
  const [reason, set] = useState('');
  const save = useSave();
  if (queue.error)
    return (
      <Alert severity="warning" action={<Button onClick={() => queue.refetch()}>Retry</Button>}>
        Knowledge queue unavailable.
      </Alert>
    );
  if (!queue.data?.length) return null;
  const item = queue.data.find(r => r.post.id === selected) ?? queue.data[0]!;
  const p = item.post;
  const act = (action: string) =>
    save.mutate(
      {
        path: 'knowledge/moderation/' + p.id,
        data: {
          revision: p.revision,
          action,
          reason: action === 'RETURN' ? reason : undefined,
        },
      },
      {
        onSuccess: () => {
          set('');
          pick('');
        },
      }
    );
  return (
    <details>
      <summary>Knowledge review ({queue.data.length})</summary>
      <Stack gap={2} mt={2} key={p.id}>
        <TextField
          select
          label="Submission"
          value={p.id}
          onChange={e => {
            pick(e.target.value);
            set('');
          }}
        >
          {queue.data.map(r => (
            <MenuItem key={r.post.id} value={r.post.id}>
              {r.post.text.title}
            </MenuItem>
          ))}
        </TextField>
        <Sheet
          aside={
            <>
              <Typography variant="h4">
                {tone(p)} · Version {p.version}
              </Typography>
              {item.reason && <Alert severity="warning">{item.reason}</Alert>}
              <Typography>
                Check for identifying details, unsupported claims and private project data.
              </Typography>
              <Button
                variant="contained"
                disabled={!p.ready || save.isPending}
                onClick={() => act('PUBLISH')}
              >
                Publish to {audience(p.audience).toLowerCase()}
              </Button>
              <TextField
                multiline
                label="Feedback to author"
                minRows={2}
                inputProps={{ maxLength: 400 }}
                value={reason}
                onChange={e => set(e.target.value)}
              />
              <Button disabled={!reason.trim() || save.isPending} onClick={() => act('RETURN')}>
                Return for changes
              </Button>
              <Trouble error={save.error} />
            </>
          }
        >
          <Preview p={p} me={me} review />
        </Sheet>
      </Stack>
    </details>
  );
}

export function Exchange({ me, section }: { me: Me; section: string }) {
  const params = useSearchParams();
  const library = useTalent<Library>(base);
  const [filter, choose] = useState('');
  const [query, search] = useState('');
  if (library.error)
    return (
      <Alert severity="warning" action={<Button onClick={() => library.refetch()}>Retry</Button>}>
        Knowledge unavailable.
      </Alert>
    );
  const lib = library.data;
  if (!lib) return <LinearProgress />;
  const mine = section === 'mine';
  const examples = section === 'examples';
  const selected = params?.get('post');
  const entry = lib.posts.find(p => p.id === selected);
  const edit = params?.get('edit') === '1';
  const mode = edit ? entry?.kind : params?.get('new');
  const question = lib.posts.find(q => q.id === (entry?.question ?? params?.get('question')));
  const source = params?.get('delivery') ?? undefined;
  const list = lib.posts.filter(p =>
    mine ? p.author || p.contributor : p.visible && p.kind === (examples ? 'EXAMPLE' : 'QUESTION')
  );
  const options = me.services.filter(s => list.some(p => p.service === s.id));
  const matches = list.filter(
    p =>
      (!filter || filter === p.service) &&
      [p.text.title, p.text.problem, p.text.approach, ...p.credits.map(c => c.name)]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase())
  );
  const title = mine ? 'My posts' : examples ? 'Worked examples' : 'Ask a peer';
  const create = lib.peer || lib.deliveries.length > 0;
  const newLink =
    home +
    section +
    '&new=' +
    (examples || !lib.peer ? 'EXAMPLE' : 'QUESTION') +
    (!lib.peer && lib.deliveries[0] ? '&delivery=' + lib.deliveries[0].id : '');
  const refresh = (
    <Tooltip title="Refresh knowledge">
      <IconButton aria-label="Refresh knowledge" onClick={() => library.refetch()}>
        <IconRefresh size={18} />
      </IconButton>
    </Tooltip>
  );
  if (selected || mode)
    return (
      <>
        <Stack direction="row" justifyContent="space-between">
          <Button component={Link} startIcon={<IconArrowLeft size={17} />} href={home + section}>
            {title}
          </Button>
          {refresh}
        </Stack>
        {(selected && !entry) || (edit && !entry?.author) ? (
          <Alert severity="info">This post is no longer available.</Alert>
        ) : mode === 'EXAMPLE' || mode === 'QUESTION' || mode === 'ANSWER' ? (
          <Editor
            key={entry?.id ?? [mode, question?.id, source].join(':')}
            me={me}
            library={lib}
            mode={mode}
            post={entry}
            question={question}
            source={source}
          />
        ) : entry ? (
          <Entry key={entry.id} me={me} p={entry} section={section} library={lib} />
        ) : null}
      </>
    );
  return (
    <>
      <Heading
        title={title}
        action={
          <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1}>
            {refresh}
            {create && (examples || lib.peer) && (
              <Button
                component={Link}
                variant="contained"
                startIcon={<IconPlus size={17} />}
                href={newLink}
              >
                {examples ? 'Share example' : 'New question'}
              </Button>
            )}
          </Stack>
        }
      />
      <Sheet
        aside={
          <>
            <Illustration
              kind={examples ? 'EXAMPLE' : 'QUESTION'}
              label={
                mine
                  ? 'Your contributions'
                  : examples
                    ? 'From practice to proof'
                    : 'Service channels'
              }
            />
            <TextField
              select
              label="Filter by service"
              value={options.some(s => s.id === filter) ? filter : ''}
              onChange={e => choose(e.target.value)}
            >
              <MenuItem value="">All services</MenuItem>
              {options.map(s => (
                <MenuItem key={s.id} value={s.id}>
                  {s.name}
                </MenuItem>
              ))}
            </TextField>
            {lib.peer ? (
              <Caption>
                Publishing is independent of paid listings. Questions and examples are reviewed
                before they appear here.
              </Caption>
            ) : (
              <>
                <Caption>
                  {lib.enrolled
                    ? 'Only enrolled-member posts are visible here. A verified profile and team opt-in enable replies.'
                    : 'Peer posts are for enrolled members. Your own team drafts remain private until approved.'}
                </Caption>
                <Button component={Link} href="/experts?view=apply">
                  My profile
                </Button>
              </>
            )}
            {lib.deliveries.length > 0 && (
              <Button
                component={Link}
                variant="outlined"
                href={home + 'mine&new=EXAMPLE&delivery=' + lib.deliveries[0]!.id}
              >
                Draft a team lesson
              </Button>
            )}
          </>
        }
      >
        <TextField
          label="Search knowledge"
          type="search"
          value={query}
          onChange={e => search(e.target.value)}
        />
        {matches.length === 0 && (
          <Stack gap={1}>
            <Typography variant="h4">
              {filter || query
                ? 'No matches'
                : mine
                  ? 'No posts yet'
                  : examples
                    ? 'No examples published yet'
                    : 'No open questions yet'}
            </Typography>
            {filter || query ? (
              <Button
                onClick={() => {
                  choose('');
                  search('');
                }}
              >
                Clear filters
              </Button>
            ) : (
              <Button
                component={Link}
                href={home + 'checks'}
                sx={{ alignSelf: 'start' }}
                endIcon={<IconArrowRight size={16} />}
              >
                Browse release checks
              </Button>
            )}
          </Stack>
        )}
        {matches.map(p => (
          <Stack
            component="article"
            key={p.id}
            gap={1}
            sx={{ borderBottom: 1, borderColor: 'divider', pb: 2 }}
          >
            <Stack direction="row" gap={1} flexWrap="wrap" alignItems="center">
              <Chip
                size="small"
                color={mine && !p.visible ? 'warning' : 'default'}
                label={mine ? tone(p) : kind[p.kind]}
              />
              <Caption>{service(me, p)}</Caption>
            </Stack>
            <Typography
              variant="h3"
              component={Link}
              href={path(p, section)}
              sx={{ textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}
            >
              {p.text.title}
            </Typography>
            <Typography>{p.text.problem}</Typography>
            <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1}>
              {p.credits.map(c => (
                <Person key={c.role} person={c} size={25} />
              ))}
              <Caption>{p.credits.map(c => c.name).join(' and ')}</Caption>
              {p.kind === 'QUESTION' && <Caption>{answerCount(lib.posts, p.id)}</Caption>}
            </Stack>
          </Stack>
        ))}
      </Sheet>
    </>
  );
}

function answerCount(posts: Post[], question: string) {
  const count = posts.filter(r => r.question === question && r.visible).length;
  return count === 1 ? '1 answer' : count + ' answers';
}
