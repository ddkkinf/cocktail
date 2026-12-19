import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const dataDir = path.join(rootDir, 'data');
const recipeDir = path.join(rootDir, 'recipe');
const docsDir = path.join(rootDir, 'docs');

const GLASS_TYPES = [
  { code: 'highball', label: '하이볼 글라스', short_label: '하이볼', icon: '🥂', description: '하이볼 · 콜린스 · 피즈 · 뮬 등 롱드링크', sort_order: 1 },
  { code: 'cocktail', label: '칵테일 글라스', short_label: '칵테일', icon: '🍸', description: '쿠페 · 마티니 · 마가리타 등 숏드링크', sort_order: 2 },
  { code: 'rocks', label: '온더락 글라스', short_label: '온더락', icon: '🥃', description: '올드 패션드 · 사워 · 락 글라스', sort_order: 3 },
  { code: 'hot_mug', label: '핫 글라스 · 머그', short_label: '핫 머그', icon: '☕', description: '따뜻하게 즐기는 내열 글라스 · 머그', sort_order: 4 }
];

const DRINK_TYPES = [
  { code: 'all', label: '전체', icon: '🍸', sort_order: 1 },
  { code: 'alcoholic', label: '알코올 칵테일', icon: '🥃', sort_order: 2 },
  { code: 'mocktail', label: '목테일 (무알코올)', icon: '🍃', sort_order: 3 }
];

const BASE_CATEGORIES = [
  { code: 'whisky', label: '위스키 베이스', icon: '🥃', sort_order: 1 },
  { code: 'rum', label: '럼 베이스', icon: '🏴‍☠️', sort_order: 2 },
  { code: 'vodka', label: '보드카 베이스', icon: '🍸', sort_order: 3 },
  { code: 'gin', label: '진 베이스', icon: '🌿', sort_order: 4 },
  { code: 'tequila', label: '데킬라 베이스', icon: '🌵', sort_order: 5 },
  { code: 'calvados', label: '깔바도스/브랜디 베이스', icon: '🍏', sort_order: 6 },
  { code: 'liqueur', label: '리큐르/과일 베이스', icon: '🍑', sort_order: 7 },
  { code: 'mixed', label: '믹스/시그니처 베이스', icon: '🍹', sort_order: 8 }
];

const BASE_CODE_BY_FOLDER = {
  whisky: 'whisky',
  rum: 'rum',
  vodka: 'vodka',
  gin: 'gin',
  tequila: 'tequila',
  calvados: 'calvados',
  liqueur: 'liqueur',
  mixed: 'mixed'
};

function resolveGlassType(rawGlass) {
  const s = (rawGlass || '').trim();
  if (/핫|머그|내열/i.test(s)) return GLASS_TYPES.find(g => g.code === 'hot_mug');
  if (/온더락|올드\s*패션드|락/i.test(s)) return GLASS_TYPES.find(g => g.code === 'rocks');
  if (/칵테일|쿠페|마티니|마가리타|플루트/i.test(s)) return GLASS_TYPES.find(g => g.code === 'cocktail');
  if (/하이볼|콜린스|허리케인|롱|머그/i.test(s)) return GLASS_TYPES.find(g => g.code === 'highball');
  return null;
}

