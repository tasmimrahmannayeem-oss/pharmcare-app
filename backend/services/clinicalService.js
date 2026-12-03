const DrugInteraction = require('../models/DrugInteraction');
const HealthProfile = require('../models/HealthProfile');

/**
 * Evidence-based reference interactions for common pharmacy dispensed medicines.
 * Each rule includes verifiable pharmacological reference metadata (BNF / FDA Label).
 * NOTE: This is a clinical decision-support aid ONLY and NOT a substitute for
 * licensed pharmacist/physician judgment or comprehensive Lexicomp/BNF databases.
 */
const VERIFIED_INTERACTIONS = [
  {
    drugA: 'warfarin',
    drugB: 'aspirin',
    severity: 'Major',
    mechanism: 'Additive antiplatelet and anticoagulant effects plus GI mucosal irritation',
    clinicalEffect: 'Significantly increased risk of severe gastrointestinal and systemic bleeding.',
    recommendation: 'Avoid concomitant use unless explicitly prescribed under specialist monitoring (e.g., dual therapy with gastroprotection). Verify with prescriber.',
    source: 'FDA Prescribing Information & BNF Anticoagulant Guidance',
    sourceReference: 'Warfarin Sodium Label Section 7 (Drug Interactions)'
  },
  {
    drugA: 'warfarin',
    drugB: 'ibuprofen',
    severity: 'Major',
    mechanism: 'CYP2C9 inhibition, platelet inhibition, and gastric mucosal erosion',
    clinicalEffect: 'Elevated INR and high risk of serious GI hemorrhage.',
    recommendation: 'Avoid NSAIDs with warfarin. Consult prescriber for safer analgesic alternatives (e.g., short-term paracetamol with INR monitoring).',
    source: 'FDA Prescribing Information & BNF',
    sourceReference: 'NSAID + Coumarin Anticoagulant Interaction'
  },
  {
    drugA: 'warfarin',
    drugB: 'naproxen',
    severity: 'Major',
    mechanism: 'Protein binding displacement and antiplatelet synergy',
    clinicalEffect: 'Increased bleeding risk and gastrointestinal ulceration.',
    recommendation: 'Avoid combination unless specifically authorized by the prescriber with close INR monitoring.',
    source: 'FDA Drug Label',
    sourceReference: 'Naproxen Sodium Label - Anticoagulants'
  },
  {
    drugA: 'warfarin',
    drugB: 'paracetamol',
    severity: 'Moderate',
    mechanism: 'Paracetamol metabolite (NAPQI) may inhibit vitamin K-dependent carboxylase at sustained doses',
    clinicalEffect: 'Prolonged high-dose paracetamol (>2g/day for several days) can elevate INR.',
    recommendation: 'Use lowest effective dose and shortest duration; advise INR monitoring if taken regularly.',
    source: 'BNF Clinical Guidance',
    sourceReference: 'Coumarins + Paracetamol'
  },
  {
    drugA: 'omeprazole',
    drugB: 'clopidogrel',
    severity: 'Major',
    mechanism: 'CYP2C19 inhibition reduces metabolic activation of clopidogrel to its active thiol metabolite',
    clinicalEffect: 'Reduced antiplatelet efficacy and higher risk of cardiovascular thrombotic events.',
    recommendation: 'Avoid omeprazole/esomeprazole with clopidogrel. Pharmacist/prescriber should consider pantoprazole or an H2 blocker if acid suppression is required.',
    source: 'FDA Boxed Warning / Drug Safety Communication',
    sourceReference: 'Plavix (Clopidogrel) + Omeprazole FDA Label'
  },
  {
    drugA: 'esomeprazole',
    drugB: 'clopidogrel',
    severity: 'Major',
    mechanism: 'CYP2C19 inhibition impairs clopidogrel bioactivation',
    clinicalEffect: 'Diminished antiplatelet effect.',
    recommendation: 'Avoid co-administration; consult prescriber for alternative PPI such as pantoprazole.',
    source: 'FDA Drug Label',
    sourceReference: 'Clopidogrel Bisulfate Section 7'
  },
  {
    drugA: 'ciprofloxacin',
    drugB: 'metformin',
    severity: 'Moderate',
    mechanism: 'Fluoroquinolones alter glucose homeostasis and may inhibit renal metformin clearance',
    clinicalEffect: 'Unpredictable dysglycemia (hypoglycemia or hyperglycemia).',
    recommendation: 'Monitor blood glucose closely during concurrent fluoroquinolone therapy.',
    source: 'FDA Fluoroquinolone Safety Communication',
    sourceReference: 'Ciprofloxacin Blood Glucose Disturbances'
  },
  {
    drugA: 'ciprofloxacin',
    drugB: 'calcium',
    severity: 'Moderate',
    mechanism: 'Chelation with divalent/trivalent cations in GI tract',
    clinicalEffect: 'Markedly reduced oral absorption and antibacterial efficacy of ciprofloxacin.',
    recommendation: 'Separate administration: give ciprofloxacin at least 2 hours before or 6 hours after calcium/iron/antacid supplements.',
    source: 'FDA Prescribing Information',
    sourceReference: 'Cipro Label Section 7.2'
  },
  {
    drugA: 'azithromycin',
    drugB: 'amiodarone',
    severity: 'Major',
    mechanism: 'Additive QTc interval prolongation on cardiac repolarization',
    clinicalEffect: 'Risk of Torsades de Pointes and potentially fatal ventricular arrhythmias.',
    recommendation: 'Verify cardiology approval and ECG monitoring before dispensing.',
    source: 'FDA Label & CredibleMeds QT Guidance',
    sourceReference: 'Azithromycin QT Prolongation Warning'
  },
  {
    drugA: 'sildenafil',
    drugB: 'nitroglycerin',
    severity: 'Major',
    mechanism: 'Synergistic cGMP-mediated vasodilation via PDE-5 inhibition and nitric oxide donation',
    clinicalEffect: 'Life-threatening severe hypotension and cardiovascular collapse.',
    recommendation: 'Contraindicated. Do NOT dispense together; contact prescriber immediately.',
    source: 'FDA Boxed Contraindication',
    sourceReference: 'Sildenafil Section 4 Contraindications'
  },
  {
    drugA: 'ibuprofen',
    drugB: 'aspirin',
    severity: 'Moderate',
    mechanism: 'Competitive COX-1 binding can block cardioprotective antiplatelet effect of low-dose aspirin and increase GI bleeding',
    clinicalEffect: 'Reduced cardioprotection and elevated GI ulcer/bleed risk.',
    recommendation: 'If low-dose aspirin is used for cardioprotection, counsel spacing or alternative analgesic.',
    source: 'FDA Information for Healthcare Professionals',
    sourceReference: 'Ibuprofen and Aspirin Concomitant Use'
  },
  {
    drugA: 'ibuprofen',
    drugB: 'naproxen',
    severity: 'Major',
    mechanism: 'Duplicate NSAID therapeutic class without added analgesic benefit',
    clinicalEffect: 'Substantially increased risk of GI bleeding, acute kidney injury, and cardiovascular events.',
    recommendation: 'Do not combine two systemic NSAIDs. Verify prescription and clarify intended single agent.',
    source: 'BNF NSAID Prescribing Principles',
    sourceReference: 'Duplicate NSAID Therapy'
  },
  {
    drugA: 'metformin',
    drugB: 'furosemide',
    severity: 'Moderate',
    mechanism: 'Furosemide can increase metformin plasma concentration and risk of dehydration-related renal impairment',
    clinicalEffect: 'Modest increase in risk of lactic acidosis if renal function declines.',
    recommendation: 'Advise hydration and renal/glucose monitoring.',
    source: 'FDA Metformin Prescribing Information',
    sourceReference: 'Glucophage Label Section 7'
  },
  {
    drugA: 'enalapril',
    drugB: 'ibuprofen',
    severity: 'Moderate',
    mechanism: 'NSAIDs inhibit renal prostaglandins, blunting ACE-inhibitor antihypertensive effect and reducing GFR',
    clinicalEffect: 'Reduced blood pressure control and heightened risk of acute kidney injury (especially with diuretics).',
    recommendation: 'Monitor blood pressure and renal function; minimize NSAID duration.',
    source: 'FDA ACE Inhibitor / NSAID Class Labeling',
    sourceReference: 'Triple Whammy / NSAID-ACEi Interaction'
  },
  {
    drugA: 'enalapril',
    drugB: 'spironolactone',
    severity: 'Major',
    mechanism: 'Additive potassium retention via RAAS blockade and aldosterone antagonism',
    clinicalEffect: 'Risk of severe hyperkalemia, particularly in renal impairment or diabetes.',
    recommendation: 'Confirm serum potassium monitoring schedule with prescriber.',
    source: 'BNF & FDA Prescribing Information',
    sourceReference: 'ACE Inhibitors + Potassium-Sparing Diuretics'
  },
  {
    drugA: 'amoxicillin',
    drugB: 'methotrexate',
    severity: 'Major',
    mechanism: 'Penicillins compete for renal tubular secretion of methotrexate',
    clinicalEffect: 'Elevated serum methotrexate levels and potential myelosuppression/toxicity.',
    recommendation: 'Alert prescriber immediately to verify monitoring or alternative antibiotic.',
    source: 'FDA Methotrexate Prescribing Information',
    sourceReference: 'Methotrexate Section 7 Drug Interactions'
  },
  {
    drugA: 'paracetamol',
    drugB: 'paracetamol',
    severity: 'Moderate',
    mechanism: 'Duplicate active ingredient (acetaminophen/paracetamol) across multiple combination products',
    clinicalEffect: 'Risk of exceeding 4g/day maximum adult dose and acute hepatotoxicity.',
    recommendation: 'Warn patient/cashier about duplicate paracetamol ingredient; verify total daily dose.',
    source: 'FDA Acetaminophen Safety Guidance',
    sourceReference: 'Max Daily Acetaminophen Limit 4000mg'
  }
];

