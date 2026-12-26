import { Pagination, Button, Alert, Skeleton } from '@mui/material';
import { IconMail, IconInbox, IconArrowRight } from '@tabler/icons-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

import { type Journey, type Brief, money, pathFor, today } from '../journey/journey';

import css from './home.module.css';
import { Group, Heading, Row } from './HomeElements';
import { pageNumber, pageSize, routes } from './homeModel';
import { useDecisions, type HomeData } from './useHomeData';

export function ReplyRow({ b, j, fromHome = false }: { b: Brief; j: Journey; fromHome?: boolean }) {
  const person = b.brief.offer?.name;
  const quote = b.state === 'quoted' && b.quote;
  const expired = quote && (quote.valid < today() || quote.due < today());
  const title = quote
    ? (expired ? 'Expired quote from ' : 'Quote from ') + (person || 'a specialist')
    : b.feedback
      ? 'Feedback from ' + (person || 'your colleague')
      : b.brief.question;
  const detail = [
    j.name || (j.product ? 'Product' : 'Private idea'),
    quote
      ? money(quote.total, quote.currency) + ' ' + quote.currency
      : b.state.replaceAll('-', ' '),
    quote ? quote.scope : b.feedback?.note,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Row
      icon={IconMail}
      title={title}
      detail={detail}
      href={pathFor(j.product) + '?step=responses&from=' + (fromHome ? 'dashboard' : 'replies')}
    />
  );
}

export function HomeReplies({ data }: { data: HomeData }) {
  const search = useSearchParams();
  const page = pageNumber(search?.get('page') || null, data.all.length);
  const items = data.all.slice((page - 1) * pageSize, page * pageSize);
  // Replies are stored per decision. Only read the current page, never every product on Home.
  const { queries, decisions } = useDecisions(
    items.map(p => p.id),
    !!data.flags?.enabled && !!data.flags?.help
  );
  const failed = queries.filter(q => q.isError);
  const waiting = queries.some(q => q.isLoading);
  const journals = [...(page === 1 ? [data.idea] : []), ...decisions];
  const replies = journals.flatMap(j =>
    j?.id && j.flags.help ? (j.briefs || []).map(b => <ReplyRow key={b.id} j={j} b={b} />) : []
  );
  const paged = data.all.length > pageSize;
  return (
    <>
      <Heading title="Replies and quotes">
        {paged
          ? 'Products ' +
            ((page - 1) * pageSize + 1) +
            ' to ' +
            Math.min(page * pageSize, data.all.length) +
            ' of ' +
            data.all.length +
            (page === 1 ? ' and your private idea' : '')
          : null}
      </Heading>
      {waiting && <Skeleton height={72} aria-label="Loading replies" />}
      {failed.length > 0 && (
        <Alert
          severity="warning"
          action={<Button onClick={() => failed.forEach(q => void q.refetch())}>Retry</Button>}
        >
          Some product replies could not load.
        </Alert>
      )}
      {!!replies.length && <Group>{replies}</Group>}
      {!waiting && !failed.length && !data.errors.length && !replies.length && (
        <p>{paged ? 'No replies for this set of products.' : 'No specialist requests yet.'}</p>
      )}
      {paged && (
        <Pagination
          page={page}
          size="small"
          siblingCount={0}
          count={Math.ceil(data.all.length / pageSize)}
          onChange={(_, n) => {
            window.history.replaceState(null, '', routes.replies + '&page=' + n);
            window.scrollTo(0, 0);
          }}
        />
      )}
      <Link href={routes.help} className={css.link}>
        Find help <IconArrowRight size={18} />
      </Link>
      <Group>
        <Row title="Service requests" href="/experts?view=requests" icon={IconInbox} detail="Quotes, assignments and delivery evidence" />
        <Row
          title="Requests sent to me"
          href="/journey/inbox"
          icon={IconInbox}
          detail="Review requests from other founders"
        />
      </Group>
    </>
  );
}
