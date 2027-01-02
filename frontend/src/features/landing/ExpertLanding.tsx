'use client';

import {
  IconArrowRight,
  IconBrandLinkedin,
  IconCircleCheck,
  IconTool,
  IconUsers,
} from '@tabler/icons-react';
import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';

import useAuth from '@/hooks/useAuth';

import { expertBriefs } from './expertBriefs';
import css from './experts.module.css';
import LandingHeader from './LandingHeader';
import base from './public.module.css';
import welcome from './welcome.module.css';

function ExpertApplication({ brief }: { brief: (typeof expertBriefs)[number] }) {
  const { isLoggedIn, signInWithOAuth } = useAuth();
  const [status, setStatus] = useState<'ready' | 'pending' | 'failed'>('ready');

  async function start() {
    setStatus('pending');
    try {
      sessionStorage.setItem('provider-sign-in', String(Date.now()));
      await signInWithOAuth('linkedin_oidc');
    } catch {
      setStatus('failed');
    }
  }

  return (
    <section id="apply" className={css.apply} aria-labelledby="apply-title">
      <div className={welcome.wrap}>
        <div>
          <h2 id="apply-title">Apply as an expert</h2>
          <p>
            Submit your services and examples of your work. Your application stays private during
            review.
          </p>
          {isLoggedIn ? (
            <Link href="/experts?view=apply" className={base.primary}>
              Continue to application <IconArrowRight size={19} />
            </Link>
          ) : (
            <button
              type="button"
              className={base.primary}
              disabled={status === 'pending'}
              onClick={start}
            >
              <IconBrandLinkedin size={20} />
              {status === 'pending' ? 'Connecting to LinkedIn…' : 'Sign in with LinkedIn'}
            </button>
          )}
          {status === 'failed' && (
            <p role="alert">Could not start LinkedIn sign-in. Please try again.</p>
          )}
        </div>
        <div className={css.prepare}>
          <strong>{brief.area} · What to bring</strong>
          <p>{brief.question}</p>
          <p>
            <b>Example:</b> {brief.example}
          </p>
          <a className={base.link} href="#briefs">
            Change specialty <IconArrowRight size={17} />
          </a>
        </div>
      </div>
    </section>
  );
}

export default function ExpertLanding() {
  const [index, setIndex] = useState(0);
  const brief = expertBriefs[index] ?? expertBriefs[0];

  return (
    <div className={base.page}>
      <LandingHeader audience="experts" />
      <main className={css.experts}>
        <section className={css.hero}>
          <Image
            priority
            unoptimized
            src="/assets/images/landing/expert-hero.webp"
            width={1584}
            height={576}
            alt="Two software experts reviewing a product together"
          />
          <div className={welcome.wrap}>
            <div className={css.copy}>
              <p className={css.label}>ProdUS expert network</p>
              <h1>
                Get products live.
                <br />
                <em>Keep them running.</em>
              </h1>
              <p>
                Help founders fix launch blockers and support customers after release. Take on a
                specific problem or team up with other experts.
              </p>
              <a href="#apply" className={base.primary}>
                Apply as an expert <IconArrowRight size={20} />
              </a>
            </div>
          </div>
        </section>
        <section id="briefs" className={welcome.wrap} aria-labelledby="brief-title">
          <h2 id="brief-title">What would you take on?</h2>
          <p className={css.sub}>
            Sample briefs from product engineering to customer support, with the evidence an owner
            needs.
          </p>
          <div className={css.choices} role="group" aria-label="Expert specialties">
            {expertBriefs.map(({ area }, i) => (
              <button
                type="button"
                key={area}
                onClick={() => setIndex(i)}
                aria-pressed={index === i}
                aria-controls="expert-brief"
              >
                <span className={css.face} data-person={i} aria-hidden="true" />
                {area}
              </button>
            ))}
          </div>
          <div id="expert-brief" aria-live="polite" className={css.brief}>
            <div className={css.profile}>
              <div>
                <blockquote>{brief.quote}</blockquote>
                <p>
                  {brief.name} · {brief.area}
                </p>
              </div>
            </div>
            <div>
              <p className={css.caption}>
                {brief.project} / {brief.when}
              </p>
              <h3>{brief.title}</h3>
              <p className={css.task}>
                <IconTool />
                <span>
                  <b>Your role.</b> {brief.work}
                </span>
              </p>
              <p className={css.task}>
                <IconCircleCheck />
                <span>
                  <b>Proof it works.</b> {brief.proof}
                </span>
              </p>
              <p className={css.task}>
                <IconUsers />
                <span>
                  <b>Work with</b> {brief.team}
                </span>
              </p>
              <a className={base.link} href="#apply">
                Apply in {brief.area === 'DevOps' ? brief.area : brief.area.toLowerCase()}
                <IconArrowRight size={18} />
              </a>
            </div>
          </div>
        </section>
        <section id="join" className={css.join} aria-labelledby="join-title">
          <div className={welcome.wrap}>
            <h2 id="join-title">How to join ProdUS</h2>
            <ol>
              <li>
                <b>Show your work</b>Choose your specialty and share an example of a problem you
                solved.
              </li>
              <li>
                <b>Agree on the brief</b>After approval, agree on what you’ll own, who you need and
                how the owner will check the result.
              </li>
              <li>
                <b>Hand over the proof</b>Give the team a repeatable test, a recovery plan or a
                guide for the next support shift.
              </li>
            </ol>
            <Link href="/teams" className={base.link}>
              Meet teams <IconArrowRight size={17} />
            </Link>
          </div>
        </section>
        <ExpertApplication brief={brief} />
      </main>
    </div>
  );
}