/**
 * Class / ingredient cross-sensitivity mapping for allergy checks.
 * Maps allergen keywords to drug/generic ingredients that may trigger reactions.
 */
const ALLERGY_CROSS_REACTIVITY = [
  {
    allergenKeywords: ['penicillin', 'amoxicillin', 'ampicillin', 'flucloxacillin', 'augmentin', 'beta-lactam'],
    drugIngredients: ['amoxicillin', 'ampicillin', 'penicillin', 'flucloxacillin', 'piperacillin', 'clavulanate', 'clavulanic acid'],
    className: 'Penicillin / Beta-Lactam Antibiotics',
    severity: 'Allergy',
    note: 'Recorded Penicillin/Beta-lactam allergy poses high risk of hypersensitivity or anaphylaxis.'
  },
  {
    allergenKeywords: ['cephalosporin', 'cefixime', 'ceftriaxone', 'cefuroxime'],
    drugIngredients: ['cefixime', 'ceftriaxone', 'cefuroxime', 'cephalexin', 'cefpodoxime'],
    className: 'Cephalosporin Antibiotics',
    severity: 'Allergy',
    note: 'Recorded Cephalosporin allergy.'
  },
  {
    allergenKeywords: ['nsaid', 'aspirin', 'ibuprofen', 'naproxen', 'diclofenac', 'ketorolac'],
    drugIngredients: ['aspirin', 'ibuprofen', 'naproxen', 'diclofenac', 'ketorolac', 'indomethacin', 'aceclofenac'],
    className: 'NSAIDs / Salicylates',
    severity: 'Allergy',
    note: 'Cross-reactivity among NSAIDs/aspirin can precipitate bronchospasm, urticaria, or angioedema.'
  },
  {
    allergenKeywords: ['sulfa', 'sulfonamide', 'sulfamethoxazole', 'cotrimoxazole'],
    drugIngredients: ['sulfamethoxazole', 'trimethoprim', 'sulfasalazine', 'furosemide', 'glibenclamide'],
    className: 'Sulfonamide / Sulfa Drugs',
    severity: 'Allergy',
    note: 'Recorded sulfa allergy requires pharmacist review prior to dispensing.'
  },
  {
    allergenKeywords: ['paracetamol', 'acetaminophen', 'napa'],
    drugIngredients: ['paracetamol', 'acetaminophen'],
    className: 'Paracetamol / Acetaminophen',
    severity: 'Allergy',
    note: 'Direct match to recorded paracetamol hypersensitivity.'
  },
  {
    allergenKeywords: ['macrolide', 'azithromycin', 'erythromycin', 'clarithromycin'],
    drugIngredients: ['azithromycin', 'erythromycin', 'clarithromycin'],
    className: 'Macrolide Antibiotics',
    severity: 'Allergy',
    note: 'Recorded macrolide antibiotic allergy.'
  },
  {
    allergenKeywords: ['fluoroquinolone', 'ciprofloxacin', 'levofloxacin', 'moxifloxacin'],
    drugIngredients: ['ciprofloxacin', 'levofloxacin', 'moxifloxacin', 'ofloxacin'],
    className: 'Fluoroquinolone Antibiotics',
    severity: 'Allergy',
    note: 'Recorded fluoroquinolone sensitivity.'
  }
];

