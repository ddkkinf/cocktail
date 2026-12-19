import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const dataDir = path.join(rootDir, 'data');
const collectedPath = path.join(dataDir, 'collected_cocktails.json');
const publishedPath = path.join(dataDir, 'published_cocktails.json');

const MANUAL_SLUG_TO_IBA = {
  'rum-punch': 'iba:planters-punch',
  'southside': 'iba:south-side',
  'xyz-between-the-sheets': 'iba:between-the-sheets',
  'calvados-sidecar': 'iba:sidecar'
};

function loadJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function saveJson(p, obj) {
  fs.writeFileSync(p, JSON.stringify(obj, null, 2) + '\n', 'utf8');
}

function initPublishedTable() {
  const collected = loadJson(collectedPath);
  const collectedBySlug = new Map(collected.rows.map(r => [r.slug, r]));
  const masterCocktails = loadJson(path.join(dataDir, 'master_cocktails.json'));

  const nowIso = new Date().toISOString();
  const rows = masterCocktails.rows.map((c, idx) => {
    const directIba = collectedBySlug.get(c.slug);
    const mappedCollectedId = directIba
      ? directIba.collected_id
      : (MANUAL_SLUG_TO_IBA[c.slug] || null);
    return {
      cocktail_id: c.id,
      slug: c.slug,
      collected_id: mappedCollectedId,
      origin: mappedCollectedId ? 'iba_official' : 'curated_classic',
      enabled: true,
      sort_order: idx + 1,
      published_at: nowIso
    };
  });

  const payload = {
    schema_version: 3,
    table: 'published_cocktails',
    description: '앱 표시 칵테일 큐레이션(발행) 테이블. collected_cocktails(수집 풀) 또는 recipe/**/*.md 중에서 앱에 노출할 항목만 enabled=true로 별도 관리합니다.',
    updated_at: nowIso,
    rows
  };
  saveJson(publishedPath, payload);
  const linkedCount = rows.filter(r => r.collected_id).length;
  console.log(`Initialized ${publishedPath}: total=${rows.length}, linked_to_iba=${linkedCount}, unpublished_iba=${collected.rows.length - linkedCount}`);
}

function listStatus() {
  const collected = loadJson(collectedPath);
  const published = loadJson(publishedPath);
  const pubByCollected = new Map(
    published.rows.filter(r => r.enabled && r.collected_id).map(r => [r.collected_id, r])
  );
  const enabledPub = published.rows.filter(r => r.enabled);
  const unpublishedIba = collected.rows.filter(r => !pubByCollected.has(r.collected_id));

  console.log(`=== Collected Official Pool: ${collected.rows.length} (IBA World) ===`);
  console.log(`=== Published in App: ${enabledPub.length} (IBA linked: ${pubByCollected.size}, Curated classics: ${enabledPub.length - pubByCollected.size}) ===`);
  console.log(`=== Unpublished IBA Official Cocktails: ${unpublishedIba.length} ===`);
  for (const r of unpublishedIba.slice(0, 25)) {
    console.log(`  - ${r.slug.padEnd(26)} | ${r.name_en.padEnd(26)} | ${r.iba_category}`);
  }
  if (unpublishedIba.length > 25) {
    console.log(`  ... and ${unpublishedIba.length - 25} more (see data/collected_cocktails.json)`);
  }
}

function publishCocktail(slugOrId) {
  if (!slugOrId) {
    console.error('Usage: node scripts/manage-published.mjs add <slug-or-collected_id>');
    process.exit(1);
  }
  const collected = loadJson(collectedPath);
  const published = loadJson(publishedPath);
  const target = collected.rows.find(r => r.slug === slugOrId || r.collected_id === slugOrId);
  if (!target) {
    console.error(`Not found in data/collected_cocktails.json: ${slugOrId}`);
    process.exit(1);
  }

  const existing = published.rows.find(r => r.collected_id === target.collected_id || r.slug === target.slug);
  if (existing) {
    existing.enabled = true;
    existing.published_at = new Date().toISOString();
    console.log(`Re-enabled existing published cocktail: ${existing.cocktail_id} (${target.name_en})`);
  } else {
    const nextOrder = published.rows.reduce((m, r) => Math.max(m, r.sort_order || 0), 0) + 1;
    published.rows.push({
      cocktail_id: target.collected_id,
      slug: target.slug,
      collected_id: target.collected_id,
      origin: 'iba_official',
      enabled: true,
      sort_order: nextOrder,
      published_at: new Date().toISOString()
    });
    console.log(`Added to published_cocktails: ${target.collected_id} (${target.name_en})`);
  }
  published.updated_at = new Date().toISOString();
  saveJson(publishedPath, published);
  console.log('Run `npm run build` to apply to app bundle.');
}

function unpublishCocktail(slugOrId) {
  if (!slugOrId) {
    console.error('Usage: node scripts/manage-published.mjs remove <slug-or-cocktail_id>');
    process.exit(1);
  }
  const published = loadJson(publishedPath);
  const existing = published.rows.find(
    r => r.slug === slugOrId || r.cocktail_id === slugOrId || r.collected_id === slugOrId
  );
  if (!existing) {
    console.error(`Not found in data/published_cocktails.json: ${slugOrId}`);
    process.exit(1);
  }
  existing.enabled = false;
  published.updated_at = new Date().toISOString();
  saveJson(publishedPath, published);
  console.log(`Disabled in published_cocktails: ${existing.cocktail_id} (kept in collected_cocktails)`);
  console.log('Run `npm run build` to apply to app bundle.');
}

const [cmd, arg] = process.argv.slice(2);
if (cmd === 'init') initPublishedTable();
else if (cmd === 'add') publishCocktail(arg);
else if (cmd === 'remove') unpublishCocktail(arg);
else listStatus();
