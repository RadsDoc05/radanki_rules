'use strict';
// Automatic validator for cases/library.json in RadsDoc05/radanki_rules.
// Zero external dependencies; runs in GitHub Actions on pushes/PRs touching cases/**.
// Usage: node scripts/validate-library.js [path/to/library.json]

const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '..');
const LIB_PATH = process.argv[2] ? path.resolve(process.argv[2]) : path.join(REPO_ROOT, 'cases', 'library.json');
const IMAGES_DIR = path.join(REPO_ROOT, 'cases', 'images');

const ORAL_CATEGORIES = ['Abdominal', 'Breast', 'Cardiothoracic', 'MSK', 'Neuro', 'Nuclear', 'Peds'];

// Spoiler check logic ported from radanki/oral_sim.js with modality/technique and context exclusions
const KNOWN_ACRONYMS = [
  ['AVF', /arterio-?\s?venous fistula/i], ['AVM', /arterio-?\s?venous malformation/i], ['PAVM', /pulmonary arterio-?\s?venous malformation/i],
  ['HCC', /hepatocellular carcinoma/i], ['RCC', /renal cell carcinoma/i], ['DCIS', /ductal carcinoma in situ/i], ['IDC', /invasive ductal carcinoma/i],
  ['ILC', /invasive lobular carcinoma/i], ['SAH', /subarachnoid h(a)?emorrhage/i], ['SDH', /subdural h(a)?ematoma/i], ['EDH', /epidural h(a)?ematoma/i],
  ['ICH', /intracerebral h(a)?emorrhage|intracranial h(a)?emorrhage/i], ['PE', /pulmonary embol/i], ['DVT', /deep (vein|venous) thrombosis/i],
  ['AAA', /abdominal aortic aneurysm/i], ['GIST', /gastrointestinal stromal tumou?r/i], ['NEC', /necrotizing enterocolitis/i],
  ['SCFE', /slipped capital femoral epiphysis/i], ['NAT', /non-?accidental trauma/i], ['FNH', /focal nodular hyperplasia/i], ['AML', /angiomyolipoma/i],
  ['TOA', /tubo-?ovarian abscess/i], ['PID', /pelvic inflammatory disease/i], ['GBM', /glioblastoma/i], ['MS', /multiple sclerosis/i],
  ['ABPA', /allergic bronchopulmonary aspergillosis/i], ['UIP', /usual interstitial pneumonia/i], ['NSIP', /nonspecific interstitial pneumonia/i],
  ['PVNS', /pigmented villonodular synovitis/i], ['ACL', /anterior cruciate ligament/i], ['TB', /tuberculosis/i], ['CHD', /congenital heart disease/i],
  ['VUR', /vesicoureteral reflux/i], ['UPJ', /ureteropelvic junction/i], ['PRES', /posterior reversible encephalopathy/i], ['CJD', /creutzfeldt/i],
  ['ADEM', /acute disseminated encephalomyelitis/i], ['HHT', /hereditary h(a)?emorrhagic telangiectasia/i], ['LCH', /langerhans cell histiocytosis/i],
];

const DX_GENERIC = new Set((
  'acute chronic subacute left right bilateral disease syndrome type with without primary secondary benign malignant lesion lesions ' +
  'mass masses finding findings sign related associated induced multiple single large small severe mild early late post status complication complications ' +
  'case patient tumor tumour change changes process variant normal abnormal partial complete upper lower anterior posterior medial lateral diffuse'
).split(' '));

const DX_CONTEXT = new Set((
  'breast liver hepatic kidney renal lung lungs pulmonary brain cerebral spine spinal bone bones heart cardiac splenic spleen pancreas pancreatic ' +
  'bowel colon colonic ovary ovarian uterus uterine prostate bladder thyroid parathyroid neck head chest thorax thoracic abdomen abdominal pelvic pelvis knee shoulder ' +
  'wrist ankle elbow femur femoral tibia tibial humerus humeral skull orbit orbital sinus sinuses vertebral artery arterial vein venous aorta aortic ' +
  'after before core biopsy surgery surgical grafting trauma traumatic child children adult infant infantile neonate neonatal pediatric paediatric congenital report rare ' +
  'unusual presentation review literature mimicking causing presenting following patient woman women year years old female male large giant ' +
  'stage grade high low recurrent unilateral distal proximal central peripheral internal external common'
).split(' '));

const MODALITY_AND_COMMON_IGNORE = new Set([
  'scintigraphy', 'perfusion', 'fdg', 'pet', 'pet/ct', 'hida', 'spect', 'mri', 'ct',
  'ultrasound', 'radiograph', 'bone scan', 'sestamibi', 'localization',
  'injury', 'foreign', 'preterm', 'autologous',
]);

