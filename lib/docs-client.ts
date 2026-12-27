'use client';
import { EMPTY_DOCS, type VisitorDocs } from './docs';

const KEY = 'rx-docs';

export function loadDocs(): VisitorDocs {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as VisitorDocs | null;
    if (v && Array.isArray(v.added) && v.overrides) return v;
  } catch {
    /* ignore */
  }
  return EMPTY_DOCS;
}

export function saveDocs(v: VisitorDocs) {
  localStorage.setItem(KEY, JSON.stringify(v));
  window.dispatchEvent(new Event('rx-docs'));
}
