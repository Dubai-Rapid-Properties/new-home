#!/usr/bin/env node
/**
 * Reads DRP's live listings from the DRP OS listings feed into
 * data/imported/listings.json, in place of the Property Finder sync. Runs
 * before every build (`prebuild`) and in the deploy workflow's check.
 *
 *   DRP_FEED_URL     https://<DRP OS host>/api/website/listings
 *   DRP_FEED_SECRET  the shared secret (DRP OS: WEBSITE_FEED_SECRET)
 *   DRP_FEED_FORCE=1 accept a feed much smaller than the current file
 *
 * The feed is signed (X-DRP-Signature: t=<unix>,v1=<HMAC-SHA256 of "t.body">);
 * an unsigned, wrongly signed or day-old feed is refused. See DRP OS
 * docs/website-feed.md.
 *
 * Without DRP_FEED_URL it runs scripts/sync-property-finder.mjs as before.
 * Safe by design: if the feed cannot be read or checked, or looks wrong, it
 * keeps the current listings.json and the build carries on.
 */

import { spawnSync } from 'node:child_process';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

// Node's built-in fetch only honours HTTPS_PROXY when NODE_USE_ENV_PROXY is set.
if ((process.env.HTTPS_PROXY || process.env.https_proxy) && !process.env.NODE_USE_ENV_PROXY) {
  const child = spawnSync(process.execPath, process.argv.slice(1), { stdio: 'inherit', env: { ...process.env, NODE_USE_ENV_PROXY: '1' } });
  process.exit(child.status ?? 1);
}

const URL_ = process.env.DRP_FEED_URL?.trim();
const SECRET = process.env.DRP_FEED_SECRET?.trim();
const OUT = new URL('../data/imported/listings.json', import.meta.url);
const META = new URL('../data/imported/drp-feed.json', import.meta.url);
const CLEAN = new URL('../data/imported/clean-photos.json', import.meta.url);
const MAX_AGE_S = 86_400;
const log = (...a) => console.log('[drp-feed]', ...a);

if (!URL_) {
  const child = spawnSync(process.execPath, [new URL('./sync-property-finder.mjs', import.meta.url).pathname], { stdio: 'inherit' });
  process.exit(child.status ?? 0);
}

const TYPES = [
  [/penthouse/, 'Penthouse'],
  [/town ?house/, 'Townhouse'],
  [/villa|compound|bungalow/, 'Villa'],
  [/apartment|flat|duplex|loft|hotel/, 'Apartment'],
];
export const typeOf = (v) => TYPES.find(([re]) => re.test(String(v ?? '').toLowerCase()))?.[1] ?? 'Commercial';
const slugify = (s) =>
  s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').replace(/[\s_]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 90);
/* This site's own photos come back as full addresses: serve them as local files again */
const localPhoto = (src) => src.replace(/^https?:\/\/(www\.)?dubairapidproperties\.com(?=\/media\/)/, '');
const checkedMap = (old) => (old?.map?.exact && !/^-?[\d.]+,\s*-?[\d.]+$/.test(old.map.query) ? old.map : null);

export function verify(body, header, secret, nowS = Date.now() / 1000) {
  const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(header ?? '');
  if (!m || Math.abs(nowS - Number(m[1])) > MAX_AGE_S) return false;
  const want = createHmac('sha256', secret).update(`${m[1]}.${body}`).digest();
  return timingSafeEqual(Buffer.from(m[2], 'hex'), want);
}