const IGNORE_ACRONYMS = new Set(['FDG', 'PET', 'HIDA', 'SPECT', 'MRI', 'CT']);

function escRe(x) {
  return String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripParentheticals(s) {
  return String(s || '').replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
}

function spoilerTerms(diagnosis, spoilerReviewed) {
  const reviewed = new Set((Array.isArray(spoilerReviewed) ? spoilerReviewed : []).map(w => String(w || '').toLowerCase().trim()).filter(Boolean));
  const t = stripParentheticals(diagnosis);
  const phrases = new Set();
  const acronyms = new Set();
  if (!t) return { phrases: [], acronyms: [] };

  const lowFull = t.toLowerCase();
  if (lowFull.length >= 4 && !MODALITY_AND_COMMON_IGNORE.has(lowFull) && !reviewed.has(lowFull)) {
    phrases.add(lowFull);
  }
  for (const part of t.split(/[/(),;:]+|\s+-\s+/)) {
    const pt = part.trim().toLowerCase();
    if (pt.length >= 5 && !DX_CONTEXT.has(pt) && !MODALITY_AND_COMMON_IGNORE.has(pt) && !reviewed.has(pt)) {
      phrases.add(pt);
    }
  }
  for (const w of lowFull.match(/[a-z][a-z-]{3,}/g) || []) {
    if (!DX_GENERIC.has(w) && !DX_CONTEXT.has(w) && !MODALITY_AND_COMMON_IGNORE.has(w) && !reviewed.has(w) && w.length >= 5) {
      phrases.add(w);
    }
  }
  for (const [ac, re] of KNOWN_ACRONYMS) {
    if (re.test(t) && !IGNORE_ACRONYMS.has(ac) && !reviewed.has(ac.toLowerCase())) acronyms.add(ac);
  }
  for (const m of t.match(/\b[A-Z]{2,6}\b/g) || []) {
    if (!IGNORE_ACRONYMS.has(m) && !reviewed.has(m.toLowerCase())) acronyms.add(m);
  }
  return { phrases: Array.from(phrases), acronyms: Array.from(acronyms) };
}

function spoilerHit(text, terms) {
  const low = ' ' + String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ';
  for (const p of terms.phrases) {
    const k = ' ' + p.replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
    if (k.trim().length >= 4 && (low.includes(k) || (k.trim().length >= 6 && low.includes(' ' + k.trim())))) return p;
  }
  for (const a of terms.acronyms) {
    if (new RegExp('(^|[^A-Za-z])' + escRe(a) + '([^A-Za-z]|$)').test(String(text || ''))) return a;
  }
  return '';
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function isNonEmptyArray(v) {
  return Array.isArray(v) && v.length > 0;
}

function checkApprovedLicense(c) {
  const lic = String((c.source && c.source.license) || '').trim();
  const flag = c.licenseFlag || (c.source && c.source.licenseFlag);
  const terms = Array.isArray(c.licenseTerms) ? c.licenseTerms : [];
  if (!lic) return 'missing source.license';
  if (/^(?:cc[\s-]*by)(?:\s+\d+(?:\.\d+)?)?$/i.test(lic)) return null;
  if (/^cc0(?:\s+\d+(?:\.\d+)?)?$/i.test(lic)) return null;
  if (/^(?:cc[\s-]*by-nc)(?:\s+\d+(?:\.\d+)?)?$/i.test(lic)) {
    return flag === 'NC' ? null : `CC BY-NC license ("${lic}") requires licenseFlag "NC"`;
  }
  if (/^(?:cc[\s-]*by-nc-nd)(?:\s+\d+(?:\.\d+)?)?$/i.test(lic)) {
    const miss = [];
    if (flag !== 'NC') miss.push('licenseFlag "NC"');
    if (!terms.includes('ND')) miss.push('licenseTerms ["ND"]');
    if (c.imagesUnchanged !== true) miss.push('imagesUnchanged: true');
    return miss.length ? `CC BY-NC-ND license requires ${miss.join(', ')}` : null;
  }
  if (/^(?:cc[\s-]*by-nc-sa)(?:\s+\d+(?:\.\d+)?)?$/i.test(lic)) {
    const miss = [];
    if (flag !== 'NC') miss.push('licenseFlag "NC"');
    if (!terms.includes('SA')) miss.push('licenseTerms ["SA"]');
    if (c.imagesUnchanged !== true) miss.push('imagesUnchanged: true');
    return miss.length ? `CC BY-NC-SA license requires ${miss.join(', ')}` : null;
  }
  return `disallowed license "${lic}" (only CC BY, CC0, CC BY-NC, CC BY-NC-ND, CC BY-NC-SA with required flags)`;
}

const REPO_IMAGE_URL_RE = /^(?:https:\/\/raw\.githubusercontent\.com\/RadsDoc05\/radanki_rules\/main\/)?cases\/images\/(.+)$/;

function checkImageUrl(url) {
  if (!isNonEmptyString(url)) return 'empty image URL';
  const m = REPO_IMAGE_URL_RE.exec(url.trim());
  if (!m) return `image URL does not point to cases/images/ in this repo: ${url}`;
  let rel;
  try {
    rel = decodeURIComponent(m[1]);
  } catch {
    return `malformed image URL encoding: ${url}`;
  }
  const fullPath = path.resolve(IMAGES_DIR, rel);
  if (!fullPath.startsWith(IMAGES_DIR + path.sep)) {
    return `image URL escapes cases/images/: ${url}`;
  }
  if (!fs.existsSync(fullPath)) {
    return `image file missing in cases/images/: ${rel}`;
  }
  const st = fs.statSync(fullPath);
  if (!st.isFile() || st.size === 0) {
    return `image path is not a non-empty file: ${rel}`;
  }
  return null;
}

function main() {
  const errors = [];
  let lib;
  try {
    lib = JSON.parse(fs.readFileSync(LIB_PATH, 'utf8'));
  } catch (e) {
    console.error(`FAIL library.json: failed to parse (${e.message})`);
    process.exit(1);
  }

  if (!lib || typeof lib !== 'object') {
    console.error('FAIL library.json: root must be a JSON object');
    process.exit(1);
  }
  const ver = Number(lib.version);
  if (lib.version === null || lib.version === '' || !Number.isFinite(ver) || ver < 5) {
    errors.push(`library.json: top-level "version" must be >= 5 (got ${JSON.stringify(lib.version)})`);
  }
  if (!Array.isArray(lib.cases)) {
    console.error('FAIL library.json: top-level "cases" must be an array');
    process.exit(1);
  }

  const seenIds = new Set();
  const approvedByCat = Object.fromEntries(ORAL_CATEGORIES.map(c => [c, 0]));
  let approvedCount = 0;
  let draftCount = 0;
  const exposure = { approvedNC: 0, approvedND: 0, approvedSA: 0, draftNC: 0, draftND: 0, draftSA: 0 };

  const RADIOPAEDIA_OR_COURTESY_RE = /\bradiopaedia\b|courtesy\s+of/i;
  let radFieldsScanned = 0;
  const radHits = [];
  function scanRadText(tag, field, val) {
    if (!isNonEmptyString(val)) return;
    radFieldsScanned++;
    const m = RADIOPAEDIA_OR_COURTESY_RE.exec(val);
    if (m) {
      const start = Math.max(0, m.index - 30);
      const end = Math.min(val.length, m.index + m[0].length + 30);
      const snippet = val.slice(start, end).replace(/\s+/g, ' ').trim();
      radHits.push({ tag, field, snippet });
      errors.push(`${tag}: Radiopaedia/"courtesy of" match in ${field}: "${snippet}"`);
    }
  }

  for (let i = 0; i < lib.cases.length; i++) {
    const c = lib.cases[i] || {};
    const tag = isNonEmptyString(c.id) ? c.id : `(index ${i}, no id)`;

    if (!isNonEmptyString(c.id)) {
      errors.push(`${tag}: missing id`);
    } else if (seenIds.has(c.id)) {
      errors.push(`${tag}: duplicate id`);
    } else {
      seenIds.add(c.id);
    }

    const licStr = String((c.source && c.source.license) || '');
    const isNC = c.licenseFlag === 'NC' || /nc|non-?commercial/i.test(licStr);
    const isND = (Array.isArray(c.licenseTerms) && c.licenseTerms.includes('ND')) || /\bnd\b|-nd\b/i.test(licStr);
    const isSA = (Array.isArray(c.licenseTerms) && c.licenseTerms.includes('SA')) || /\bsa\b|-sa\b/i.test(licStr);

    const isApproved = c.status === 'approved';
    if (isApproved) {
      approvedCount++;
      if (isNC) exposure.approvedNC++;
      if (isND) exposure.approvedND++;
      if (isSA) exposure.approvedSA++;

      if (ORAL_CATEGORIES.includes(c.category)) {
        approvedByCat[c.category]++;
      } else {
        errors.push(`${tag}: invalid or missing category ${JSON.stringify(c.category)} (expected one of: ${ORAL_CATEGORIES.join(', ')})`);
      }

      if (!isNonEmptyString(c.diagnosis)) errors.push(`${tag}: missing diagnosis`);
      if (!isNonEmptyString(c.clinicalCue)) errors.push(`${tag}: missing clinicalCue`);
      if (!isNonEmptyArray(c.images)) errors.push(`${tag}: missing or empty images[]`);
      if (!c.source || !isNonEmptyString(c.source.license)) errors.push(`${tag}: missing source.license`);
      if (!c.source || !isNonEmptyString(c.source.attribution)) errors.push(`${tag}: missing source.attribution`);
      if (!c.key || !isNonEmptyArray(c.key.findingsMust)) errors.push(`${tag}: missing or empty key.findingsMust`);
      if (!c.key || !isNonEmptyArray(c.key.nextSteps)) errors.push(`${tag}: missing or empty key.nextSteps`);
      if (!c.key || !isNonEmptyString(c.key.modelAnswer)) errors.push(`${tag}: missing key.modelAnswer`);

      const licErr = checkApprovedLicense(c);
      if (licErr) errors.push(`${tag}: ${licErr}`);

      const urls = [].concat(
        Array.isArray(c.images) ? c.images : [],
        Array.isArray(c.comparisonImages) ? c.comparisonImages : [],
        Array.isArray(c.followUpImages) ? c.followUpImages.flatMap(f => (f && Array.isArray(f.images) ? f.images : [])) : []
      );
      for (const u of urls) {
        const imgErr = checkImageUrl(u);
        if (imgErr) errors.push(`${tag}: ${imgErr}`);
      }
    } else {
      draftCount++;
      if (isNC) exposure.draftNC++;
      if (isND) exposure.draftND++;
      if (isSA) exposure.draftSA++;
    }

    // Radiopaedia / "courtesy of" scan across captions and source/case metadata
    if (Array.isArray(c.imageRefs)) {
      c.imageRefs.forEach((r, idx) => scanRadText(tag, `imageRefs[${idx}].caption`, r && r.caption));
    }
    if (Array.isArray(c.imageNotes)) {
      c.imageNotes.forEach((n, idx) => scanRadText(tag, `imageNotes[${idx}]`, n));
    }
    if (Array.isArray(c.comparisonNotes)) {
      c.comparisonNotes.forEach((n, idx) => scanRadText(tag, `comparisonNotes[${idx}]`, n));
    }
    if (c.source && typeof c.source === 'object') {
      scanRadText(tag, 'source.attribution', c.source.attribution);
      scanRadText(tag, 'source.title', c.source.title);
      scanRadText(tag, 'source.citation', c.source.citation);
      scanRadText(tag, 'source.url', c.source.url);
      scanRadText(tag, 'source.db', c.source.db);
    }
    scanRadText(tag, 'clinicalCue', c.clinicalCue);
    scanRadText(tag, 'diagnosis', c.diagnosis);
    if (c.key && typeof c.key === 'object') {
      scanRadText(tag, 'key.modelAnswer', c.key.modelAnswer);
    }

    // Spoiler check: clinicalCue against diagnosis (parentheticals stripped)
    if (isNonEmptyString(c.clinicalCue) && isNonEmptyString(c.diagnosis)) {
      const terms = spoilerTerms(c.diagnosis, c.spoilerReviewed);
      const hit = spoilerHit(c.clinicalCue, terms);
      if (hit) errors.push(`${tag}: clinicalCue fails spoiler check against diagnosis (matched "${hit}")`);
    }
  }

  // Short report
  console.log(`Library validation report (${path.relative(REPO_ROOT, LIB_PATH)})`);
  console.log(`  version: ${lib.version} | total: ${lib.cases.length} | approved: ${approvedCount} | draft/other: ${draftCount}`);
  console.log(`  paid-tier license exposure (approved): NC=${exposure.approvedNC} (of which ND=${exposure.approvedND}, SA=${exposure.approvedSA})`);
  if (draftCount > 0) {
    console.log(`  license flags (draft/other):           NC=${exposure.draftNC} (of which ND=${exposure.draftND}, SA=${exposure.draftSA})`);
  }
  console.log('  approved by category:');
  for (const cat of ORAL_CATEGORIES) {
    console.log(`    ${cat.padEnd(15)} ${approvedByCat[cat]}`);
  }
  console.log(`  Radiopaedia/"courtesy of" caption scan: ${radHits.length} hits across ${lib.cases.length} cases (${radFieldsScanned} captions/fields scanned)`);
  for (const h of radHits) {
    console.log(`    - ${h.tag} (${h.field}): "${h.snippet}"`);
  }

  if (errors.length) {
    console.log(`\nFAILED (${errors.length} issue${errors.length === 1 ? '' : 's'}):`);
    for (const e of errors) console.log(`  - ${e}`);
    process.exit(1);
  } else {
    console.log('\nPASSED (0 issues).');
    process.exit(0);
  }
}

main();
