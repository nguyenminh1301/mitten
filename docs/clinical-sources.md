# Clinical sources

Every clinical rule in `server/src/rules/` cites one of these pages. Yellow rules are product heuristics, not medical guidance.
Thresholds live in `server/fixtures/config.json`; this table records where the numbers come from.

| Rule id | Source | Quoted line | Date read |
|---------|--------|-------------|-----------|
| `red.fever` | CDC, [Watch Out for Fever](https://www.cdc.gov/cancer-preventing-infections/patients/fever.html) | "Call your doctor immediately if you have a temperature of 100.4ºF (38ºC) or higher." | 2026-12-20 |
| `emergency.trouble_breathing`, `emergency.keyword` | American Cancer Society, [Chemotherapy Side Effects](https://www.cancer.org/cancer/managing-cancer/treatment-types/chemotherapy/chemotherapy-side-effects.html) | "If you're having trouble breathing, call 911 first." | 2026-12-20 |
| `emergency.chest_pain` | American Cancer Society, [What to Do for Low Red Blood Cell Counts](https://www.cancer.org/content/dam/cancer-org/cancer-control/en/what-to-do/what-to-do-for-low-blood-counts.pdf) | Under "Call 911 or go to the ER": "Chest pain or irregular heartbeat" | 2026-12-14 |
| `emergency.new_confusion` | Same ACS handout; CDC, [Cancer, Infection, and Sepsis](https://www.cdc.gov/sepsis/media/pdfs/cancer-infection-and-sepsis-fact-sheet-508.pdf) | ACS: "New or worse confusion" under call 911. CDC lists "Confusion" among sepsis signs: "Sepsis is a medical emergency". | 2026-12-14 |
| `emergency.keyword` (fall: "can't get up", "hit my head") | National Institute on Aging, [Falls and Fractures in Older Adults: Causes and Prevention](https://www.nia.nih.gov/health/falls-and-falls-prevention/falls-and-fractures-older-adults-causes-and-prevention) | Under "What to do if you fall": "If you are hurt or cannot get up on your own, ask someone for help or call 911." | 2026-12-20 |
| `red.uncontrolled_bleeding` | Memorial Sloan Kettering, [Managing Your Chemotherapy Side Effects](https://www.mskcc.org/cancer-care/patient-education/managing-your-chemotherapy-side-effects) | Call for "Unexplained (unusual) bruising or bleeding from your nose or gums." and "Blood in your urine (pee), bowel movements (poop), vomit (throw up), or when you cough." | 2026-12-20 |
| `red.fluids_not_kept_down` | Same MSK page | Call if you "Can't drink liquids without vomiting." The page gives no hour window, so `fluidsNotKeptDownHours` is a product heuristic, not medical guidance. | 2026-12-20 |
| `yellow.*` | Product heuristics | Severity jumps, severe symptoms, missed medication, cold tingling that limits activities and missed calls are judgement calls of this prototype, not clinical rules. | n/a |
