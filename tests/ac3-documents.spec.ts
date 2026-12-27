import { test, expect } from '@playwright/test';
import { lastAgent, say, startCall, stubSpeech } from './helpers';

const REFUND_DOC = `Refund Policy

Retail products such as shampoo and styling wax can be returned for a full refund within 14 days of purchase with the original receipt.
Services that have already been performed are not refundable, but we will redo a cut free of charge within 7 days if you are unhappy.`;

test('AC3: an uploaded document is cited in answers and stops being used once removed', async ({ page }) => {
  await stubSpeech(page);
  await startCall(page);

  // Before upload: not known
  await say(page, "What's your refund window?");
  await expect(lastAgent(page)).toContainText(/don't know/i);

  await page.getByLabel('Upload document').setInputFiles({
    name: 'refund-policy.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(REFUND_DOC),
  });
  await expect(page.getByTestId('doc-list')).toContainText('refund-policy.txt');

  await say(page, "What's your refund window?");
  await expect(lastAgent(page)).toContainText('14 days');
  const sources = lastAgent(page).getByTestId('sources');
  await expect(sources).toContainText('refund-policy.txt');
  await expect(sources).toContainText('within 14 days of purchase');

  // Follow-up in the same call resolves against the same knowledge
  await page.getByRole('button', { name: 'Remove refund-policy.txt' }).click();
  await expect(page.getByTestId('doc-list')).not.toContainText('refund-policy.txt');

  await say(page, "What's your refund window?");
  await expect(lastAgent(page)).toContainText(/don't know/i);
  await expect(lastAgent(page)).not.toContainText('14 days');
});

test('AC3 (edge): a pasted document can be replaced and the answer follows the new text', async ({ page }) => {
  await stubSpeech(page);
  await startCall(page);
  await page.getByLabel('Document name').fill('Loyalty card');
  await page.getByLabel('Document text').fill('Our loyalty card gives you a free beard trim after every 6 paid visits.');
  await page.getByRole('button', { name: 'Add document' }).click();
  await expect(page.getByTestId('doc-list')).toContainText('Loyalty card');

  await say(page, 'How does the loyalty card work?');
  await expect(lastAgent(page)).toContainText('6 paid visits');

  await page.getByRole('button', { name: 'Replace Loyalty card' }).click();
  await page.getByLabel('Document text').fill('Our loyalty card gives you a free beard trim after every 10 paid visits.');
  await page.getByRole('button', { name: 'Save replacement' }).click();

  await say(page, 'How does the loyalty card work?');
  await expect(lastAgent(page)).toContainText('10 paid visits');
  await expect(lastAgent(page)).not.toContainText('6 paid visits');
});

/** Builds a minimal one-page PDF with a text layer. */
function makePdf(text: string): Buffer {
  const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

test('AC3 (edge): a PDF policy is extracted and cited', async ({ page }) => {
  await stubSpeech(page);
  await startCall(page);
  await page.getByLabel('Upload document').setInputFiles({
    name: 'gift-voucher-terms.pdf',
    mimeType: 'application/pdf',
    buffer: makePdf('Gift vouchers are valid for 12 months from the date of issue.'),
  });
  await expect(page.getByTestId('doc-list')).toContainText('gift-voucher-terms.pdf');
  await say(page, 'How long are gift vouchers valid?');
  await expect(lastAgent(page)).toContainText('12 months');
  await expect(lastAgent(page).getByTestId('sources')).toContainText('gift-voucher-terms.pdf');
});