function isEssentialIngredient(name, note = '') {
  if (!name) return false;
  if (/얼음|각얼음|크러쉬드\s*아이스|아이스볼/.test(name)) return false;
  if (!/탄산수|토닉/.test(name) && /^(?:뜨거운|따뜻한|차가운)?\s*물(?:\s*\(|$)|온수/.test(name.trim())) return false;
  if (/\(선택\)|가니쉬|머리순|시나몬\s*스틱|오렌지\s*필|오렌지\s*껍질|레몬\s*껍질|라임\s*껍질|슬라이스/.test(name)) return false;
  if (/생레몬\s*없을\s*때\s*선택/.test(note)) return false;
  if (/웨지/.test(name) && !/라임\s*\(웨지/.test(name)) return false;
  return true;
}

function isAiVariantTitle(title) {
  return /🤖\s*AI\s*버전/i.test(title || '');
}

function cleanVariantTitle(raw) {
  return (raw || '')
    .replace(/^\[모드\]\s*/i, '')
    .replace(/^[^\w가-힣]+/, '')
    .trim();
}

function extractIngredientsFromSection(sectionText) {
  const rows = [];
  for (const line of sectionText.split('\n')) {
    if (!/^\|\s*`[^`]+`\s*\|/.test(line.trim())) continue;
    const cells = line.split('|').map(c => c.trim()).filter(Boolean);
    if (cells.length < 3) continue;
    const varName = cells[0].replace(/`/g, '').trim();
    const rawName = cells[1].replace(/\*\*/g, '').trim();
    const amount = cells[2].replace(/\*\*/g, '').trim();
    const note = (cells[3] || '').replace(/\*\*/g, '').trim();
    rows.push({ varName, rawName, amount, note });
  }
  return rows;
}

function resolveIngredientIds(rawName, masterMatchers) {
  const altSplit = rawName.split(/\s*(?:또는|대신)\s*/);
  const primaryPart = altSplit[0] || rawName;
  const altPart = altSplit.slice(1).join(' ');

  const primaryIds = [];
  for (const m of masterMatchers) {
    if (m.re.test(primaryPart)) primaryIds.push(m.row.id);
  }

  const altIds = [];
  if (altPart) {
    for (const m of masterMatchers) {
      if (!primaryIds.includes(m.row.id) && m.re.test(altPart)) {
        altIds.push(m.row.id);
      }
    }
  }

  if (primaryIds.length === 0) {
    for (const m of masterMatchers) {
      if (m.re.test(rawName)) primaryIds.push(m.row.id);
    }
  }

  const refine = (ids, text) => {
    let out = [...ids];
    if (out.includes('honey') && out.includes('sugar_syrup') && !/설탕|심플시럽/.test(text)) {
      out = out.filter(id => id !== 'sugar_syrup');
    }
    if (out.includes('peach_juice') && out.includes('sugar_syrup') && !/설탕|심플시럽/.test(text)) {
      out = out.filter(id => id !== 'sugar_syrup');
    }
    if (out.includes('earl_grey') && out.includes('sugar_syrup') && !/설탕|심플시럽/.test(text)) {
      out = out.filter(id => id !== 'sugar_syrup');
    }
    if (out.includes('grenadine') && out.includes('sugar_syrup') && !/설탕|심플시럽/.test(text)) {
      out = out.filter(id => id !== 'sugar_syrup');
    }
    if (out.includes('gin') && out.includes('ginger_ale') && !/드라이\s*진|봄베이|탱커레이|비피터|고든스/.test(text)) {
      out = out.filter(id => id !== 'gin');
    }
    return out;
  };

  const refinedPrimary = refine(primaryIds, primaryPart);
  const refinedAlt = refine(altIds, altPart).filter(id => !refinedPrimary.includes(id));

  return {
    primaryId: refinedPrimary[0] || null,
    altIds: [...refinedPrimary.slice(1), ...refinedAlt]
  };
}

function walkRecipes(dir) {
  let out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walkRecipes(p));
    else if (e.isFile() && e.name.endsWith('.md')) out.push(p);
  }
  return out.sort();
}

