import { test, expect } from '@playwright/test';
import { say, startCall, stubSpeech } from './helpers';

test('BYOK: without a key the AI summary shows the settings hint (shared fallback off in tests)', async ({ page }) => {
  await stubSpeech(page);
  await startCall(page);
  await say(page, 'What are your opening hours?');
  await page.getByRole('button', { name: 'End call' }).click();
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'AI summary' }).first().click();
  await expect(page.getByText('Choose a provider and paste your API key in Settings to enable live AI.').first()).toBeVisible();
});

test('BYOK: settings saves one blob; mock provider makes the AI summary work', async ({ page }) => {
  await page.goto('/settings');
  await page.getByLabel('Provider').selectOption('openai');
  await expect(page.getByText('OpenAI API key')).toBeVisible();
  await page.getByLabel('OpenAI API key').fill('sk-test-not-real');
  await page.getByLabel('Model').selectOption('gpt-4o');
  await page.getByRole('button', { name: 'Save' }).click();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('byok') || 'null'));
  expect(saved).toEqual({ provider: 'openai', apiKey: 'sk-test-not-real', model: 'gpt-4o' });
  await page.getByRole('button', { name: 'Clear' }).click();
  expect(await page.evaluate(() => localStorage.getItem('byok'))).toBeNull();

  await stubSpeech(page);
  await page.addInitScript(() =>
    localStorage.setItem('byok', JSON.stringify({ provider: 'mock', apiKey: 'test', model: 'mock' })),
  );
  await startCall(page);
  await expect(page.getByText(/Live AI: mock/i)).toBeVisible();
  const reply = await say(page, 'What are your opening hours?');
  expect(reply).toMatch(/Sunday/);
  await page.getByRole('button', { name: 'End call' }).click();
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'AI summary' }).first().click();
  await expect(page.getByTestId('ai-summary').first()).toContainText('Mock AI summary');
});
