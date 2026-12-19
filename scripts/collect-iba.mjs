import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const dataDir = path.join(rootDir, 'data');

const IBA_SITEMAP_URL = 'https://iba-world.com/wp-sitemap-posts-iba-cocktail-1.xml';

const ENGLISH_ING_PATTERNS = [
  { id: 'whisky', re: /\b(?:whisk(?:e)?y|bourbon|rye|scotch|irish\s+whiskey)\b/i },
  { id: 'rum', re: /\b(?:rum|rhum|cacha[cç]a)\b/i },
  { id: 'vodka', re: /\bvodka\b/i },
  { id: 'gin', re: /\b(?:gin|old\s+tom)\b/i },
  { id: 'tequila', re: /\b(?:tequila|mezcal)\b/i },
  { id: 'calvados', re: /\b(?:calvados|apple\s+brandy|cognac|brandy|pisco)\b/i },
  { id: 'sparkling_wine', re: /\b(?:champagne|prosecco|sparkling\s+wine|cava)\b/i },

  { id: 'cointreau', re: /\b(?:cointreau|triple\s+sec|orange\s+cura[cç]ao|cura[cç]ao|grand\s+marnier)\b/i },
  { id: 'amaretto', re: /\b(?:amaretto|disaronno)\b/i },
  { id: 'kahlua', re: /\b(?:kahl[uú]a|coffee\s+liqueur)\b/i },
  { id: 'peachtree', re: /\b(?:peach\s+schnapps|peach\s+liqueur|peachtree)\b/i },
  { id: 'campari', re: /\b(?:campari|bitter\s+campari|aperol)\b/i },
  { id: 'sweet_vermouth', re: /\b(?:sweet\s+(?:red\s+)?vermouth|red\s+vermouth|vermouth\s+rosso|dry\s+vermouth|lillet|punt\s+e\s+mes)\b/i },
  { id: 'cassis', re: /\b(?:cr[eè]me\s+de\s+cassis|cassis)\b/i },
  { id: 'benedictine', re: /\bb[eé]n[eé]dictine\b/i },

  { id: 'tonic', re: /\btonic(?:\s+water)?\b/i },
  { id: 'soda', re: /\b(?:soda\s+water|club\s+soda|sparkling\s+water|carbonated\s+water|splash\s+of\s+soda)\b/i },
  { id: 'ginger_ale', re: /\b(?:ginger\s+ale|ginger\s+beer)\b/i },
  { id: 'cola', re: /\b(?:cola|coca[- ]?cola)\b/i },
  { id: 'cider', re: /\b(?:sprite|lemon[- ]?lime\s+soda|7up)\b/i },

  { id: 'orange_juice', re: /\borange\s+juice\b/i },
  { id: 'apple_juice', re: /\bapple\s+juice\b/i },
  { id: 'grapefruit_juice', re: /\bgrapefruit\s+(?:juice|soda)\b/i },
  { id: 'cranberry_juice', re: /\bcranberry\s+juice\b/i },
  { id: 'pineapple_juice', re: /\bpineapple\s+juice\b/i },
  { id: 'peach_juice', re: /\bpeach\s+(?:pur[eé]e|nectar|juice)\b/i },
  { id: 'tomato_juice', re: /\btomato\s+juice\b/i },
  { id: 'milk_cream', re: /\b(?:fresh\s+cream|heavy\s+cream|cream|milk)\b/i },
  { id: 'espresso', re: /\b(?:espresso|hot\s+coffee|black\s+coffee|coffee)\b/i },
  { id: 'earl_grey', re: /\b(?:earl\s+grey|black\s+tea|iced\s+tea|tea)\b/i },
  { id: 'coconut_milk', re: /\bcoconut\s+(?:cream|milk)\b/i },

  { id: 'lemon', re: /\blemon\s+juice\b/i },
  { id: 'lime', re: /\blime\s+juice\b|\bhalf\s+a\s+lime\b|\blime\s+wedges?\b/i },
  { id: 'sugar_syrup', re: /\b(?:sugar\s+syrup|simple\s+syrup|gomme\s+syrup|agave\s+(?:syrup|nectar)|orgeat\s+syrup|sugar\s+cube|caster\s+sugar|white\s+sugar|cane\s+sugar|brown\s+sugar|superfine\s+sugar|sugar)\b/i },
  { id: 'honey', re: /\bhoney(?:\s+syrup|\s+mix)?\b/i },
  { id: 'salt', re: /\b(?:salt|celery\s+salt)\b/i },
  { id: 'egg_white', re: /\begg\s+white\b/i },
  { id: 'mint', re: /\bmint\b/i },
  { id: 'basil', re: /\bbasil\b/i },
  { id: 'grenadine', re: /\bgrenadine(?:\s+syrup)?\b/i },
  { id: 'bitters', re: /\b(?:angostura|peychaud|orange\s+bitters|aromatic\s+bitters|bitters)\b/i },
  { id: 'worcestershire', re: /\b(?:worcestershire|tabasco)\b/i },
  { id: 'cinnamon', re: /\bcinnamon\b/i }
];

