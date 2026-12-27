import { test, expect } from '@playwright/test';
import { lastAgent, say, spoken, startCall, stubSpeech } from './helpers';

test('AC1: typed booking is confirmed, spoken back, and on the dashboard after reload', async ({ page }) => {
  await stubSpeech(page);
  await startCall(page);

  await say(page, "I'd like to book a cut Friday at 3");
  // FR9: repeats details and asks to confirm before writing
  await expect(lastAgent(page)).toContainText('Classic Cut');
  await expect(lastAgent(page)).toContainText('3:00 PM');
  await expect(lastAgent(page)).toContainText(/shall I book/i);

  await say(page, 'yes please');
  await expect(lastAgent(page)).toContainText(/you're booked/i);
  const reply = await lastAgent(page).innerText();
  const ref = reply.match(/BK-\d+/)?.[0];
  expect(ref).toBeTruthy();

  // FR2: the confirmation was handed to speech synthesis
  await expect.poll(async () => (await spoken(page)).join(' | ')).toContain(ref!);

  await page.getByRole('button', { name: 'End call' }).click();

  await page.goto('/dashboard');
  await page.reload();
  const appts = page.getByTestId('appointments');
  await expect(appts).toContainText(ref!);
  await expect(appts).toContainText('Classic Cut');
  await expect(appts).toContainText('3:00 PM');

  const log = page.getByTestId('tool-log');
  await expect(log).toContainText('check_slots');
  await expect(log).toContainText('book_appointment');

  const calls = page.getByTestId('calls');
  await expect(calls).toContainText(/booked/i);
  await calls.getByText('Transcript').first().click();
  await expect(calls).toContainText("I'd like to book a cut Friday at 3");
});
