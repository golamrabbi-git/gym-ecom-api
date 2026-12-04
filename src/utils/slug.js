import crypto from 'node:crypto';

// "Protein & Supplements" -> "protein-supplements". Accents are dropped; other scripts fall back to `fallback`.
export const slugify = (text, fallback = 'item') =>
  text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90) || fallback;

// First free slug among base, base-2, base-3, ... according to `exists(slug)`.
// A concurrent create can still take the same slug; the unique index then answers 409.
export const uniqueSlug = async (base, exists) => {
  for (let n = 1; n < 1000; n += 1) {
    const candidate = n === 1 ? base : `${base}-${n}`;
    if (!(await exists(candidate))) return candidate;
  }
  return `${base}-${crypto.randomUUID().slice(0, 8)}`;
};

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
