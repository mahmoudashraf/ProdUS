import {
  IconArrowRight,
  IconBulb,
  IconBox,
  IconMessageCircle,
  IconPlus,
  IconLayoutGrid,
} from '@tabler/icons-react';
import Link from 'next/link';

import { pathFor, type Journey } from '../journey/journey';

import css from './home.module.css';
import { HomeDraft } from './HomeDraft';
import { Heading, MainAction, Group, Row } from './HomeElements';
import { goal, hasDraft, nextStep, routes } from './homeModel';
import { ProductsHome } from './HomeProducts';
import { ReplyRow } from './HomeReplies';
import type { HomeData } from './useHomeData';

function Start({ allowIdea }: { allowIdea: boolean }) {
  return (
    <>
      <Heading
        label="Welcome to ProdUS"
        title={allowIdea ? 'What are you working on?' : 'Add your first product'}
      >
        {allowIdea
          ? 'Review your code before launch or explore an idea privately.'
          : 'Connect your GitHub repository to review your product.'}
      </Heading>
      {allowIdea ? (
        <div className={css.choices}>
          <Link href={routes.add} prefetch={false} className={css.choice}>
            <IconBox stroke={1.65} size={29} />
            <strong>I have a product</strong>
            <span>Find what needs fixing in your GitHub code and decide who can help.</span>
            <b>
              Connect my repository <IconArrowRight size={19} />
            </b>
          </Link>
          <Link href="/journey" prefetch={false} className={css.choice}>
            <IconBulb stroke={1.65} size={29} />
            <strong>I have an idea</strong>
            <span>Who is it for, and why would they choose it?</span>
            <b>
              Explore my idea <IconArrowRight size={19} />
            </b>
          </Link>
        </div>
      ) : (
        <div className={css.commands}>
          <MainAction href={routes.add}>Connect my repository</MainAction>
        </div>
      )}
      <div className={css.guidance}>
        Prefer a second opinion?{' '}
        <Link href={routes.help} className={css.link}>
          See who can help <IconArrowRight size={17} />
        </Link>
      </div>
    </>
  );
}

function PrivateIdea({ idea }: { idea: Journey }) {
  const question = goal(idea);
  const detail = nextStep(idea);
  return (
    <>
      <Heading label="Private idea" title={question || 'Your saved idea'}>
        {detail !== question ? detail : null}
      </Heading>
      <div className={css.commands}>
        <MainAction href="/journey">
          {idea.closed ? 'Review my idea' : 'Continue my idea'}
        </MainAction>
      </div>
    </>
  );
}

export default function HomeOverview({ data }: { data: HomeData }) {
  const { list, idea, cart, spaces, decisions } = data;
  const products = list.length > 0;
  const draft = hasDraft(cart);
  const allowIdea = !!data.flags?.enabled;
  const ideaLead = !products && !data.productsFailed && !!idea?.id;
  const draftLead = !products && !data.productsFailed && !ideaLead && draft;
  const replies = [idea, ...decisions].flatMap(j =>
    data.flags?.help && j?.id && j.flags.help
      ? (j.briefs || [])
          .filter(b => b.state === 'quoted' || b.state === 'replied')
          .slice(0, 1)
          .map(b => <ReplyRow key={b.id} b={b} j={j} fromHome />)
      : []
  );
  const active = spaces.filter(w => !['CLOSED', 'DELIVERED'].includes(w.status));
  const saved = (draft && !draftLead) || (!ideaLead && idea?.id);
  const empty = !products && !ideaLead && !draftLead && !data.productsFailed;
  return (
    <>
      {data.productsFailed ? (
        <Heading title="Home" />
      ) : products ? (
        <ProductsHome data={data} />
      ) : ideaLead && idea ? (
        <PrivateIdea idea={idea} />
      ) : draftLead ? (
        <HomeDraft draft={cart} lead />
      ) : data.errors.some(e => ['draft', 'decision tools', 'private idea'].includes(e.label)) ? (
        <Heading title="Home">
          Some saved work may be missing. Try again before starting over.
        </Heading>
      ) : (
        <Start allowIdea={allowIdea} />
      )}
      {replies.length > 0 && <Group title="Waiting for you">{replies}</Group>}
      {!empty && (
        <Group title={products && saved ? 'Pick up where you left off' : undefined}>
          {draft && !draftLead && <HomeDraft draft={cart} />}
          {!ideaLead && idea?.id && (
            <Row
              title={goal(idea) || 'Your private idea'}
              detail={idea.closed ? 'Review my idea' : 'Continue my idea'}
              href={pathFor()}
              icon={IconBulb}
            />
          )}
          {active.length === 1 && (
            <Row
              title={active[0]!.name}
              detail={active[0]!.packageInstance?.productProfile?.name || 'Open workspace'}
              href={
                active[0]?.packageInstance?.productProfile?.id
                  ? '/products/' +
                    active[0].packageInstance.productProfile.id +
                    '?tab=workspaces&workspace=' +
                    active[0].id
                  : routes.workspaces
              }
              icon={IconLayoutGrid}
            />
          )}
          {!products && !data.productsFailed && (
            <Row
              title="Add a product"
              detail="Connect the GitHub repository for your prototype or app."
              href={routes.add}
              icon={IconPlus}
            />
          )}
        </Group>
      )}
      {!empty &&
        !data.productsFailed &&
        !idea?.id &&
        allowIdea &&
        !data.errors.some(e => e.label === 'private idea') && (
          <div className={css.guidance}>
            <Link href="/journey" className={css.link}>
              <IconBulb size={18} />
              Explore an idea <IconArrowRight size={16} />
            </Link>
          </div>
        )}
      {!empty && !data.productsFailed && !replies.length && data.flags?.help && (
        <div className={css.guidance}>
          <IconMessageCircle size={18} />
          Need a second opinion?{' '}
          <Link href={routes.help} className={css.link}>
            Find an expert <IconArrowRight size={16} />
          </Link>
        </div>
      )}
    </>
  );
}
