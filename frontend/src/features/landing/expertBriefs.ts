export const expertBriefs = [
  {
    area: 'Product engineering',
    project: 'Booking app',
    when: 'Before launch',
    title: 'Stop two guests booking the last room.',
    work: 'Make the reservation atomic and give the second guest a clear “unavailable” message.',
    proof: 'Run two requests together. Show one confirmation and one booking in the database.',
    team: 'a QA engineer to turn the race into a repeatable test.',
    question: 'Describe a customer flow you repaired across the interface and the backend.',
    example:
      'A public pull request or a redacted test showing the failure before your fix and the result afterward.',
    name: 'Omar',
    quote: '“The second guest needs a clear answer, not a second booking.”',
  },
  {
    area: 'Security',
    project: 'Client portal',
    when: 'Access review',
    title: 'Keep client invoices private.',
    work: 'Review access rules for invoice downloads. Make sure each account can open only its own invoices.',
    proof:
      'Show that the owner can still download an invoice and a second test account is denied access.',
    team: 'a backend engineer to add permission checks to automated tests.',
    question: 'Describe an access-control issue you helped a product team resolve.',
    example:
      'A redacted permissions matrix and a regression test. Leave out client data, credentials and private reports.',
    name: 'Amara',
    quote: '“Let’s check what each person is actually allowed to see.”',
  },
  {
    area: 'Architecture',
    project: 'Online store',
    when: 'Scaling up',
    title: 'Keep checkout open when email is down.',
    work: 'Separate order confirmation from email delivery so one slow provider cannot stall a sale.',
    proof:
      'Demonstrate a completed order during an email outage and a single receipt after recovery.',
    team: 'a product engineer to agree on what a buyer sees while delivery is pending.',
    question:
      'Describe a design decision you made, which alternatives you considered and the trade-off you accepted.',
    example: 'A simplified system diagram, a decision record and a recovery test.',
    name: 'Ravi',
    quote: '“An email outage shouldn’t take checkout down with it.”',
  },
  {
    area: 'DevOps',
    project: 'Scheduling platform',
    when: 'Release readiness',
    title: 'Give the team a safe way back.',
    work: 'Automate deployment checks and define when to roll back a release that fails to start.',
    proof:
      'Rehearse a failed release in staging. Record the rollback and verify that prior bookings still load.',
    team: 'the on-call engineer to document when to intervene and who to notify.',
    question: 'Walk through a deployment or recovery process you made safer.',
    example: 'An anonymized release checklist, rollback procedure and rehearsal log.',
    name: 'Sofia',
    quote: '“Your first rollback shouldn’t be during an incident.”',
  },
  {
    area: 'Support',
    project: 'Subscription app',
    when: 'After launch',
    title: 'Help customers who paid but still have no access.',
    work: 'Triage reports, check payment and activation status, and help the customer without asking them to pay again.',
    proof:
      'Walk through a sample ticket from first reply to restored access and a confirmed resolution.',
    team: 'the billing engineer on an escalation guide for cases the support team cannot resolve.',
    question:
      'Explain how you handled a recurring customer problem and helped the next shift resolve it.',
    example: 'A sample response, an escalation checklist and a redacted resolution note.',
    name: 'Jin',
    quote: '“People deserve an answer before they try paying twice.”',
  },
] as const;
