import { IconArrowLeft, IconArrowRight } from '@tabler/icons-react';
import Image from 'next/image';
import { useState } from 'react';

import base from './public.module.css';
import css from './welcome.module.css';

const decisions = [
  {
    question: 'Why would studios switch booking apps?',
    evidence:
      'The calendars they use already handle bookings. Deposits still mean chasing a separate invoice.',
    decision: 'Focus on booking and deposit collection in one step.',
  },
  {
    question: 'Can we rely on the deposit flow?',
    evidence: 'A code review found that a retried payment could reserve the same slot twice.',
    decision: 'Fix duplicate bookings and verify the change before launch.',
  },
] as const;

export default function StudioStory() {
  const [later, setLater] = useState(false);
  const current = decisions[later ? 1 : 0];
  return (
    <section className={css.story} aria-labelledby="story-title">
      <Image
        width={1536}
        height={1024}
        unoptimized
        src="/assets/images/landing/studio-bookings.webp"
        alt="A photographer planning bookings beside a camera and prints"
      />
      <div className={css.storyText}>
        <p className={base.eyebrow}>Studio Bookings · Idea validation</p>
        <div aria-live="polite" aria-atomic>
          <h2 id="story-title">{current.question}</h2>
          <dl>
            {!later && (
              <>
                <dt>Start with a real booking</dt>
                <dd>
                  Before building anything, Maya asks photographers to walk her through their last
                  booking.
                </dd>
              </>
            )}
            <dt>What we learned</dt>
            <dd>{current.evidence}</dd>
            <dt>{later ? 'Revised decision' : 'Next decision'}</dt>
            <dd>
              {current.decision}
              {!later && ' Try one link for both and see who confirms without a reminder.'}
            </dd>
          </dl>
        </div>
        <button type="button" className={base.link} onClick={() => setLater(!later)}>
          {later ? (
            <>
              <IconArrowLeft size={18} />
              First decision
            </>
          ) : (
            <>
              See what changed
              <IconArrowRight size={18} />
            </>
          )}
        </button>
      </div>
    </section>
  );
}
