#!/usr/bin/env node
/**
 * Every off-plan project in Dubai, from Property Finder's New Projects pages
 * (propertyfinder.ae/en/new-projects), into data/market/pf-projects.json.
 * data/offPlan.ts adds the ones D|R|P has not listed itself to the site.
 *
 *   npm run sync:pf-projects            refresh (details older than six days)
 *   npm run sync:pf-projects -- --all   refetch every project's details
 *
 * Reads the public pages, as a visitor's browser would: first the listing
 * (about 125 pages, 24 projects each), then each Dubai project's own page for
 * its description, photos, unit types and payment plan. Takes 10-20 minutes,
 * so it runs weekly (.github/workflows/sync-pf-projects.yml) or by hand, not
 * before every build.
 *
 * Safe by design: if Property Finder fails or returns too few projects, the
 * current file is kept.
 */

import { spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';

// Node's built-in fetch only honours HTTPS_PROXY when NODE_USE_ENV_PROXY is set.
if ((process.env.HTTPS_PROXY || process.env.https_proxy) && !process.env.NODE_USE_ENV_PROXY) {
  const child = spawnSync(process.execPath, process.argv.slice(1), {
    stdio: 'inherit',
    env: { ...process.env, NODE_USE_ENV_PROXY: '1' },
  });
  process.exit(child.status ?? 1);
}

const ORIGIN = 'https://www.propertyfinder.ae';
const OUT = new URL('../data/market/pf-projects.json', import.meta.url);
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36';
/* Every project's page is reread on each weekly run: its construction progress and inspection date are only there */
const REFRESH_AFTER_MS = 6 * 24 * 3600_000;
const CONCURRENCY = 4;
/* A run that finds fewer than this many keeps the current file */
const MIN_PROJECTS = 500;
/*
 * A project that drops out of the listing keeps its page while its own page on
 * Property Finder still shows it off-plan: on 14 Dec 2026 the listing lost 517
 * Dubai projects in one week, all still under construction, and their pages
 * here went to 404. One whose page cannot be read is kept this many days.
 */
const MISSING_GRACE_DAYS = 28;
/*
 * A project Property Finder has taken down stays on the site as off-plan
 * until it is marked completed or this long after its delivery date
 * (handovers often slip; a passed date alone doesn't make it completed).
 */
const DELIVERY_GRACE_MONTHS = 6;
/*
 * More removals than this in one run looks like Property Finder trouble, not
 * real news: the run stops without saving and the workflow raises an alert.
 * Allow it for one run with --allow-removals (or PF_ALLOW_REMOVALS=1).
 */
const MAX_REMOVALS = 20;
const ALLOW_REMOVALS = process.argv.includes('--allow-removals') || process.env.PF_ALLOW_REMOVALS === '1';
/* Projects taken off the site, so their old addresses redirect (scripts/legacy-redirects.mjs) */
const RETIRED = new URL('../data/market/pf-retired.json', import.meta.url);
/* Dubai Land Department's progress per project (scripts/sync-construction.mjs) */
const CONSTRUCTION = new URL('../data/market/construction.json', import.meta.url);
const ALL = process.argv.includes('--all');

const log = (...a) => console.log('[pf-projects]', ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function nextData(path) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(ORIGIN + path, { headers: { 'User-Agent': UA, Accept: 'text/html' } });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const html = await res.text();
      const json = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
      if (!json) throw new Error('no page data');
      return JSON.parse(json).props.pageProps;
    } catch (err) {
      if (attempt >= 4) throw new Error(`${path}: ${err.message}`);
      await sleep(2000 * attempt);
    }
  }
}

/* ---------- Text helpers ---------- */

const decode = (s) =>
  s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&rsquo;|&lsquo;/g, '’')
    .replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');

/** Up to `max` characters, ending on a full sentence where there is one. */
function clip(text, max = 450) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = cut.lastIndexOf('. ');
  return end > max / 2 ? cut.slice(0, end + 1) : `${cut.replace(/\s+\S*$/, '')}…`;
}

/** The description's first paragraphs as plain text: no headings, lists or empty lines. */
function paragraphs(html, count = 4) {
  return [...(html ?? '').matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)]
    .map((m) => decode(m[1].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim())
    .filter((t) => t.length >= 60 && !/:$/.test(t))
    .slice(0, count)
    .map((t) => clip(t, 600));
}

