import { expect, jest, test } from '@jest/globals';
import '@testing-library/jest-dom/jest-globals';
import { fireEvent, render, screen } from '@testing-library/react';

import { Capacity, CostsForm } from '../journey/Capacity';
import { FormMemory } from '../journey/Controls';
import type { Context, Entry, Fields } from '../journey/journey';

const goal: Entry = {
  kind: 'goal',
  command: 'g',
  time: 1,
  version: 1,
  data: { goal: 'Can we expand?', audience: 'Studios', revision: 'v3' },
};
function costs(version: number, changes: Fields = {}): Entry {
  return {
    kind: 'costs',
    command: 'e' + version,
    time: version,
    version,
    data: {
      currency: 'USD',
      period: 'December',
      basis: 'forecast',
      workflow: 'Collect files',
      customers: 20,
      capacity: 720,
      minutes: 45,
      shared: 240,
      price: 4900,
      fixed: 10000,
      variable: 800,
      hourly: 3000,
      stressVariable: 1400,
      stressMinutes: 90,
      sources: 'Estimates',
      exclusions: 'Tax',
      missing: [],
      base: {
        customers: 20,
        cash: 72000,
        afterTime: 15000,
        minutes: 1140,
        over: 420,
        supportMinutes: 900,
        overheadMinutes: 240,
        timeLimit: 10,
        maxMinutes: 24,
      },
      stress: {
        customers: 20,
        cash: 60000,
        afterTime: -42000,
        minutes: 2040,
        over: 1320,
        timeLimit: 5,
      },
      ...changes,
    },
  };
}
function context(...entries: Entry[]): Context {
  return {
    busy: false,
    page: 'costs',
    go: jest.fn(),
    save: jest.fn(),
    j: {
      entries: [goal, ...entries],
      version: entries.at(-1)?.version ?? 1,
      id: 'j',
      product: null,
      flags: {
        enabled: true,
        help: false,
        drafts: true,
        assistance: false,
        execution: false,
        reassessment: false,
      },
    },
  };
}
function fill(label: RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}
function select(label: RegExp, option: RegExp) {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: label }));
  fireEvent.click(screen.getByRole('option', { name: option }));
}

