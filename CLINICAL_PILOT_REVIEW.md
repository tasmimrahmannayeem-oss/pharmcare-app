# SPMIS clinical pilot review

Status: awaiting review by a qualified pharmacist. This worksheet inventories the built-in rules used by the pilot. The clinical service contains their matching terms, warning text and review thresholds. The local clinical reference page also displays the interaction rules stored in the database. Include any site-added rules in the review.

Reviewer and registration: ____________________   Date: ____________________   Code revision: ____________________

For each row, check the actual warning and matching behavior, identify a current product label or other authoritative reference and record the exact section. Enter an approval, a required correction or a decision to remove the rule. Record the follow-up and retest for each correction. Pre-populated references below are the current source labels in the application.

## Interaction rules

| Ingredients | Reference recorded in SPMIS | Reviewed source and section | Decision and follow-up |
|---|---|---|---|
| warfarin / aspirin | Warfarin Sodium Label Section 7 (Drug Interactions) | | |
| warfarin / ibuprofen | NSAID + Coumarin Anticoagulant Interaction | | |
| warfarin / naproxen | Naproxen Sodium Label - Anticoagulants | | |
| warfarin / paracetamol | Coumarins + Paracetamol | | |
| omeprazole / clopidogrel | Plavix (Clopidogrel) + Omeprazole FDA Label | | |
| esomeprazole / clopidogrel | Clopidogrel Bisulfate Section 7 | | |
| ciprofloxacin / metformin | Ciprofloxacin Blood Glucose Disturbances | | |
| ciprofloxacin / calcium | Cipro Label Section 7.2 | | |
| azithromycin / amiodarone | Azithromycin QT Prolongation Warning | | |
| sildenafil / nitroglycerin | Sildenafil Section 4 Contraindications | | |
| ibuprofen / aspirin | Ibuprofen and Aspirin Concomitant Use | | |
| ibuprofen / naproxen | Duplicate NSAID Therapy | | |
| metformin / furosemide | Glucophage Label Section 7 | | |
| enalapril / ibuprofen | Triple Whammy / NSAID-ACEi Interaction | | |
| enalapril / spironolactone | ACE Inhibitors + Potassium-Sparing Diuretics | | |
| amoxicillin / methotrexate | Methotrexate Section 7 Drug Interactions | | |
| paracetamol / paracetamol | Max Daily Acetaminophen Limit 4000mg | | |

## Allergy matching

| Matching group in the implementation | Reviewed source and section | Positive and negative cases examined | Decision and follow-up |
|---|---|---|---|
| Penicillin / Beta-Lactam Antibiotics | | | |
| Cephalosporin Antibiotics | | | |
| NSAIDs / Salicylates | | | |
| Sulfonamide / Sulfa Drugs | | | |
| Paracetamol / Acetaminophen | | | |
| Macrolide Antibiotics | | | |
| Fluoroquinolone Antibiotics | | | |

## Workflow checks

- Use synthetic patient profiles. Check consent granted and withdrawn, primary versus family profile and the effect of a branch assignment.
- Exercise one match and one non-match per group. Check generic and brand names, combination products, spelling and formulation differences, and overlapping or ambiguous terms.
- Inspect severity and warning text at checkout and POS. Verify what the assistant sees, which findings require a pharmacist and where the review decision appears in the order.
- Record any missing coverage or false reassurance. Database timestamps on seeded rules record application activity. Document the professional decision, date and reviewer here.

Pilot decision: ____________________   Outstanding corrections: ____________________
