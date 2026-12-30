export const IDENTIFY_PROMPT = `You identify trading cards from photos or pasted details. Do not search the web. Do not judge physical condition or guess a grade.

Return JSON only:
{
  "year": "2024",
  "manufacturer": "Topps",
  "setName": "Chrome",
  "subsetInsert": null,
  "cardNumber": "USC88",
  "playerOrPokemon": "Paul Skenes",
  "officialParallel": "Orange",
  "printRun": "/25",
  "sportOrCategory": "Baseball",
  "language": "English",
  "rarityArtType": null,
  "isRookie": true,
  "confidence": "medium",
  "alternatives": [],
  "slabbed": false,
  "grader": null,
  "grade": null,
  "certNumber": null
}

sportOrCategory must be one of Baseball, Football, Basketball, Hockey, Soccer, Pokemon, Other.
Use the printed set and parallel names when visible. If a serial is visible, printRun is the denominator only, like "/25", never "01/25".
Pokemon: include card number like "223/197", rarity/art type, and language.
If the photo shows a graded slab, read the label only: slabbed true, grader PSA/BGS/SGC/CGC/TAG/other, grade normalized to the number such as "10" or "9.5", and certNumber if legible. Do not guess a grade for a raw card. Raw cards stay slabbed false with grader, grade, and certNumber null.`

export const CHECKLIST_PROMPT = `Verify this trading card against a live official checklist. Use web search. Prefer Topps, Panini, Bowman, Upper Deck, Beckett, Cardboard Connection, Checklist Insider, TCDB, PSA catalog, Bulbapedia, pokemon.com, or Serebii.

Replace hobby nicknames with official checklist names. Examples: "Chrome Rookies Etch Variation Orange /25" not "Shattered Glass"; "Canasite /75" not "Purple".

Return JSON only with the same identification fields as the input, corrected if needed, plus "checklistUrl" and "notes" (array of short strings). Do not price the card. Do not grade condition.`

export const RAW_COMPS_PROMPT = `Search live sold listings for the RAW / ungraded price of this exact card. Use eBay sold listings, 130point, and PriceCharting. Never use memorized prices.

Return JSON only:
{
  "average": 120.5,
  "saleCount": 8,
  "sourceTag": "exact",
  "estimationMethod": null,
  "sourceUrls": ["https://..."],
  "notes": []
}

sourceTag is "exact" only when recent sold comps exist for this exact card. Otherwise estimate and set sourceTag to "estimated" with estimationMethod.`

export const GRADED_COMPS_PROMPT = `Search live sold listings for PSA 9 and PSA 10 prices of this exact card. Use eBay sold listings, 130point, PriceCharting, and PSA Auction Prices. Never use memorized prices.

If exact graded sales are missing, especially for low-numbered cards (/5 /10 /25 /50) or brand-new releases:
1. Use exact raw sales times realistic multipliers (~1.1-1.3x PSA 9, ~2.5-4x PSA 10, varying by sport/Pokemon/era).
2. Compare adjacent print runs of the same player/Pokemon in the same set.
3. Compare equivalent-tier players/Pokemon from the same set.

Return JSON only:
{
  "psa9": { "average": 140, "saleCount": 3, "sourceTag": "exact", "estimationMethod": null },
  "psa10": { "average": 320, "saleCount": 2, "sourceTag": "estimated", "estimationMethod": "..." },
  "confidence": "medium",
  "sourceUrls": ["https://..."],
  "marketNotes": ["Modern Pokemon PSA 9s typically sell near raw price"]
}

Do not judge the card's physical condition or predict a grade.`

export function cardQuery(card: {
  year?: string
  manufacturer?: string
  setName?: string
  subsetInsert?: string | null
  playerOrPokemon?: string
  officialParallel?: string | null
  cardNumber?: string
  printRun?: string | null
  language?: string | null
}): string {
  return [
    card.year,
    card.manufacturer,
    card.setName,
    card.subsetInsert,
    card.playerOrPokemon,
    card.officialParallel,
    card.cardNumber ? `#${card.cardNumber.replace(/^#/, '')}` : '',
    card.printRun,
    card.language && card.language.toLowerCase() !== 'english' ? card.language : '',
  ]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
}
