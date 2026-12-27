import { expect, type Page } from '@playwright/test';

/** Records every utterance the app hands to speechSynthesis, so tests can assert what was spoken. */
export async function stubSpeech(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __spoken: string[] };
    w.__spoken = [];
    const synth = window.speechSynthesis;
    if (!synth) return;
    synth.speak = (u: SpeechSynthesisUtterance) => {
      w.__spoken.push(u.text);
      setTimeout(() => {
        u.onstart?.(new Event('start') as SpeechSynthesisEvent);
        u.onend?.(new Event('end') as SpeechSynthesisEvent);
      }, 10);
    };
  });
}

export async function spoken(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken ?? []);
}

export async function startCall(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start call' }).click();
  await expect(page.getByTestId('turn-agent').first()).toBeVisible();
}

/** Types a caller turn and waits for the receptionist's reply; returns the reply text. */
export async function say(page: Page, text: string): Promise<string> {
  const before = await page.getByTestId('turn-agent').count();
  await page.getByLabel('Type to the receptionist').fill(text);
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByTestId('turn-agent')).toHaveCount(before + 1);
  return (await page.getByTestId('turn-agent').last().innerText()).trim();
}

export function lastAgent(page: Page) {
  return page.getByTestId('turn-agent').last();
}