/** "70/30": paid before handover / on and after handover, from the first plan. */
function paymentPlan(plans) {
  const phases = plans?.[0]?.phases;
  if (!phases?.length) return null;
  const total = phases.reduce((n, p) => n + (Number(p.value) || 0), 0);
  if (total < 95 || total > 105) return null;
  const after = phases
    .filter((p) => /handover/.test(p.label))
    .reduce((n, p) => n + (Number(p.value) || 0), 0);
  const before = Math.round(total - after);
  return `${before}/${Math.round(after)}`;
}

/** The first plan's stages as percentages: [on booking, during construction, on and after handover]. */
function schedule(plans) {
  const phases = plans?.[0]?.phases;
  if (!phases?.length) return null;
  const sum = (re) => Math.round(phases.filter((p) => re.test(p.label)).reduce((n, p) => n + (Number(p.value) || 0), 0));
  const stages = [sum(/down_payment|booking/), sum(/during_construction/), sum(/handover/)];
  const total = stages.reduce((a, b) => a + b, 0);
  return total >= 95 && total <= 105 ? stages : null;
}

/**
 * Each unit type the developer sells, with its starting price and size range
 * (sq ft): from the page's unit table, one row per property type and bedrooms.
 */
function unitsOf(groups) {
  const rows = [];
  for (const g of groups ?? [])
    for (const u of g.units ?? [])
      for (const l of u.list ?? []) {
        if (!Number.isInteger(l.bedrooms) || l.bedrooms < 0 || l.bedrooms > 12) continue;
        const sizes = [l.areaFrom, l.areaTo, ...(l.layouts ?? []).map((x) => x.area)].map(Number).filter((n) => n > 0);
        const row = { type: String(u.propertyType ?? 'apartment').toLowerCase(), beds: l.bedrooms };
        if (Number(l.startingPrice) > 0) row.from = Number(l.startingPrice);
        if (sizes.length) {
          row.size = [Math.round(Math.min(...sizes)), Math.round(Math.max(...sizes))];
        }
        const baths = [l.bathroomsFrom, l.bathroomsTo].map(Number).filter((n) => n > 0);
        if (baths.length) row.baths = [Math.min(...baths), Math.max(...baths)];
        if (Number(l.totalUnits) > 0) row.count = Number(l.totalUnits);
        rows.push(row);
      }
  /* One row per type and bedrooms: the lowest price, the widest size range */
  const merged = new Map();
  for (const r of rows) {
    const key = `${r.type}:${r.beds}`;
    const m = merged.get(key);
    if (!m) merged.set(key, r);
    else {
      if (r.from && (!m.from || r.from < m.from)) m.from = r.from;
      if (r.size) m.size = m.size ? [Math.min(m.size[0], r.size[0]), Math.max(m.size[1], r.size[1])] : r.size;
      if (r.baths) m.baths = m.baths ? [Math.min(m.baths[0], r.baths[0]), Math.max(m.baths[1], r.baths[1])] : r.baths;
      if (r.count) m.count = (m.count ?? 0) + r.count;
    }
  }
  return [...merged.values()].sort((a, b) => a.type.localeCompare(b.type) || a.beds - b.beds);
}

const bedroomsOf = (units, listed) => {
  const fromUnits = (units ?? []).flatMap((g) => (g.units ?? []).flatMap((u) => (u.list ?? []).map((l) => l.bedrooms)));
  const all = [...fromUnits, ...(listed ?? []).map(Number)].filter((n) => Number.isInteger(n) && n >= 0 && n <= 12);
  return [...new Set(all)].sort((a, b) => a - b);
};

const typesOf = (types) => [...new Set((types ?? []).map((t) => String(t).toLowerCase()))];

/**
 * Photos are kept as just their file key: the rest of the address is the same
 * for every photo of a project (data/offPlan.ts puts it back), and the file is
 * bundled into the site's server code, which has a size limit.
 */
const shortImage = (id, url) =>
  url.match(new RegExp(`^https://new-projects-media\\.propertyfinder\\.com/project/${id}/gallery/image/([^/]+)/medium\\.webp$`))?.[1] ?? url;

/** The master plan drawing's file key (under master_plan/image/) */
const masterPlanKey = (id, images, plan) => {
  const url = plan?.image ?? images.find((i) => i.type === 'master-plan')?.source;
  return url?.match(new RegExp(`/project/${id}/master_plan/image/([^/]+)/`))?.[1] ?? null;
};

/* ---------- Listing ---------- */