test('manual monthly form uses minor units, preserves zero, omits unknowns and never sends calculated fields', () => {
  const ctx = context();
  render(<CostsForm {...ctx} />);
  expect(screen.getByText(/Can we expand/)).toBeVisible();
  fill(/^Month/, 'December');
  fill(/^Paying customers/, '0');
  fill(/^Fixed costs/, '2.55');
  fill(/^Which inputs/, 'Invoice');
  fill(/^Excluded costs/, 'Tax');
  expect(ctx.save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Calculate and save'));
  expect(ctx.save).toHaveBeenCalledWith(
    'costs',
    {
      currency: 'USD',
      basis: 'forecast',
      period: 'December',
      customers: 0,
      fixed: 255,
      sources: 'Invoice',
      exclusions: 'Tax',
    },
    'calculated'
  );
});

test('an explicit old snapshot can be edited without mutating it; busy disables saving', () => {
  const source = costs(2);
  const ctx = context(source, costs(3, { price: 2500 }));
  const view = render(<CostsForm {...ctx} source={source} busy />);
  expect(screen.getByText('Calculate and save')).toBeDisabled();
  expect(screen.getByLabelText('Price per customer')).toHaveValue(49);
  fill(/^Price per customer/, '60');
  view.rerender(<CostsForm {...ctx} source={source} />);
  fireEvent.click(screen.getByText('Calculate and save'));
  const sent = jest.mocked(ctx.save).mock.calls[0]![1];
  expect(sent.price).toBe(6000);
  expect(sent.base).toBeUndefined();
  expect(source.data.price).toBe(4900);
  select(/Start from/, /3. December/);
  expect(screen.getByLabelText('Price per customer')).toHaveValue(25);
});

test('monthly log never relabels forecast costs or stress as observed and supports a separate trial', () => {
  const ctx = context(costs(2));
  const memory = { drafts: new Map<string, Fields>(), step: 'costs', question: jest.fn() };
  const form = (
    <FormMemory.Provider value={memory}>
      <CostsForm {...ctx} />
    </FormMemory.Provider>
  );
  const view = render(form);
  select(/Basis/, /Actual/);
  expect(screen.getByLabelText('Fixed costs')).toHaveValue(null);
  fill(/^Total support minutes/, '813');
  fill(/^Shared minutes/, '90');
  fireEvent.click(screen.getByText(/Onboarding, acquisition/));
  fill(/^Onboarding minutes/, '60');
  fill(/^Minutes already paid/, '30');
  fill(/^Which inputs/, 'Time log');
  fill(/^What changed/, 'Two handoffs repeated');
  select(/Basis/, /Forecast/);
  expect(screen.getByLabelText('Fixed costs')).toHaveValue(100);
  select(/Basis/, /Actual/);
  expect(screen.getByLabelText('Fixed costs')).toHaveValue(null);
  fireEvent.click(screen.getByText('Log a customer task'));
  expect(ctx.go).toHaveBeenCalledWith('trial');
  expect(ctx.save).not.toHaveBeenCalled();
  view.unmount();
  render(form);
  expect(screen.getByLabelText('Total support minutes')).toHaveValue(813);
  fireEvent.click(screen.getByText('Calculate and save'));
  expect(ctx.save).toHaveBeenCalledWith(
    'costs',
    {
      basis: 'actual',
      currency: 'USD',
      period: 'December',
      workflow: 'Collect files',
      exclusions: 'Tax',
      supportMinutes: 813,
      shared: 90,
      onboardingMinutes: 60,
      paidMinutes: 30,
      sources: 'Time log',
      observations: 'Two handoffs repeated',
    },
    'calculated'
  );
});

test('scope change never preloads a stale entry, even via a link', () => {
  const stale = costs(2);
  const ctx = context(stale, { ...goal, version: 3 });
  render(<CostsForm {...ctx} source={stale} />);
  expect(screen.queryByText(/December/)).not.toBeInTheDocument();
  expect(screen.getByLabelText('Price per customer')).toHaveValue(null);
});

test('busy and base limits use server results and preserve the owner walkthrough', () => {
  const ctx = context(costs(2));
  render(<Capacity {...ctx} page="calculated" />);
  expect(screen.getByText('$150.00 after unpaid time')).toBeVisible();
  expect(screen.getByText('-$420.00 after unpaid time')).toBeVisible();
  expect(screen.getByText('34 h needed · 22 h over capacity')).toBeVisible();
  expect(screen.getByText(/shortfall grows from 7 hours to 22 hours over capacity/)).toBeVisible();
  expect(screen.getByText('Time limit: 10 customers')).toBeVisible();
  expect(screen.getByText('Time limit: 5 customers')).toBeVisible();
  expect(screen.getByText(/24 min per customer/)).toBeVisible();
  fireEvent.click(screen.getByText('Review launch decision'));
  expect(ctx.go).toHaveBeenCalledWith('decision');
});

test('actuals compare to the same month forecast and last comparable log, not intervening snapshots', () => {
  const ctx = context(
    costs(2),
    costs(3, { period: 'November', basis: 'actual' }),
    costs(4, { customers: 5 }),
    costs(5, { currency: 'GBP' }),
    costs(6, { workflow: 'Approve files' }),
    costs(7, { period: 'January' }),
    costs(8, { exclusions: 'Staff' }),
    costs(9, {
      basis: 'actual',
      observations: 'Support backlog',
      base: undefined,
      stress: undefined,
      basePartial: { minutes: 1200, over: 480, supportMinutes: 960 },
      missing: ['fixed'],
    })
  );
  render(<Capacity {...ctx} page="calculated" />);
  expect(screen.getByText(/Compared with 2. December/)).toBeVisible();
  expect(screen.getByText(/Compared with 3. November/)).toBeVisible();
  expect(screen.getAllByText(/Compared with/)).toHaveLength(2);
  expect(screen.getAllByText('Support: 15 h to 16 h')).toHaveLength(2);
  expect(screen.getByText('Support backlog')).toBeVisible();
  expect(screen.queryByText(/\$0.00|Within capacity/)).toBeNull();
  fireEvent.click(screen.getByText('Edit a copy of version 2'));
  expect(ctx.go).toHaveBeenCalledWith('costs:2');
});

test('review shows stress-only changes at matched volumes and flags months with no comparable observations', () => {
  const view = render(
    <Capacity
      {...context(
        costs(2),
        costs(3, {
          stress: { customers: 20, minutes: 2160, over: 1440, overBudget: 1400 },
        })
      )}
      page="calculated"
    />
  );
  expect(screen.getByText('$14.00 over spending limit')).toBeVisible();
  fireEvent.click(screen.getByText('Compare busy months'));
  expect(screen.getByText('Total time: 34 h to 36 h')).toBeVisible();
  const log = {
    basis: 'actual',
    base: undefined,
    stress: undefined,
    basePartial: { customers: 20 },
    onboardingMinutes: 120,
  };
  view.rerender(<Capacity {...context(costs(2, log), costs(3, log))} page="calculated" />);
  expect(screen.getByText('No comparable figures yet.')).toBeVisible();
  expect(screen.getByText('Onboarding: 2 h')).toBeVisible();
});
