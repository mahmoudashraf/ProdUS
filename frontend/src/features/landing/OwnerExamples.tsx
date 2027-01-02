import {
  IconArrowLeft,
  IconArrowRight,
  IconBrandGithub,
  IconBulb,
  IconCircleCheck,
  IconCube,
  IconFileSearch,
  IconFolder,
  IconKey,
  IconUsers,
  IconAlertTriangle,
} from '@tabler/icons-react';
import { useState } from 'react';

import css from './examples.module.css';
import base from './public.module.css';
import ReviewCoverage from './ReviewCoverage';
import StudioStory from './StudioStory';
import welcome from './welcome.module.css';

const steps = [
  {
    title: 'Connect repo',
    hint: 'Read-only GitHub access',
    Icon: IconFolder,
    photo: css.confident,
    quote: 'I tried booking a room. It worked every time.',
    copy: 'Leila connects her Booking repository to ProdUS with read-only access and selects the checkout flow for review.',
    next: 'See scan results',
  },
  {
    title: 'Scan results',
    hint: 'One room, two guests',
    Icon: IconFileSearch,
    photo: css.surprised,
    quote: 'Wait. They both got the same room?',
    copy: 'The scan spots a gap between checking availability and saving the booking. Leila tries two requests at once. Both guests get a confirmation, so she puts the launch on hold.',
    next: 'Meet the experts',
  },
  {
    title: 'Expert fix',
    hint: 'Engineering and QA',
    Icon: IconUsers,
    photo: css.team,
    quote: 'Who can help me fix this before Friday?',
    copy: 'Leila brings in a backend engineer and a QA expert. They agree on one condition: two guests can try, but only one can book.',
    next: 'See the retest',
  },
  {
    title: 'Verify fix',
    hint: 'One confirmed booking',
    Icon: IconCircleCheck,
    photo: css.relief,
    quote: 'One room, one booking. Now I can breathe.',
    copy: 'Leila repeats the test. One guest gets the room, the other sees “unavailable.” She clears this blocker and keeps the test for the next release.',
    next: 'Compare with the original',
  },
] as const;

function BookingEvidence({ step }: { step: number }) {
  if (step === 2)
    return (
      <div className={css.experts}>
        <div>
          <span aria-hidden="true" />
          <p>
            <strong>Omar · Backend engineer</strong>Adds a database rule to prevent a second
            reservation for the same night.
          </p>
        </div>
        <div>
          <span aria-hidden="true" />
          <p>
            <strong>Lina · QA expert</strong>Recreates the clash and saves a test Leila can run
            again.
          </p>
        </div>
      </div>
    );
  const connect = step === 0;
  const blocked = step === 1;
  const rows = connect
    ? [
        ['Source', 'GitHub / main'],
        ['Access', 'Read only'],
        ['Review', 'Data integrity'],
      ]
    : [
        ['Guest A', 'Confirmed'],
        ['Guest B', blocked ? 'Confirmed' : 'Unavailable'],
        ['Reservations', blocked ? '2 for 1 room' : '1 for 1 room'],
      ];
  return (
    <div className={css.proof}>
      <strong>
        {connect ? (
          <>
            <IconBrandGithub />
            property-booking-app
          </>
        ) : (
          <>
            <IconKey />
            Room 04 / Friday night
          </>
        )}
      </strong>
      <dl>
        {rows.map(([term, value]) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <strong className={blocked ? css.blocked : css.ready}>
        {blocked ? (
          <>
            <IconAlertTriangle />
            Hold launch: double booking
          </>
        ) : (
          <>
            <IconCircleCheck />
            {connect ? 'Ready to scan' : 'Retest passed: blocker cleared'}
          </>
        )}
      </strong>
    </div>
  );
}

export default function OwnerExamples() {
  const [product, setProduct] = useState(true);
  const [step, setStep] = useState(0);
  const current = steps[step] ?? steps[0];
  const last = step === steps.length - 1;
  return (
    <section id="story" aria-label="Illustrative examples" className={css.examples}>
      <div className={welcome.wrap}>
        <div className={css.switch} role="group" aria-label="Choose an example">
          <button type="button" aria-pressed={product} onClick={() => setProduct(true)}>
            <IconCube />
            Product example
          </button>
          <button type="button" aria-pressed={!product} onClick={() => setProduct(false)}>
            <IconBulb />
            Idea example
          </button>
        </div>
        {product && (
          <>
            <h2>
              Booking app: ready for <em>real guests?</em>
            </h2>
            <p className={css.lead}>
              Leila’s first booking worked. Before Friday’s launch, she needs to know what happens
              when two guests try at the same time.
            </p>
            <div className={css.path} role="group" aria-label="Repository review steps">
              {steps.map(({ title, hint, Icon, photo }, index) => (
                <button
                  type="button"
                  key={title}
                  aria-pressed={step === index}
                  onClick={() => setStep(index)}
                  aria-controls="booking-scene"
                >
                  <span className={css.lane} aria-hidden="true">
                    <span className={photo} />
                    {index < steps.length - 1 && <IconArrowRight />}
                  </span>
                  <span className={css.icon}>
                    <Icon aria-hidden="true" />
                  </span>
                  <strong>{title}</strong>
                  <small>{hint}</small>
                </button>
              ))}
            </div>
            <div id="booking-scene" className={css.scene} aria-live="polite" aria-atomic>
              <div>
                <p className={base.eyebrow}>
                  {step + 1} of {steps.length} / {current.title}
                </p>
                <blockquote>“{current.quote}”</blockquote>
                <p className={css.source}>Leila, product owner</p>
                <p className={css.copy}>{current.copy}</p>
                <button
                  type="button"
                  className={base.primary}
                  onClick={() => setStep(last ? 1 : step + 1)}
                >
                  {last && <IconArrowLeft size={19} />}
                  {current.next}
                  {!last && <IconArrowRight size={19} />}
                </button>
              </div>
              <BookingEvidence step={step} />
            </div>
            <ReviewCoverage />
          </>
        )}
      </div>
      {!product && <StudioStory />}
    </section>
  );
}