async function listing() {
  const found = new Map();
  let pages = 1;
  for (let page = 1; page <= pages; page++) {
    const props = await nextData(`/en/new-projects?page=${page}`);
    const result = props?.searchResult;
    if (!result) break;
    pages = result.meta?.pagination?.total ?? pages;
    for (const p of result.data?.projects ?? []) {
      const city = (p.location?.fullName ?? '').split(',')[0];
      if (city !== 'Dubai' || !p.shareUrl) continue;
      found.set(p.shareUrl, p);
    }
    if (page % 20 === 0) log(`listing page ${page}/${pages}: ${found.size} Dubai projects`);
    await sleep(500);
  }
  return [...found.values()];
}

/* ---------- One project ---------- */

function record(item, detail) {
  const d = detail ?? {};
  const tree = d.locationTree ?? [];
  const community = tree.find((l) => l.type === 'COMMUNITY')?.name ?? (item.location?.fullName ?? '').split(',')[1] ?? null;
  const subCommunity = tree.find((l) => l.type === 'SUBCOMMUNITY')?.name ?? null;
  const coords = d.location?.coordinates ?? item.location?.coordinates;
  const all = d.images ?? item.images ?? [];
  const images = all
    .filter((i) => i.type === 'image')
    .map((i) => i.variants?.medium ?? i.source)
    .filter(Boolean)
    .slice(0, 24)
    .map((url) => shortImage(item.id, url));
  return {
    id: item.id,
    path: item.shareUrl.replace('/en/new-projects/', ''),
    name: (d.title ?? item.title ?? '').trim(),
    developer: (d.developer ?? item.developer)?.name ?? null,
    community,
    subCommunity,
    lat: coords?.lat ?? null,
    lng: coords?.lon ?? coords?.lng ?? null,
    phase: d.constructionPhase ?? item.constructionPhase ?? null,
    progress: d.constructionProgress != null && d.constructionProgress !== '' ? Number(d.constructionProgress) : null,
    inspected: d.lastInspectionDate?.slice(0, 10) ?? null,
    startingPrice: d.startingPrice ?? item.startingPrice ?? null,
    deliveryDate: (d.deliveryDate ?? item.deliveryDate)?.slice(0, 10) ?? null,
    salesStart: (d.salesStartDate ?? item.salesStartDate)?.slice(0, 10) ?? null,
    propertyTypes: typesOf(d.propertyTypes ?? item.propertyTypes),
    bedrooms: bedroomsOf(d.units, item.bedrooms),
    paymentPlan: paymentPlan(d.paymentPlans ?? item.paymentPlans),
    schedule: schedule(d.paymentPlans ?? item.paymentPlans),
    units: unitsOf(d.units),
    ownership: d.ownershipType ?? null,
    availability: d.stockAvailability ?? null,
    description: paragraphs(d.description),
    amenities: [...new Set((d.amenities ?? item.amenities ?? []).map((a) => a.name?.trim()).filter(Boolean))].slice(0, 40),
    images,
    masterPlan: masterPlanKey(item.id, all, d.masterPlan),
    fetched: detail ? new Date().toISOString().slice(0, 10) : null,
  };
}