/** A feed item as a listings.json row (same fields as the Property Finder sync writes, plus drpId). */
export function toRow(it, old, clean, usedSlugs) {
  if (!it.title || !(it.price > 0) || !it.area) return null;
  let slug = old?.slug ?? it.slug ?? slugify(it.title);
  if (usedSlugs.has(slug)) slug = `${slug}-${slugify(it.ref).slice(-6)}`;
  usedSlugs.add(slug);
  const place = it.map ?? { query: [it.building, it.area, 'Dubai, United Arab Emirates'].filter(Boolean).join(', '), exact: !!it.building };
  return {
    slug,
    ref: it.ref,
    permit: it.permit ?? null,
    permitUrl: old?.permitUrl ?? null,
    title: it.title,
    offering: it.offering === 'rent' ? 'rent' : 'buy',
    price: it.price,
    type: typeOf(it.type || it.title),
    area: it.area,
    building: it.building ?? null,
    beds: it.beds ?? null,
    baths: it.baths ?? null,
    size: it.size ?? null,
    completion: it.completion === 'Off-Plan' ? 'Off-Plan' : 'Ready',
    furnishing: it.furnishing === 'Furnished' || it.furnishing === 'Unfurnished' ? it.furnishing : null,
    listedAt: it.listedAt ?? old?.listedAt ?? new Date().toISOString().slice(0, 10),
    agent: it.agent ?? null,
    /* A cleaned copy replaces the portal's photo, as with the Property Finder sync */
    images: (it.images ?? []).map((u) => localPhoto(clean[u] ?? u)),
    description: it.description ?? [],
    features: it.features ?? [],
    sourceUrl: old?.sourceUrl ?? '',
    map: { ...(checkedMap(old) ?? place), ...(place.near && { near: place.near }) },
    /* DRP OS skips these when the website's JSON is imported, so they never come back as copies */
    drpId: it.drpId,
  };
}

async function main() {
  if (!SECRET) return log('DRP_FEED_SECRET is not set: the feed cannot be checked. Keeping the current listings.json.');
  const meta = JSON.parse(await readFile(META, 'utf8').catch(() => '{}'));
  const res = await fetch(URL_, {
    headers: { accept: 'application/json', 'user-agent': 'drp-website-build/1.0', ...(meta.etag && { 'if-none-match': meta.etag }) },
    signal: AbortSignal.timeout(30_000),
  });
  if (res.status === 304) return log(`not changed since ${meta.generatedAt ?? 'the last read'} (${meta.count ?? '?'} listings).`);
  if (!res.ok) return log(`HTTP ${res.status}; keeping the current listings.json.`);
  const body = await res.text();
  if (!verify(body, res.headers.get('x-drp-signature'), SECRET)) return log('the signature does not match (or is too old); keeping the current listings.json.');
  const feed = JSON.parse(body);
  if (feed.version !== 1 || !Array.isArray(feed.listings)) return log(`unknown feed version ${feed.version}; keeping the current listings.json.`);

  const previous = JSON.parse(await readFile(OUT, 'utf8').catch(() => '[]'));
  const clean = JSON.parse(await readFile(CLEAN, 'utf8').catch(() => '{}'));
  const byRef = new Map(previous.map((p) => [p.ref, p]));
  const usedSlugs = new Set();
  const rows = [];
  let skipped = 0;
  for (const it of feed.listings) {
    const row = toRow(it, byRef.get(it.ref) ?? (it.pfReference ? byRef.get(it.pfReference) : undefined), clean, usedSlugs);
    if (row) rows.push(row); else skipped++;
  }
  if (previous.length >= 20 && rows.length < previous.length / 4 && !process.env.DRP_FEED_FORCE) {
    return log(`${rows.length} usable listings against ${previous.length} before: keeping the current listings.json. Set DRP_FEED_FORCE=1 to accept.`);
  }
  await writeFile(OUT, `${JSON.stringify(rows, null, 1)}\n`);
  await writeFile(META, `${JSON.stringify({ etag: res.headers.get('etag'), generatedAt: feed.generatedAt, count: rows.length }, null, 1)}\n`);
  const added = rows.filter((r) => !byRef.has(r.ref)).length;
  const removed = previous.filter((p) => !rows.some((r) => r.ref === p.ref)).length;
  log(`wrote ${rows.length} listings from DRP OS (${added} new, ${removed} gone${skipped ? `, ${skipped} without a price or area left out` : ''}).`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    /* Never fail the build over the feed: the site keeps its last listings */
    log(`feed failed, keeping the current listings: ${err.message}`);
  });
}