function decodeHtml(str) {
  return (str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&#8217;|&#8216;/g, "'")
    .replace(/&#8211;|&#8212;/g, '–')
    .replace(/&#8220;|&#8221;/g, '"')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .trim();
}

function inferGlassCode(methodText, slug) {
  const m = (methodText || '').toLowerCase();
  if (/irish\s+coffee\s+glass|heatproof|hot\s+water|mug\b/.test(m) && !/mule\s+cup|copper\s+mug/.test(m)) {
    return { code: 'hot_mug', label: '핫 글라스 · 머그' };
  }
  if (/old\s+fashioned|rocks\s+glass|tumbler\s+glass|lowball|julep\s+cup/.test(m)) {
    return { code: 'rocks', label: '온더락 글라스' };
  }
  if (/highball|collins|hurricane|tall\s+glass|mule\s+cup|copper\s+mug|wine\s+glass|goblet|tiki\s+mug|poco\s+grande/.test(m)) {
    return { code: 'highball', label: '하이볼 글라스' };
  }
  if (/cocktail\s+glass|martini|coupe|flute|champagne|nick\s+and\s+nora|margarita\s+glass/.test(m)) {
    return { code: 'cocktail', label: '칵테일 글라스' };
  }
  if (/fizz|collins|mule|spritz|punch|mojito|paloma|breeze|libre|sunrise|bloody|iced-tea/.test(slug)) {
    return { code: 'highball', label: '하이볼 글라스' };
  }
  return { code: 'cocktail', label: '칵테일 글라스' };
}

function normalizeIbaCategory(raw) {
  const s = (raw || '').toLowerCase();
  if (s.includes('unforgettable')) return 'The Unforgettables';
  if (s.includes('contemporary')) return 'Contemporary Classics';
  if (s.includes('new era')) return 'New Era Drinks';
  return raw || 'IBA Official';
}

function mapRawIngredients(rawLines, masterIngMap) {
  const matchedIds = new Set();
  const spiritTags = new Set();
  const unmapped = [];

  for (const line of rawLines) {
    const clean = line.trim();
    if (!clean || /^n\/a$/i.test(clean)) continue;
    // Skip pure ice / plain water lines
    if (/^(?:crushed\s+)?ice\b|^water\b|^hot\s+water\b/i.test(clean)) continue;

    let hitAny = false;
    for (const p of ENGLISH_ING_PATTERNS) {
      if (p.re.test(clean)) {
        // Avoid matching "coffee" inside "coffee liqueur" or "orange" inside "orange curacao"
        if (p.id === 'espresso' && /coffee\s+liqueur|kahl[uú]a/i.test(clean)) continue;
        if (p.id === 'milk_cream' && /coconut\s+cream|cr[eè]me\s+de/i.test(clean)) continue;
        if (p.id === 'sugar_syrup' && /grenadine|honey|passion|raspberry|cinnamon/i.test(clean) && !/sugar|simple/i.test(clean)) continue;
        if (p.id === 'gin' && /ginger/i.test(clean) && !/\bgin\b/i.test(clean)) continue;
        matchedIds.add(p.id);
        const ing = masterIngMap.get(p.id);
        if (ing && ing.is_alcoholic) spiritTags.add(p.id);
        hitAny = true;
      }
    }
    if (!hitAny) {
      unmapped.push(clean);
    }
  }

  return {
    matched_ingredient_ids: [...matchedIds],
    spirit_tags: [...spiritTags],
    unmapped_ingredients: unmapped
  };
}

async function fetchCocktailPage(url, lastmod, masterIngMap) {
  const slug = url.replace(/\/+$/, '').split('/').pop();
  const res = await fetch(url, {
    headers: { 'User-Agent': 'DevelopersCocktail-DataCollector/1.0 (+https://github.com/ddkkinf/cocktail)' }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const html = await res.text();

  const titleTag = (html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '';
  const nameEn = decodeHtml(titleTag).replace(/\s*[–—-]\s*IBA\s*$/i, '').trim() || slug;

  const text = decodeHtml(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(?:p|li|h[1-6]|div)>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n');

  const catMatch = text.match(/\/\s*(The\s+unforgettables|Contemporary\s+classics|New\s+era(?:\s+drinks)?|The\s+contemporary|The\s+new\s+era)\s*\//i);
  const ibaCategory = normalizeIbaCategory(catMatch ? catMatch[1] : '');

  const bodyMatch = text.match(/\n\s*Ingredients\s*\n([\s\S]*?)(?:\n\s*MOST VIEWED COCKTAILS|\n\s*IBA\s*\n\s*International)/i);
  const body = bodyMatch ? bodyMatch[1] : '';

  const ingSection = (body.match(/^([\s\S]*?)(?=\n\s*Method\s*\n)/i) || ['', ''])[1];
  const methodSection = (body.match(/\n\s*Method\s*\n([\s\S]*?)(?=\n\s*Garnish\s*\n|\n\s*Note\s*\n|\n\s*History\s*\n|$)/i) || ['', ''])[1];
  const garnishSection = (body.match(/\n\s*Garnish\s*\n([\s\S]*?)(?=\n\s*Note\s*\n|\n\s*History\s*\n|$)/i) || ['', ''])[1];

  const ingredientsRaw = ingSection
    .split('\n')
    .map(l => l.replace(/^[•*-]\s*/, '').trim())
    .filter(l => l && !/^ingredients$/i.test(l));

  const methodEn = methodSection
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean)
    .join(' ');

  const garnishRaw = garnishSection
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean)
    .join(' ');
  const garnishEn = /^n\/a$/i.test(garnishRaw) ? '' : garnishRaw;

  const glass = inferGlassCode(methodEn, slug);
  const mapped = mapRawIngredients(ingredientsRaw, masterIngMap);

  return {
    collected_id: `iba:${slug}`,
    source: 'iba-world',
    source_name: 'IBA Official Cocktails',
    source_url: url,
    slug,
    name_en: nameEn,
    iba_category: ibaCategory,
    glass_code: glass.code,
    glass_label: glass.label,
    ingredients_raw: ingredientsRaw,
    matched_ingredient_ids: mapped.matched_ingredient_ids,
    unmapped_ingredients: mapped.unmapped_ingredients,
    spirit_tags: mapped.spirit_tags,
    method_en: methodEn,
    garnish_en: garnishEn,
    last_modified: lastmod || null
  };
}

async function run() {
  const masterIngJson = JSON.parse(fs.readFileSync(path.join(dataDir, 'master_ingredients.json'), 'utf8'));
  const masterIngMap = new Map(masterIngJson.rows.map(r => [r.id, r]));

  console.log('Fetching official IBA sitemap:', IBA_SITEMAP_URL);
  const smRes = await fetch(IBA_SITEMAP_URL);
  if (!smRes.ok) throw new Error(`Failed to fetch sitemap: HTTP ${smRes.status}`);
  const xml = await smRes.text();

  const entries = [];
  for (const m of xml.matchAll(/<url>\s*<loc>([^<]+)<\/loc>(?:\s*<lastmod>([^<]+)<\/lastmod>)?\s*<\/url>/g)) {
    const loc = m[1].trim();
    const lastmod = (m[2] || '').trim();
    if (/\/iba-cocktail\/[a-z0-9-]+\/?$/i.test(loc)) {
      entries.push({ loc, lastmod });
    }
  }
  console.log(`Found ${entries.length} official IBA cocktail URLs. Collecting...`);

  const results = [];
  const errors = [];
  const CONCURRENCY = 6;
  let cursor = 0;

  async function worker() {
    while (cursor < entries.length) {
      const idx = cursor++;
      const entry = entries[idx];
      try {
        const rec = await fetchCocktailPage(entry.loc, entry.lastmod, masterIngMap);
        results.push(rec);
      } catch (err) {
        errors.push({ url: entry.loc, error: err.message });
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

  if (errors.length > 0) {
    console.warn(`Completed with ${errors.length} error(s):`, errors);
  }

  const catOrder = { 'The Unforgettables': 1, 'Contemporary Classics': 2, 'New Era Drinks': 3 };
  results.sort((a, b) => {
    const ca = catOrder[a.iba_category] || 9;
    const cb = catOrder[b.iba_category] || 9;
    if (ca !== cb) return ca - cb;
    return a.name_en.localeCompare(b.name_en, 'en');
  });

  const payload = {
    schema_version: 3,
    table: 'collected_cocktails',
    description: '공식 사이트(IBA World)에서 수집한 전체 공식 칵테일 마스터 풀 (앱 표시 여부는 data/published_cocktails.json에서 별도 관리)',
    source: {
      name: 'International Bartenders Association (IBA)',
      sitemap_url: IBA_SITEMAP_URL,
      collected_at: new Date().toISOString()
    },
    summary: {
      total: results.length,
      by_category: results.reduce((acc, r) => {
        acc[r.iba_category] = (acc[r.iba_category] || 0) + 1;
        return acc;
      }, {})
    },
    rows: results
  };

  const outPath = path.join(dataDir, 'collected_cocktails.json');
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  console.log(`Saved ${results.length} official IBA cocktails to ${outPath}`);
  console.log('Category breakdown:', payload.summary.by_category);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