async function main() {
  let current = { projects: [] };
  try {
    current = JSON.parse(await readFile(OUT, 'utf8'));
  } catch {
    /* first run */
  }
  const known = new Map(current.projects.map((p) => [p.id, p]));

  const items = await listing();
  /* Off-plan only: projects already built are not sold off-plan */
  const offPlan = items.filter((p) => p.constructionPhase !== 'completed');
  log(`${items.length} Dubai projects listed, ${offPlan.length} off-plan`);
  if (offPlan.length < MIN_PROJECTS) {
    log(`only ${offPlan.length} found; keeping the current file`);
    return;
  }

  const fresh = (p) =>
    !ALL && p?.fetched && Date.now() - new Date(p.fetched).getTime() < REFRESH_AFTER_MS && p.description.length && p.units;
  const out = new Array(offPlan.length);
  let next = 0;
  let fetched = 0;
  let failed = 0;
  async function worker() {
    while (next < offPlan.length) {
      const i = next++;
      const item = offPlan[i];
      const before = known.get(item.id);
      /* The project's address as the listing has it now (it can change) */
      const path = item.shareUrl.replace('/en/new-projects/', '');
      if (fresh(before)) {
        /* Keep the details; take the listing's current price, date and phase */
        out[i] = { ...before, ...pick(record(item, null)), path };
        continue;
      }
      try {
        const props = await nextData(item.shareUrl);
        out[i] = record(item, props?.detailResult ?? null);
        fetched++;
      } catch (err) {
        failed++;
        out[i] = before ? { ...before, path } : record(item, null);
        log(`kept old details: ${err.message}`);
      }
      if ((fetched + failed) % 100 === 0) log(`details ${fetched + failed}…`);
      await sleep(300);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  const today = new Date().toISOString().slice(0, 10);
  const listed = out.filter((p) => p?.name);
  const listedIds = new Set(listed.map((p) => p.id));
  const completedIds = new Set(items.filter((p) => p.constructionPhase === 'completed').map((p) => p.id));
  const retired = [];
  /*
   * Property Finder sometimes marks a project completed while Dubai Land
   * Department's latest inspection has it part-built. DLD wins: the project
   * stays listed as off-plan until DLD has it at 100%.
   */
  const dld = await dldProgress();
  const dldBuilding = (p) => {
    const progress = dld.get(matchName(p.name));
    return progress != null && progress < 100;
  };
  let keptDld = 0;

  /* Projects the listing no longer shows: each one's own page decides */
  let checked = 0;
  let kept404 = 0;
  for (const before of current.projects) {
    if (listedIds.has(before.id)) continue;
    if (completedIds.has(before.id)) {
      if (dldBuilding(before)) {
        listed.push(before);
        keptDld++;
      } else retired.push(before);
      continue;
    }
    let props;
    try {
      props = await nextData(`/en/new-projects/${before.path}`);
    } catch (err) {
      /* Could not read it: keep it for a while rather than lose a live page */
      const since = before.missingSince ?? today;
      const days = (Date.parse(today) - Date.parse(since)) / 86_400_000;
      if (days < MISSING_GRACE_DAYS) listed.push({ ...before, missingSince: since });
      else retired.push(before);
      log(`unlisted, page not read (${err.message}); ${days < MISSING_GRACE_DAYS ? 'kept' : 'retired'}`);
      continue;
    }
    checked++;
    const detail = props?.detailResult;
    if (detail?.constructionPhase === 'completed') {
      if (dldBuilding(before)) {
        listed.push({ ...before, missingSince: before.missingSince ?? today });
        keptDld++;
      } else retired.push(before);
      continue;
    }
    if (!detail) {
      /*
       * Property Finder took the page down. That only means they stopped
       * listing it: a project still being built keeps its page here (its
       * enquiries come in all the same) until it is due or past due.
       */
      if (stillBuilding(before, today)) {
        listed.push({ ...before, missingSince: before.missingSince ?? today });
        kept404++;
      } else retired.push(before);
      continue;
    }
    /* Still on sale: refresh it from its page; the listing's fields it lacks stay as they were */
    const fresh = record({ id: before.id, shareUrl: `/en/new-projects/${before.path}` }, detail);
    const kept = { ...before, ...Object.fromEntries(Object.entries(fresh).filter(([, v]) => v != null && v !== '' && !(Array.isArray(v) && !v.length))) };
    delete kept.missingSince;
    listed.push(kept);
    await sleep(300);
  }
  if (keptDld) log(`${keptDld} marked completed by Property Finder but still being built per DLD, kept`);
  if (checked) log(`${checked} unlisted projects checked on their own page; ${kept404} gone from Property Finder but still being built, kept`);

  /* A project whose address changed: the old one goes to the new page */
  const byId = new Map(listed.map((p) => [p.id, p]));
  for (const before of current.projects) {
    const now = byId.get(before.id);
    if (now && now.path !== before.path) retired.push({ ...before, movedTo: now.path });
  }

  /* Address changes aren't removals: the old address redirects to the new page */
  const removed = retired.filter((p) => !p.movedTo);
  if (removed.length > MAX_REMOVALS && !ALLOW_REMOVALS) {
    const lines = removed.map((p) => `${p.path} (${p.phase ?? 'phase unknown'}, due ${p.deliveryDate ?? 'unknown'})`);
    log(`would remove ${removed.length} projects, over the limit of ${MAX_REMOVALS}; nothing saved:\n  ${lines.join('\n  ')}`);
    const err = new Error(`would remove ${removed.length} projects (limit ${MAX_REMOVALS}); nothing saved`);
    err.code = 'TOO_MANY_REMOVALS';
    err.removed = lines;
    throw err;
  }

  const projects = listed.sort((a, b) => a.path.localeCompare(b.path));
  await writeFile(OUT, serialise(today, projects));
  await saveRetired(retired, projects, today);
  log(`wrote ${projects.length} projects (${fetched} pages read, ${failed} failed); ${retired.length} retired`);
}

/** DLD's latest percent complete for each project, by matchName(name) */
async function dldProgress() {
  try {
    const { projects } = JSON.parse(await readFile(CONSTRUCTION, 'utf8'));
    return new Map(
      Object.entries(projects)
        .filter(([, v]) => typeof v?.progress === 'number')
        .map(([name, v]) => [matchName(name), v.progress]),
    );
  } catch {
    return new Map();
  }
}

/** A name as data/offPlan.ts and scripts/sync-construction.mjs compare it */
const matchName = (name) =>
  String(name ?? '')
    .toLowerCase()
    .replace(/(?<=[a-z])1(?=[a-z])/g, 'i')
    .replace(/(?<=[a-z])0(?=[a-z])/g, 'o')
    .replace(/\s+by\s+.*$/, '')
    .replace(/\bphase\s*/g, '')
    .replace(/[^a-z0-9]/g, '');

/**
 * True while a project stays listed as off-plan: not marked completed, and
 * not more than DELIVERY_GRACE_MONTHS past its delivery date (if it has one).
 */
function stillBuilding(p, today) {
  if (p.phase === 'completed') return false;
  if (!p.deliveryDate) return true;
  const until = new Date(`${p.deliveryDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(until.getTime())) return true;
  until.setUTCMonth(until.getUTCMonth() + DELIVERY_GRACE_MONTHS);
  return until.toISOString().slice(0, 10) >= today;
}

/** Adds this run's retired projects to data/market/pf-retired.json; any back on the site leave it. */
async function saveRetired(retired, projects, today) {
  let file = { projects: [] };
  try {
    file = JSON.parse(await readFile(RETIRED, 'utf8'));
  } catch {
    /* first run */
  }
  const live = new Set(projects.map((p) => p.path));
  const byPath = new Map(file.projects.map((r) => [r.path, r]));
  for (const p of retired) {
    byPath.set(p.path, {
      path: p.path,
      name: p.name,
      developer: p.developer ?? null,
      retired: today,
      ...(p.movedTo ? { movedTo: p.movedTo } : {}),
    });
  }
  const rows = [...byPath.values()].filter((r) => !live.has(r.path)).sort((a, b) => a.path.localeCompare(b.path));
  await writeFile(
    RETIRED,
    `{"note":${JSON.stringify(RETIRED_NOTE)},"projects":[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]}\n`,
  );
}

const RETIRED_NOTE =
  'Off-plan projects taken off the site (scripts/sync-pf-projects.mjs). Their old /off-plan/<slug> addresses redirect to the new page (movedTo) or to the developer\'s projects (scripts/legacy-redirects.mjs).';

/** One project per line, so a refresh shows as a readable diff */
const serialise = (synced, projects) =>
  `{"note":${JSON.stringify(NOTE)},"synced":"${synced}","projects":[\n${projects.map((p) => JSON.stringify(p)).join(',\n')}\n]}\n`;

const NOTE =
  "Dubai off-plan projects from Property Finder's New Projects pages (scripts/sync-pf-projects.mjs). Prices, dates and payment plans are the developers' published figures; confirm before quoting. Photos are file keys under new-projects-media.propertyfinder.com/project/<id>/gallery/image/.";

/** Listing fields that change often, laid over details kept from an earlier run. */
const pick = (r) =>
  Object.fromEntries(
    Object.entries({ phase: r.phase, startingPrice: r.startingPrice, deliveryDate: r.deliveryDate, developer: r.developer }).filter(
      ([, v]) => v != null,
    ),
  );

main().catch(async (err) => {
  console.error('[pf-projects] failed, current file kept:', err.message);
  if (err.code !== 'TOO_MANY_REMOVALS') {
    process.exitCode = 0;
    return;
  }
  /* Fail the run so the workflow raises its alert */
  console.log(`::error title=Off-plan sync stopped::${err.message}`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const { appendFile } = await import('node:fs/promises');
    await appendFile(
      process.env.GITHUB_STEP_SUMMARY,
      `### Off-plan sync stopped\n\n${err.message}. Projects it would have removed:\n\n${err.removed.map((l) => `- ${l}`).join('\n')}\n`,
    );
  }
  process.exitCode = 1;
});