export function buildNormalizedDatabase() {
  const masterIngJson = JSON.parse(fs.readFileSync(path.join(dataDir, 'master_ingredients.json'), 'utf8'));
  const masterIngredients = masterIngJson.rows;
  const masterIngMap = new Map(masterIngredients.map(r => [r.id, r]));
  const masterMatchers = masterIngredients.map(row => ({
    row,
    re: new RegExp(row.match_regex, 'i')
  }));

  // Upstream Table 1: collected_cocktails (official scraped pool)
  const collectedPath = path.join(dataDir, 'collected_cocktails.json');
  const collectedJson = fs.existsSync(collectedPath)
    ? JSON.parse(fs.readFileSync(collectedPath, 'utf8'))
    : { rows: [] };
  const collectedCocktails = collectedJson.rows || [];
  const collectedById = new Map(collectedCocktails.map(r => [r.collected_id, r]));

  // Upstream Table 2: published_cocktails (explicit display curation allowlist)
  const publishedPath = path.join(dataDir, 'published_cocktails.json');
  const publishedJson = fs.existsSync(publishedPath)
    ? JSON.parse(fs.readFileSync(publishedPath, 'utf8'))
    : null;
  const publishedRows = publishedJson ? (publishedJson.rows || []) : [];
  const enabledPubByCocktailId = new Map(
    publishedRows.filter(r => r.enabled).map(r => [r.cocktail_id, r])
  );
  const usePublishedFilter = Boolean(publishedJson && publishedRows.length > 0);

  const recipeFiles = walkRecipes(recipeDir);
  const masterCocktails = [];
  const cocktailIngredients = [];
  const cocktailSpiritTags = [];
  const unmappedEssentials = [];
  const invalidGlasses = [];

  for (const fullPath of recipeFiles) {
    const relPath = path.relative(rootDir, fullPath).split(path.sep).join('/');
    // Enforce published_cocktails allowlist: only enabled entries appear in app master_cocktails
    if (usePublishedFilter && !enabledPubByCocktailId.has(relPath)) {
      continue;
    }
    const pubMeta = enabledPubByCocktailId.get(relPath) || null;
    const collectedMeta = (pubMeta && pubMeta.collected_id) ? collectedById.get(pubMeta.collected_id) : null;
    const folder = relPath.split('/')[1] || 'mixed';
    const content = fs.readFileSync(fullPath, 'utf8').replace(/\r\n/g, '\n');

    const titleLine = (content.match(/^#\s+(.+)$/m) || [])[1] || path.basename(fullPath, '.md');
    const iconMatch = titleLine.match(/^(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)\s*/u);
    const icon = iconMatch ? iconMatch[1] : '🍸';
    const title = titleLine.replace(/^(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)\s*/u, '').replace(/\s*레시피\s*$/, '').trim();

    const baseCode = BASE_CODE_BY_FOLDER[folder] || 'mixed';
    const baseMeta = BASE_CATEGORIES.find(c => c.code === baseCode) || BASE_CATEGORIES[BASE_CATEGORIES.length - 1];

    // Strict anchored glass metadata parsing (never matches body prose!)
    const glassMetaMatch = content.match(/^[*-]\s*\*\*글라스:\*\*\s*([^\n]+)/m);
    const rawGlass = glassMetaMatch ? glassMetaMatch[1].trim() : '';
    const glassMeta = resolveGlassType(rawGlass);
    if (!glassMeta) {
      invalidGlasses.push(`${relPath}: "${rawGlass}"`);
      continue;
    }

    const prepTime = ((content.match(/^[*-]\s*\*\*조리 시간:\*\*\s*([^\n]+)/m) || [])[1] || '약 2분').trim();
    const difficultyRaw = ((content.match(/^[*-]\s*\*\*난이도:\*\*\s*([^\n]+)/m) || [])[1] || '쉬움').trim();
    const abvMatch = difficultyRaw.match(/약\s*\d+(?:\.\d+)?%\s*ABV/i);
    const abvLabel = abvMatch ? abvMatch[0] : '';
    const difficulty = difficultyRaw.split('(')[0].trim();

    const heroMatch = content.match(/!\[[^\]]*\]\(\.\.\/\.\.\/docs\/(images\/[^)]+)\)/);
    const heroImage = heroMatch ? `./${heroMatch[1]}` : '';
    const slug = heroImage
      ? path.basename(heroImage, '.svg').replace(/-hero$/, '')
      : path.basename(fullPath, '.md').toLowerCase().replace(/^recipe_/, '').replace(/_/g, '-');

    const baseIngSection = (content.match(/##\s*🛒?\s*재료[\s\S]*?(?=\n##\s|$)/) || [''])[0];
    const baseRawIngs = extractIngredientsFromSection(baseIngSection);

    const varSection = (content.match(/##\s*🔄\s*베리에이션[\s\S]*?(?=\n##\s|$)/) || [''])[0];
    const modeRegex = /###\s*\[모드\]\s*([^\n]+)\n([\s\S]*?)(?=\n###\s*\[(?:모드|추가)\]|\n---\s*\n##\s|$)/g;
    const variants = [];
    const variantIngGroups = [
      { variant_id: 'base', title: '클래식 기본', is_ai_variant: false, rows: baseRawIngs }
    ];

    let modeIdx = 0;
    for (const m of varSection.matchAll(modeRegex)) {
      const rawTitle = m[1].trim();
      const body = m[2] || '';
      const modeIngs = extractIngredientsFromSection(body);
      const vid = `mode_${modeIdx}`;
      if (modeIngs.length > 0) {
        variantIngGroups.push({
          variant_id: vid,
          title: cleanVariantTitle(rawTitle),
          is_ai_variant: isAiVariantTitle(rawTitle) || isAiVariantTitle(body),
          rows: modeIngs
        });
      }
      modeIdx++;
    }

    const baseSpiritTagSet = new Set();
    const allSpiritTagSet = new Set();
    const allIngredientIdSet = new Set();

    for (const group of variantIngGroups) {
      const seenIngIds = new Set();
      let hasEssentialAlcohol = false;
      for (const r of group.rows) {
        const essential = isEssentialIngredient(r.rawName, r.note);
        const { primaryId, altIds } = resolveIngredientIds(r.rawName, masterMatchers);

        if (!primaryId) {
          if (essential) {
            unmappedEssentials.push(`${relPath} [${group.variant_id}]: ${r.rawName}`);
          }
          continue;
        }

        if (seenIngIds.has(primaryId)) continue;
        seenIngIds.add(primaryId);
        allIngredientIdSet.add(primaryId);
        for (const a of altIds) allIngredientIdSet.add(a);

        const ingRow = masterIngMap.get(primaryId);
        const isAlc = Boolean(ingRow && ingRow.is_alcoholic);
        if (essential && isAlc) {
          hasEssentialAlcohol = true;
          allSpiritTagSet.add(primaryId);
          if (group.variant_id === 'base') baseSpiritTagSet.add(primaryId);
        }

        cocktailIngredients.push({
          id: `${slug}::${group.variant_id}::${primaryId}`,
          cocktail_id: relPath,
          variant_id: group.variant_id,
          ingredient_id: primaryId,
          alt_ingredient_ids: altIds,
          raw_label: r.rawName,
          amount: r.amount,
          is_essential: essential,
          is_alcoholic: isAlc
        });
      }

      variants.push({
        variant_id: group.variant_id,
        title: group.title,
        is_mocktail: !hasEssentialAlcohol,
        is_ai_variant: group.is_ai_variant
      });
    }

    // Order spirit tags by master_ingredients sort_order, with folder's spirit prioritized first if present
    const sortSpiritIds = (ids) => [...ids].sort((a, b) => {
      if (a === baseCode) return -1;
      if (b === baseCode) return 1;
      const ia = masterIngMap.get(a);
      const ib = masterIngMap.get(b);
      return (ia ? ia.sort_order : 999) - (ib ? ib.sort_order : 999);
    });

    const baseSpiritTags = sortSpiritIds(baseSpiritTagSet);
    const allSpiritTags = sortSpiritIds(allSpiritTagSet);
    const primarySpiritId = baseSpiritTags[0] || allSpiritTags[0] || null;

    // Emit explicit relational spirit-tag rows (Table: cocktail_spirit_tags)
    for (const spiritId of allSpiritTags) {
      cocktailSpiritTags.push({
        id: `${slug}::${spiritId}`,
        cocktail_id: relPath,
        spirit_id: spiritId,
        is_primary: spiritId === primarySpiritId,
        scope: baseSpiritTagSet.has(spiritId) ? 'base' : 'variant'
      });
    }

    const hasAlcoholic = variants.some(v => !v.is_mocktail);
    const hasMocktail = variants.some(v => v.is_mocktail);
    const drinkType = (hasAlcoholic && hasMocktail) ? 'both' : (hasMocktail ? 'mocktail' : 'alcoholic');
    const firstMocktail = variants.find(v => v.is_mocktail) || null;

    masterCocktails.push({
      id: relPath,
      slug,
      collected_id: pubMeta ? (pubMeta.collected_id || null) : null,
      origin: pubMeta ? (pubMeta.origin || 'curated_classic') : 'curated_classic',
      iba_category: collectedMeta ? collectedMeta.iba_category : null,
      official_source_url: collectedMeta ? collectedMeta.source_url : null,
      title,
      icon,
      glass_code: glassMeta.code,
      glass_label: glassMeta.label,
      drink_type: drinkType,
      has_alcoholic_variant: hasAlcoholic,
      has_mocktail_variant: hasMocktail,
      default_mocktail_variant_id: firstMocktail ? firstMocktail.variant_id : null,
      primary_spirit_id: primarySpiritId,
      base_spirit_tags: baseSpiritTags,
      all_spirit_tags: allSpiritTags,
      ingredient_ids: [...allIngredientIdSet],
      base_category_code: baseMeta.code,
      base_category_label: baseMeta.label,
      prep_time: prepTime,
      difficulty,
      abv_label: abvLabel,
      hero_image: heroImage,
      recipe_path: relPath,
      variants
    });
  }

  // Also publish any enabled collected-only entries in published_cocktails (e.g. cocktail_id = "iba:dry-martini")
  const existingMasterIds = new Set(masterCocktails.map(c => c.id));
  for (const pub of publishedRows) {
    if (!pub.enabled || existingMasterIds.has(pub.cocktail_id)) continue;
    const col = collectedById.get(pub.collected_id || pub.cocktail_id);
    if (!col) continue;

    const glassMeta = GLASS_TYPES.find(g => g.code === col.glass_code) || GLASS_TYPES[1];
    const spiritTags = (col.spirit_tags || []).filter(id => masterIngMap.has(id));
    const matchedIngs = (col.matched_ingredient_ids || []).filter(id => masterIngMap.has(id));
    const primarySpiritId = spiritTags[0] || null;

    for (const ingId of matchedIngs) {
      const ingRow = masterIngMap.get(ingId);
      cocktailIngredients.push({
        id: `${col.slug}::base::${ingId}`,
        cocktail_id: col.collected_id,
        variant_id: 'base',
        ingredient_id: ingId,
        alt_ingredient_ids: [],
        raw_label: ingRow ? ingRow.name : ingId,
        amount: '',
        is_essential: true,
        is_alcoholic: Boolean(ingRow && ingRow.is_alcoholic)
      });
    }
    for (const spiritId of spiritTags) {
      cocktailSpiritTags.push({
        id: `${col.slug}::${spiritId}`,
        cocktail_id: col.collected_id,
        spirit_id: spiritId,
        is_primary: spiritId === primarySpiritId,
        scope: 'base'
      });
    }

    masterCocktails.push({
      id: col.collected_id,
      slug: col.slug,
      collected_id: col.collected_id,
      origin: 'iba_official',
      iba_category: col.iba_category,
      official_source_url: col.source_url,
      title: col.name_en,
      icon: glassMeta.icon,
      glass_code: glassMeta.code,
      glass_label: glassMeta.label,
      drink_type: 'alcoholic',
      has_alcoholic_variant: true,
      has_mocktail_variant: false,
      default_mocktail_variant_id: null,
      primary_spirit_id: primarySpiritId,
      base_spirit_tags: spiritTags,
      all_spirit_tags: spiritTags,
      ingredient_ids: matchedIngs,
      base_category_code: primarySpiritId || 'mixed',
      base_category_label: col.iba_category,
      prep_time: '약 3분',
      difficulty: '보통',
      abv_label: 'IBA Official',
      hero_image: '',
      recipe_path: null,
      variants: [
        { variant_id: 'base', title: 'IBA 공식 레시피', is_mocktail: false, is_ai_variant: false }
      ]
    });
  }

  if (invalidGlasses.length > 0) {
    throw new Error(`Invalid glass_code metadata found:\n  - ${invalidGlasses.join('\n  - ')}`);
  }
  if (unmappedEssentials.length > 0) {
    throw new Error(`Referential integrity failed! Unmapped essential ingredients:\n  - ${unmappedEssentials.join('\n  - ')}`);
  }

  // Sort cocktails consistently by glass_types sort_order -> primary spirit -> Korean title
  const glassOrderMap = new Map(GLASS_TYPES.map(g => [g.code, g.sort_order]));
  masterCocktails.sort((a, b) => {
    const ga = glassOrderMap.get(a.glass_code) || 99;
    const gb = glassOrderMap.get(b.glass_code) || 99;
    if (ga !== gb) return ga - gb;
    return a.title.localeCompare(b.title, 'ko');
  });

  const runtimeIngredients = masterIngredients.map(({ match_regex, ...rest }) => rest);

  const tablesObj = {
    glass_types: GLASS_TYPES,
    drink_types: DRINK_TYPES,
    master_ingredients: runtimeIngredients,
    collected_cocktails: collectedCocktails,
    published_cocktails: publishedRows,
    master_cocktails: masterCocktails,
    cocktail_ingredients: cocktailIngredients,
    cocktail_spirit_tags: cocktailSpiritTags
  };
  const dbHash = crypto.createHash('sha1').update(JSON.stringify(tablesObj)).digest('hex').slice(0, 12);

  let generatedAt = new Date().toISOString();
  const manifestPath = path.join(docsDir, 'db-manifest.json');
  if (fs.existsSync(manifestPath)) {
    try {
      const prev = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (prev && prev.db_hash === dbHash && prev.generated_at) {
        generatedAt = prev.generated_at;
      }
    } catch (_) {}
  }

  fs.writeFileSync(
    path.join(dataDir, 'master_cocktails.json'),
    JSON.stringify({
      schema_version: 3,
      table: 'master_cocktails',
      description: '앱 표시 칵테일 마스터 테이블 (data/published_cocktails.json의 enabled=true 항목만 발행)',
      generated_at: generatedAt,
      glass_types: GLASS_TYPES,
      drink_types: DRINK_TYPES,
      rows: masterCocktails
    }, null, 2) + '\n',
    'utf8'
  );

  fs.writeFileSync(
    path.join(dataDir, 'cocktail_ingredients.json'),
    JSON.stringify({
      schema_version: 3,
      table: 'cocktail_ingredients',
      description: '칵테일-재료 관계 매핑 테이블 (FK: cocktail_id -> master_cocktails.id, ingredient_id -> master_ingredients.id)',
      generated_at: generatedAt,
      rows: cocktailIngredients
    }, null, 2) + '\n',
    'utf8'
  );

  fs.writeFileSync(
    path.join(dataDir, 'cocktail_spirit_tags.json'),
    JSON.stringify({
      schema_version: 3,
      table: 'cocktail_spirit_tags',
      description: '칵테일-기주 태그 매핑 테이블 (FK: cocktail_id -> master_cocktails.id, spirit_id -> master_ingredients.id)',
      generated_at: generatedAt,
      rows: cocktailSpiritTags
    }, null, 2) + '\n',
    'utf8'
  );

  const dbPayload = {
    schema_version: 3,
    generated_at: generatedAt,
    db_hash: dbHash,
    ingredient_categories: masterIngJson.categories,
    cocktail_categories: BASE_CATEGORIES,
    glass_types: GLASS_TYPES,
    drink_types: DRINK_TYPES,
    tables: tablesObj
  };

  fs.writeFileSync(manifestPath, JSON.stringify(dbPayload, null, 2) + '\n', 'utf8');
  fs.writeFileSync(
    path.join(docsDir, 'bundled-db.js'),
    `// Auto-generated by scripts/build-db.mjs — DO NOT EDIT MANUALLY\nwindow.BUNDLED_DB = ${JSON.stringify(dbPayload, null, 2)};\n`,
    'utf8'
  );

  return {
    dbHash,
    ingredientCount: runtimeIngredients.length,
    collectedCount: collectedCocktails.length,
    publishedCount: publishedRows.filter(r => r.enabled).length,
    cocktailCount: masterCocktails.length,
    mappingCount: cocktailIngredients.length,
    spiritTagCount: cocktailSpiritTags.length
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const stats = buildNormalizedDatabase();
  console.log(
    `Built CocktailDB v3: collected=${stats.collectedCount} -> published=${stats.publishedCount} (master_cocktails=${stats.cocktailCount}), ing=${stats.ingredientCount}, map=${stats.mappingCount}, spirit_tags=${stats.spiritTagCount} (hash=${stats.dbHash})`
  );
}
