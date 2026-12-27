import { test, expect } from '@playwright/test';
import { lastAgent, say, startCall, stubSpeech } from './helpers';

test('AC5: with no model key, booking, reschedule, cancel, cited answer and handoff all work', async ({ page }) => {
  await stubSpeech(page);
  await startCall(page);
  await expect(page.getByText('Choose a provider and paste your API key in Settings to enable live AI.')).toBeVisible();

  // Book
  await say(page, 'Book a classic cut Thursday at 11am');
  await say(page, 'yes');
  await expect(lastAgent(page)).toContainText(/you're booked/i);
  const ref = (await lastAgent(page).innerText()).match(/BK-\d+/)![0];

  // Reschedule (follow-up uses the appointment from earlier in the call)
  await say(page, 'Can I move it to Thursday at 2pm?');
  await expect(lastAgent(page)).toContainText(/confirm/i);
  await expect(lastAgent(page)).toContainText('2:00 PM');
  await say(page, 'yes');
  await expect(lastAgent(page)).toContainText(/moved/i);

  // Cited knowledge answer from a seeded document
  await say(page, 'Is there parking nearby?');
  await expect(lastAgent(page).getByTestId('sources')).toBeVisible();
  await expect(lastAgent(page).getByTestId('sources')).toContainText('Studio FAQ');

  // Cancel
  await say(page, `Please cancel ${ref}`);
  await expect(lastAgent(page)).toContainText(/shall I cancel/i);
  await say(page, 'yes');
  await expect(lastAgent(page)).toContainText(/cancelled/i);

  // Handoff on request
  await say(page, 'I want to speak to a real person');
  await expect(lastAgent(page)).toContainText(/HO-\d+/);

  await page.goto('/dashboard');
  const appts = page.getByTestId('appointments');
  await expect(appts).toContainText(ref);
  await expect(appts).toContainText(/cancelled/i);
  const log = page.getByTestId('tool-log');
  for (const t of ['reschedule_appointment', 'cancel_appointment', 'search_knowledge', 'create_handoff']) {
    await expect(log).toContainText(t);
  }
});

test('AC5 (edge): follow-up context, prices, hours and declined confirmation', async ({ page }) => {
  await stubSpeech(page);
  await startCall(page);
  await say(page, 'How much is a beard trim?');
  await expect(lastAgent(page)).toContainText('$18');
  await say(page, 'Great, book that for Saturday at 10am');
  await expect(lastAgent(page)).toContainText('Beard Trim');
  await say(page, 'no');
  await expect(lastAgent(page)).toContainText(/won't book/i);

  await say(page, 'What are your opening hours?');
  await expect(lastAgent(page)).toContainText(/Sunday.*closed/i);

  await page.goto('/dashboard');
  await expect(page.getByTestId('appointments')).not.toContainText('Beard Trim');
});

test('AC5 (edge): a tool switched off on the dashboard is refused and logged', async ({ page }) => {
  await stubSpeech(page);
  await page.goto('/dashboard');
  const switches = page.getByTestId('tool-switches');
  await switches.getByRole('checkbox', { name: 'book_appointment' }).uncheck();
  await expect(switches.getByRole('checkbox', { name: 'book_appointment' })).not.toBeChecked();
  await expect(switches.getByTestId('switch-status')).toHaveText('Saved');

  await startCall(page);
  await say(page, 'Book a classic cut Friday at 4pm');
  await say(page, 'yes');
  await expect(lastAgent(page)).toContainText(/switched off/i);
  await page.goto('/dashboard');
  await expect(page.getByTestId('tool-log')).toContainText(/disabled/i);
  await expect(page.getByTestId('appointments')).not.toContainText('BK-');
});