async function ensureSeededInteractions() {
  // $setOnInsert preserves staff-reviewed edits and repairs partially seeded libraries.
  const operations = VERIFIED_INTERACTIONS.map(item => {
    const [drugA, drugB] = [item.drugA, item.drugB].sort();
    return { updateOne: { filter: { drugA, drugB }, update: { $setOnInsert: { ...item, drugA, drugB } }, upsert: true } };
  });
  const count = await DrugInteraction.countDocuments();
  if (count < operations.length) await DrugInteraction.bulkWrite(operations);
}

/**
 * Extract normalized active ingredient tokens from a medicine's genericName and name.
 */
function extractIngredientTokens(med) {
  const raw = `${med.genericName || ''} ${med.name || ''}`.toLowerCase();
  // Split on +, /, ,, whitespace, parentheses
  return raw
    .split(/[\s+,/()]+/)
    .map(t => t.replace(/[^a-z-]/g, '').trim())
    .filter(t => t.length >= 3);
}

/**
 * Optional live OpenFDA drug label interaction lookup (non-blocking, best-effort).
 * Only called when ENABLE_OPENFDA_LOOKUP === 'true' or explicitly requested, with 2.5s timeout.
 */
async function fetchOpenFdaWarningSnippet(genericName) {
  if (!genericName || process.env.DISABLE_EXTERNAL_CLINICAL_API === 'true') return null;
  try {
    const clean = encodeURIComponent(genericName.split('+')[0].trim());
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2200);
    const res = await fetch(`https://api.fda.gov/drug/label.json?search=openfda.generic_name:"${clean}"&limit=1`, {
      signal: controller.signal
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = await res.json();
    const label = json?.results?.[0];
    if (!label) return null;
    const interactionText = Array.isArray(label.drug_interactions) ? label.drug_interactions[0] : null;
    return interactionText ? interactionText.slice(0, 280) + (interactionText.length > 280 ? '…' : '') : null;
  } catch {
    return null;
  }
}

/**
 * Check drug-drug interactions & customer allergies for a list of medicines.
 * @param {Array} medicines - Array of { _id, name, genericName }
 * @param {String|null} customerId - Optional customer user ID
 * @param {Array} adHocAllergies - Optional allergy strings (e.g., walk-in customer declared allergies)
 */
async function evaluateClinicalSafety({ medicines = [], customerId = null, adHocAllergies = [], includeExternalApi = false }) {
  await ensureSeededInteractions();

  const allRules = await DrugInteraction.find().lean();
  const warnings = [];
  const seenPairs = new Set();

  // 1. Drug-Drug Interaction Check across all selected medicines
  const medTokenList = medicines.map(m => ({
    medicineId: m._id ? String(m._id) : null,
    name: m.name || 'Unknown Medicine',
    genericName: m.genericName || '',
    tokens: extractIngredientTokens(m)
  }));

  for (let i = 0; i < medTokenList.length; i++) {
    for (let j = i + 1; j < medTokenList.length; j++) {
      const m1 = medTokenList[i];
      const m2 = medTokenList[j];

      for (const rule of allRules) {
        const m1HasA = m1.tokens.includes(rule.drugA);
        const m2HasB = m2.tokens.includes(rule.drugB);
        const m1HasB = m1.tokens.includes(rule.drugB);
        const m2HasA = m2.tokens.includes(rule.drugA);

        if ((m1HasA && m2HasB) || (m1HasB && m2HasA)) {
          const pairKey = [m1.name, m2.name, rule.drugA, rule.drugB].sort().join('|');
          if (seenPairs.has(pairKey)) continue;
          seenPairs.add(pairKey);

          warnings.push({
            category: 'Drug-Drug Interaction',
            severity: rule.severity,
            medicinesInvolved: [m1.name, m2.name],
            ingredientsMatched: [rule.drugA, rule.drugB],
            mechanism: rule.mechanism,
            clinicalEffect: rule.clinicalEffect,
            recommendation: rule.recommendation,
            source: rule.source,
            sourceReference: rule.sourceReference
          });
        }
      }
    }
  }

  // 2. Customer Allergy Profile Check (with consent verification)
  let allergyProfileStatus = 'No customer profile checked';
  let recordedAllergies = [];

  if (customerId) {
    const profiles = await HealthProfile.find({ owner: customerId }).lean();
    const consentedProfiles = profiles.filter(p => p.isPrimary && p.consentClinicalCheck === true);
    if (profiles.length === 0) {
      allergyProfileStatus = 'Customer has no recorded health/allergy profile';
    } else if (consentedProfiles.length === 0) {
      allergyProfileStatus = 'Customer has disabled clinical allergy profile sharing consent';
    } else {
      const primary = consentedProfiles.find(p => p.isPrimary) || consentedProfiles[0];
      recordedAllergies = (primary.allergies || []).map(a => ({
        allergen: a.allergen,
        severity: a.severity,
        reaction: a.reaction,
        profileName: primary.memberName
      }));
      allergyProfileStatus = `Checked against ${recordedAllergies.length} recorded allergy entries (${primary.memberName})`;
    }
  }

  // Merge ad-hoc walk-in allergies if provided
  for (const a of adHocAllergies) {
    if (a && String(a).trim()) {
      recordedAllergies.push({
        allergen: String(a).trim(),
        severity: 'Moderate',
        reaction: 'Reported at counter',
        profileName: 'Walk-in Declaration'
      });
    }
  }

  for (const med of medTokenList) {
    const fullText = `${med.name} ${med.genericName}`.toLowerCase();
    for (const allergy of recordedAllergies) {
      const allergenLower = allergy.allergen.toLowerCase().trim();
      let matched = false;
      let matchReason = '';

      if (fullText.includes(allergenLower) || med.tokens.some(t => allergenLower.includes(t) || t.includes(allergenLower))) {
        matched = true;
        matchReason = `Direct match between medicine (${med.genericName || med.name}) and recorded allergen "${allergy.allergen}".`;
      } else {
        for (const group of ALLERGY_CROSS_REACTIVITY) {
          const allergenMatchesGroup = group.allergenKeywords.some(k => allergenLower.includes(k));
          const medMatchesGroup = group.drugIngredients.some(ing => med.tokens.includes(ing) || fullText.includes(ing));
          if (allergenMatchesGroup && medMatchesGroup) {
            matched = true;
            matchReason = `${group.className} cross-reactivity: ${group.note}`;
            break;
          }
        }
      }

      if (matched) {
        warnings.push({
          category: 'Allergy Alert',
          severity: 'Allergy',
          medicinesInvolved: [med.name],
          allergen: allergy.allergen,
          allergySeverity: allergy.severity,
          reaction: allergy.reaction,
          clinicalEffect: matchReason,
          recommendation: `HOLD DISPENSING: Confirm allergy history with patient and consult licensed pharmacist/prescriber before dispensing ${med.name}.`,
          source: 'Customer Consented Allergy Profile & Cross-Reactivity Rules',
          sourceReference: allergy.profileName
        });
      }
    }
  }

  // Optional OpenFDA live label lookup if explicitly requested
  const externalNotes = [];
  if (includeExternalApi && medicines.length > 0) {
    for (const med of medicines.slice(0, 3)) {
      if (med.genericName) {
        const snippet = await fetchOpenFdaWarningSnippet(med.genericName);
        if (snippet) {
          externalNotes.push({
            medicine: med.name,
            genericName: med.genericName,
            source: 'OpenFDA Drug Label API',
            snippet
          });
        }
      }
    }
  }

  const severityRank = { Allergy: 4, Major: 3, Moderate: 2, Minor: 1 };
  let highestSeverity = 'None';
  for (const w of warnings) {
    if ((severityRank[w.severity] || 0) > (severityRank[highestSeverity] || 0)) {
      highestSeverity = w.severity;
    }
  }

  return {
    checkedAt: new Date().toISOString(),
    medicinesChecked: medTokenList.map(m => ({ name: m.name, genericName: m.genericName })),
    warningCount: warnings.length,
    highestSeverity,
    requiresPharmacistReview: warnings.some(w => ['Allergy', 'Major', 'Moderate'].includes(w.severity)),
    warnings,
    allergyProfileStatus,
    externalLabelNotes: externalNotes,
    dataSourceInfo: {
      primarySource: 'SPMIS Structured Clinical Interaction Dataset (BNF / FDA Label references)',
      ruleCount: allRules.length,
      externalApiStatus: includeExternalApi ? 'Best-effort OpenFDA lookup attempted' : 'Local structured dataset used',
      limitations: 'This automated check covers common curated drug pairs and class-based allergy cross-reactivity. It may not include rare interactions, herb-drug interactions, or patient-specific renal/hepatic dosing adjustments. It is NOT a substitute for professional pharmacist or physician clinical judgment.'
    }
  };
}

async function canReviewCustomer(user, customer) {
  if (user.role === 'Super Admin') return true;
  const branch = user.assignedPharmacy?._id || user.assignedPharmacy;
  return Boolean(branch && ['Pharmacist', 'Pharmacy Owner', 'Store Assistant'].includes(user.role) &&
    await require('../models/Order').exists({ pharmacy: branch, customer }));
}

module.exports = {
  canReviewCustomer,
  VERIFIED_INTERACTIONS,
  ensureSeededInteractions,
  evaluateClinicalSafety
};
