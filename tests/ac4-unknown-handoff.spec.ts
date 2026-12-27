import { test, expect } from '@playwright/test';
import { lastAgent, say, startCall, stubSpeech } from './helpers';

test("AC4: an out-of-knowledge question gets \"I don't know\" plus a human offer, and the handoff is recorded", async ({ page }) => {
  await stubSpeech(page);
  await startCall(page);

  await say(page, 'Do you repair vintage motorcycle engines?');
  await expect(lastAgent(page)).toContainText(/don't know/i);
  await expect(lastAgent(page)).toContainText(/connect you with a person|team member/i);
  await expect(lastAgent(page).getByTestId('sources')).toHaveCount(0);
  await expect(lastAgent(page)).not.toContainText(/motorcycle/i);

  await say(page, 'Yes, get me a human');
  await expect(lastAgent(page)).toContainText(/HO-\d+/);

  await page.goto('/dashboard');
  const handoffs = page.getByTestId('handoffs');
  await expect(handoffs).toContainText(/HO-\d+/);
  await expect(handoffs).toContainText(/open/i);
  await expect(handoffs).toContainText('vintage motorcycle');

  // Status is editable
  await expect(handoffs.getByTestId('handoff-status').first()).toHaveText('open');
  await handoffs.getByRole('button', { name: /mark resolved/i }).first().click();
  await expect(handoffs.getByTestId('handoff-status').first()).toHaveText('resolved');
});

test('AC4 (edge): a complex matter matching a handoff rule is escalated automatically', async ({ page }) => {
  await stubSpeech(page);
  await page.goto('/dashboard');
  const rules = page.getByTestId('handoff-rules');
  await rules.getByLabel('Rule keyword').fill('wedding party');
  await rules.getByLabel('Rule reason').fill('Group bookings are quoted by the manager');
  await rules.getByRole('button', { name: 'Add rule' }).click();
  await expect(rules).toContainText('wedding party');

  await startCall(page);
  await say(page, 'Can you do hair for my wedding party of eight?');
  await expect(lastAgent(page)).toContainText(/HO-\d+/);
  await page.goto('/dashboard');
  await expect(page.getByTestId('handoffs')).toContainText('Group bookings are quoted by the manager');
});
