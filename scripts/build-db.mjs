import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const dataDir = path.join(rootDir, 'data');
const recipeDir = path.join(rootDir, 'recipe');
const docsDir = path.join(rootDir, 'docs');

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

function isEssentialIngredient(name, note = '') {
  if (!name) return false;
  if (/얼음|각얼음|크러쉬드\s*아이스|아이스볼/.test(name)) return false;
  if (!/탄산수|토닉/.test(name) && /^(?:뜨거운|따뜻한|차가운)?\s*물(?:\s*\(|$)|온수/.test(name.trim())) return false;
  if (/\(선택\)|가니쉬|머리순|시나몬\s*스틱|오렌지\s*필|오렌지\s*껍질|레몬\s*껍질|라임\s*껍질|슬라이스/.test(name)) return false;
  if (/생레몬\s*없을\s*때\s*선택/.test(note)) return false;
  if (/웨지/.test(name) && !/라임\s*\(웨지/.test(name)) return false;
  return true;
}

function isMocktailTitle(title) {
  return /무알코올|무알콜|버진|논알콜|목테일|아놀드\s*파머|셜리\s*템플(?!.*더티)|로이\s*로저스|에스프레소\s*토닉|세이프\s*섹스/i.test(title || '');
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
  // Split primary vs alternative ("또는", "대신", "/")
  const altSplit = rawName.split(/\s*(?:또는|대신)\s*/);
  const primaryPart = altSplit[0] || rawName;
  const altPart = altSplit.slice(1).join(' ');

  const primaryIds = [];
  for (const m of masterMatchers) {
    if (m.re.test(primaryPart)) primaryIds.push(m.row.id);
  }

  // If primaryPart had multiple matches (e.g. "진저에일/사이다" or "소금 & 후추"),
  // prefer the most specific match order, keeping all matched IDs cleanly.
  const altIds = [];
  if (altPart) {
    for (const m of masterMatchers) {
      if (!primaryIds.includes(m.row.id) && m.re.test(altPart)) {
        altIds.push(m.row.id);
      }
    }
  }

  if (primaryIds.length === 0) {
    // Fallback against full rawName
    for (const m of masterMatchers) {
      if (m.re.test(rawName)) primaryIds.push(m.row.id);
    }
  }

  // Disambiguate common overlapping tokens:
  // e.g. "코인트로 (오렌지 리큐르)" shouldn't also match "orange_juice"
  // e.g. "꿀시럽" shouldn't also match "sugar_syrup" unless explicitly mentioning 설탕/심플시럽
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

  const recipeFiles = walkRecipes(recipeDir);
  const masterCocktails = [];
  const cocktailIngredients = [];
  const unmappedEssentials = [];

  for (const fullPath of recipeFiles) {
    const relPath = path.relative(rootDir, fullPath).split(path.sep).join('/');
    const folder = relPath.split('/')[1] || 'mixed';
    const content = fs.readFileSync(fullPath, 'utf8').replace(/\r\n/g, '\n');

    const titleLine = (content.match(/^#\s+(.+)$/m) || [])[1] || path.basename(fullPath, '.md');
    const iconMatch = titleLine.match(/^(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)\s*/u);
    const icon = iconMatch ? iconMatch[1] : '🍸';
    const title = titleLine.replace(/^(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)\s*/u, '').replace(/\s*레시피\s*$/, '').trim();

    const baseCode = BASE_CODE_BY_FOLDER[folder] || 'mixed';
    const baseMeta = BASE_CATEGORIES.find(c => c.code === baseCode) || BASE_CATEGORIES[BASE_CATEGORIES.length - 1];

    const glassType = ((content.match(/\*\*글라스:\*\*\s*([^\n]+)/) || [])[1] || '하이볼 글라스').trim();
    const prepTime = ((content.match(/\*\*조리 시간:\*\*\s*([^\n]+)/) || [])[1] || '약 2분').trim();
    const difficultyRaw = ((content.match(/\*\*난이도:\*\*\s*([^\n]+)/) || [])[1] || '쉬움').trim();
    const abvMatch = difficultyRaw.match(/약\s*\d+(?:\.\d+)?%\s*ABV/i);
    const abvLabel = abvMatch ? abvMatch[0] : '';
    const difficulty = difficultyRaw.split('(')[0].trim();

    const heroMatch = content.match(/!\[[^\]]*\]\(\.\.\/\.\.\/docs\/(images\/[^)]+)\)/);
    const heroImage = heroMatch ? `./${heroMatch[1]}` : '';
    const slug = heroImage
      ? path.basename(heroImage, '.svg').replace(/-hero$/, '')
      : path.basename(fullPath, '.md').toLowerCase().replace(/^recipe_/, '').replace(/_/g, '-');

    // Parse base ingredients (between ## 🛒 재료 and ## 🍳 or ## 🔄)
    const baseIngSection = (content.match(/##\s*🛒?\s*재료[\s\S]*?(?=\n##\s|$)/) || [''])[0];
    const baseRawIngs = extractIngredientsFromSection(baseIngSection);

    // Parse variation modes (### [모드] ...)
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
      const vid = `mode-${modeIdx}`;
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

    // Build normalized cocktail_ingredients FK rows and compute exact is_mocktail from ingredients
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

        const ingRow = masterIngMap.get(primaryId);
        const isAlc = Boolean(ingRow && ingRow.is_alcoholic);
        if (essential && isAlc) hasEssentialAlcohol = true;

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

    masterCocktails.push({
      id: relPath,
      slug,
      title,
      icon,
      base_category_code: baseMeta.code,
      base_category_label: baseMeta.label,
      glass_type: glassType,
      prep_time: prepTime,
      difficulty,
      abv_label: abvLabel,
      hero_image: heroImage,
      recipe_path: relPath,
      has_mocktail_variant: variants.some(v => v.is_mocktail),
      variants
    });
  }

  if (unmappedEssentials.length > 0) {
    throw new Error(`Referential integrity failed! Unmapped essential ingredients:\n  - ${unmappedEssentials.join('\n  - ')}`);
  }

  // Sort cocktails consistently by base_category sort_order then Korean title
  const baseOrderMap = new Map(BASE_CATEGORIES.map(c => [c.code, c.sort_order]));
  masterCocktails.sort((a, b) => {
    const oa = baseOrderMap.get(a.base_category_code) || 99;
    const ob = baseOrderMap.get(b.base_category_code) || 99;
    if (oa !== ob) return oa - ob;
    return a.title.localeCompare(b.title, 'ko');
  });

  // Strip build-time match_regex from runtime master_ingredients rows so client uses pure FK matching
  const runtimeIngredients = masterIngredients.map(({ match_regex, ...rest }) => rest);

  // Compute deterministic dbHash first and reuse previous generated_at if table data is unchanged
  const tablesObj = {
    master_ingredients: runtimeIngredients,
    master_cocktails: masterCocktails,
    cocktail_ingredients: cocktailIngredients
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

  const cocktailsTable = {
    schema_version: 1,
    table: 'master_cocktails',
    description: '관리대상 칵테일 마스터 테이블 (Primary Key: id)',
    generated_at: generatedAt,
    categories: BASE_CATEGORIES,
    rows: masterCocktails
  };

  const mappingTable = {
    schema_version: 1,
    table: 'cocktail_ingredients',
    description: '칵테일-재료 관계 매핑 테이블 (FK: cocktail_id -> master_cocktails.id, ingredient_id -> master_ingredients.id)',
    generated_at: generatedAt,
    rows: cocktailIngredients
  };

  fs.writeFileSync(path.join(dataDir, 'master_cocktails.json'), JSON.stringify(cocktailsTable, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(dataDir, 'cocktail_ingredients.json'), JSON.stringify(mappingTable, null, 2) + '\n', 'utf8');

  const dbPayload = {
    schema_version: 1,
    generated_at: generatedAt,
    db_hash: dbHash,
    ingredient_categories: masterIngJson.categories,
    cocktail_categories: BASE_CATEGORIES,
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
    cocktailCount: masterCocktails.length,
    mappingCount: cocktailIngredients.length
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const stats = buildNormalizedDatabase();
  console.log(
    `Built CocktailDB tables: master_ingredients=${stats.ingredientCount}, master_cocktails=${stats.cocktailCount}, cocktail_ingredients=${stats.mappingCount} (hash=${stats.dbHash})`
  );
}
