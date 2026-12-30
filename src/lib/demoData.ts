import type { CardAnalysis, QueueCard } from '../types'
import { formatPsaEntryString, formatPsaManualFields } from './psaFormatter'

function withPsa(analysis: Omit<CardAnalysis, 'psaEntryString' | 'psaManual'>): CardAnalysis {
  return {
    ...analysis,
    psaEntryString: formatPsaEntryString(analysis.identification),
    psaManual: formatPsaManualFields(analysis.identification),
  }
}

export const DEMO_ANALYSES: CardAnalysis[] = [
  withPsa({
    identification: {
      year: '2024',
      manufacturer: 'Topps',
      setName: 'Chrome',
      subsetInsert: 'Chrome Rookies Etch Variation',
      cardNumber: 'USC88',
      playerOrPokemon: 'Paul Skenes',
      officialParallel: 'Orange',
      printRun: '/25',
      sportOrCategory: 'Baseball',
      language: 'English',
      rarityArtType: null,
      isRookie: true,
      confidence: 'high',
      alternatives: [],
    },
    comps: {
      raw: {
        average: 420,
        saleCount: 6,
        sourceTag: 'exact',
        estimationMethod: null,
      },
      psa9: {
        average: 510,
        saleCount: 3,
        sourceTag: 'estimated',
        estimationMethod: 'Adjacent /25 Orange Chrome sales plus raw × 1.2 PSA 9 multiplier.',
      },
      psa10: {
        average: 1450,
        saleCount: 2,
        sourceTag: 'estimated',
        estimationMethod: 'Adjacent print-run PSA 10s and raw × 3.4 gem multiplier for a star rookie.',
      },
      confidence: 'medium',
      sourceUrls: [
        'https://www.ebay.com/sch/i.html?_nkw=2024+Topps+Chrome+Paul+Skenes+Orange+%2F25&LH_Sold=1&LH_Complete=1',
        'https://www.pricecharting.com/search-products?q=2024+Topps+Chrome+Paul+Skenes&type=prices',
      ],
      marketNotes: [
        'EXAMPLE DATA — not live comps.',
        'Low-numbered Chrome rookies often show a large PSA 10 premium versus raw.',
      ],
    },
  }),
  withPsa({
    identification: {
      year: '2023',
      manufacturer: 'Pokemon',
      setName: 'Obsidian Flames',
      subsetInsert: null,
      cardNumber: '223/197',
      playerOrPokemon: 'Charizard ex',
      officialParallel: null,
      printRun: null,
      sportOrCategory: 'Pokemon',
      language: 'English',
      rarityArtType: 'Special Illustration Rare',
      isRookie: false,
      confidence: 'high',
      alternatives: [],
    },
    comps: {
      raw: {
        average: 95,
        saleCount: 18,
        sourceTag: 'exact',
        estimationMethod: null,
      },
      psa9: {
        average: 110,
        saleCount: 11,
        sourceTag: 'exact',
        estimationMethod: null,
      },
      psa10: {
        average: 280,
        saleCount: 9,
        sourceTag: 'exact',
        estimationMethod: null,
      },
      confidence: 'high',
      sourceUrls: [
        'https://www.ebay.com/sch/i.html?_nkw=Charizard+ex+223%2F197+Obsidian+Flames&LH_Sold=1&LH_Complete=1',
        'https://130point.com/sales/',
      ],
      marketNotes: [
        'EXAMPLE DATA — not live comps.',
        'Modern Pokémon PSA 9s typically sell near raw price.',
      ],
    },
  }),
  withPsa({
    identification: {
      year: '2023',
      manufacturer: 'Panini',
      setName: 'Prizm',
      subsetInsert: null,
      cardNumber: '136',
      playerOrPokemon: 'Gerrit Cole',
      officialParallel: 'Silver',
      printRun: null,
      sportOrCategory: 'Baseball',
      language: 'English',
      rarityArtType: null,
      isRookie: false,
      confidence: 'medium',
      alternatives: ['2023 Panini Prizm Gerrit Cole Base'],
    },
    comps: {
      raw: {
        average: 8,
        saleCount: 14,
        sourceTag: 'exact',
        estimationMethod: null,
      },
      psa9: {
        average: 12,
        saleCount: 5,
        sourceTag: 'exact',
        estimationMethod: null,
      },
      psa10: {
        average: 22,
        saleCount: 4,
        sourceTag: 'exact',
        estimationMethod: null,
      },
      confidence: 'medium',
      sourceUrls: [
        'https://www.ebay.com/sch/i.html?_nkw=2023+Panini+Prizm+Gerrit+Cole+Silver&LH_Sold=1&LH_Complete=1',
      ],
      marketNotes: [
        'EXAMPLE DATA — not live comps.',
        'Pitcher autos and veteran Prizm Silvers have lower PSA 10 multipliers.',
      ],
    },
  }),
]

export function demoQueue(): QueueCard[] {
  return DEMO_ANALYSES.map((analysis, index) => ({
    id: `example-${index + 1}`,
    status: 'done' as const,
    error: null,
    images: [],
    textOverride: '',
    textOnly: '',
    analysis,
    example: true,
    createdAt: Date.now() - index * 1000,
  }))
}
