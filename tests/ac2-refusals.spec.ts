import { test, expect } from '@playwright/test';
import { lastAgent, say, startCall, stubSpeech } from './helpers';

test('AC2: past time and taken slot are refused with a reason and alternatives', async ({ page }) => {
  await stubSpeech(page);
  await startCall(page);

  // Past time
  await say(page, 'Book a classic cut yesterday at 3pm');
  await expect(lastAgent(page)).toContainText(/already passed/i);
  await expect(lastAgent(page)).toContainText(/available/i);
  await expect(lastAgent(page).getByTestId('alternatives')).toBeVisible();

  // Outside opening hours
  await say(page, 'Book a classic cut Saturday at 8pm');
  await expect(lastAgent(page)).toContainText(/outside our opening hours/i);
  await expect(lastAgent(page).getByTestId('alternatives')).toBeVisible();

  // Take Friday 3pm, then try to double-book it
  await say(page, 'Book a beard trim Friday at 3pm');
  await say(page, 'yes');
  await expect(lastAgent(page)).toContainText(/you're booked/i);

  await say(page, 'I want to book a kids cut Friday at 3pm');
  await expect(lastAgent(page)).toContainText(/already booked/i);
  const alts = lastAgent(page).getByTestId('alternatives');
  await expect(alts).toBeVisible();
  await expect(alts).not.toContainText('3:00 PM');

  // Rejections are visible in the tool log with their validation result
  await page.goto('/dashboard');
  await expect(page.getByTestId('tool-log')).toContainText(/rejected/i);
});
