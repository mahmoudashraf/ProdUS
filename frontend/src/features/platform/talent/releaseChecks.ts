export const releaseChecks = [
  {
    id: 'journey',
    title: 'Check the main user journey',
    partner: 'Product & QA',
    image: 'profile-back-1.png',
    outcome: 'A first-time user can complete the main task on a phone and a desktop without help.',
    steps: [
      'Choose one real goal, such as completing a booking. Agree what success looks like.',
      'Ask a teammate to start with a clean account and complete the task without coaching.',
      'Repeat on a small screen. Pause halfway, return and check that progress survives.',
    ],
    proof:
      'Share the device, steps and result for each run, with a redacted screenshot of the final state. Note where anyone got stuck.',
  },
  {
    id: 'speed',
    title: 'Make a slow screen faster',
    partner: 'Engineering & performance',
    image: 'profile-back-8.png',
    outcome:
      'The slowest part of a key flow meets an agreed response time without changing the results.',
    steps: [
      'Choose the slow interaction and agree a response time target with the product owner.',
      'Time repeated runs on the same device, network and test dataset before and after the change.',
      'Have a teammate compare the results and repeat the check on a larger dataset.',
    ],
    proof:
      'Return the target, dataset size, before and after measurements and whether the same results appeared in the same order.',
  },
  {
    id: 'recovery',
    title: 'Rehearse a rollback',
    partner: 'Delivery & operations',
    image: 'profile-back-12.png',
    outcome:
      'The release team can restore the last working version in a test environment and confirm the key user journey still works.',
    steps: [
      'Agree when to roll back, who decides and who checks the restored version.',
      'In a disposable test environment, rehearse the documented recovery steps using test data.',
      'Ask a teammate to repeat the main task and check that saved data is still present.',
    ],
    proof:
      'Record the versions, elapsed recovery time, user journey result and any data differences. Identify the owner of any remaining issue.',
  },
];

export const releaseCheck = (id: string | null | undefined) => releaseChecks.find(c => c.id === id);
export type ReleaseCheck = (typeof releaseChecks)[number];
export const checkText = (c: ReleaseCheck) =>
  [c.title, c.outcome, ...c.steps.map((s, i) => i + 1 + '. ' + s), 'Evidence: ' + c.proof].join(
    '\n'
  );
export const invitationText = (c: ReleaseCheck) =>
  'Can you help us with this release check?\n' + c.outcome + '\n\n' + c.proof;
