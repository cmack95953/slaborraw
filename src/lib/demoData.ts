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
      slabbed: false,
      grader: null,
      grade: null,
      certNumber: null,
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
      slabbed: false,
      grader: null,
      grade: null,
      certNumber: null,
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
      slabbed: false,
      grader: null,
      grade: null,
      certNumber: null,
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

function cardArt(label: string, accent: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="700" viewBox="0 0 500 700">
    <rect width="500" height="700" rx="28" fill="#111827"/>
    <rect x="28" y="28" width="444" height="644" rx="18" fill="#1e293b" stroke="${accent}" stroke-width="8"/>
    <rect x="64" y="80" width="372" height="280" rx="12" fill="#0f172a"/>
    <text x="250" y="430" text-anchor="middle" fill="#f8fafc" font-family="Inter, sans-serif" font-size="36">${label}</text>
    <text x="250" y="480" text-anchor="middle" fill="#94a3b8" font-family="Inter, sans-serif" font-size="22">EXAMPLE DATA</text>
  </svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

function blankCard(partial: Partial<QueueCard> & Pick<QueueCard, 'id' | 'status'>): QueueCard {
  return {
    error: null,
    images: [],
    textOverride: '',
    textOnly: '',
    analysis: null,
    example: true,
    createdAt: Date.now(),
    stage: null,
    stageLabel: null,
    previewName: null,
    previewIdentification: null,
    previewComps: null,
    awaitingBack: false,
    holdingKind: 'raw',
    holdingLabel: '',
    quantity: 1,
    heldPrice: null,
    priceUpdatedAt: null,
    pricePoints: [],
    needsPriceRefresh: false,
    collectionKey: null,
    condition: 'nm',
    lotName: null,
    addedToCollection: false,
    pregrade: null,
    pregradePending: false,
    retakeGuidance: [],
    ...partial,
  }
}

export function demoQueue(): QueueCard[] {
  const done = DEMO_ANALYSES.map((analysis, index) =>
    blankCard({
      id: `example-${index + 1}`,
      status: 'done',
      images: [cardArt(analysis.identification.playerOrPokemon, index === 2 ? '#f43f5e' : '#10b981')],
      analysis,
      previewName: analysis.identification.playerOrPokemon,
      createdAt: Date.now() - index * 1000,
      priceUpdatedAt: Date.now() - (index + 1) * 12 * 60_000,
      pricePoints: [
        { day: '2026-12-29', value: (analysis.comps.raw.average ?? 20) * 0.92 },
        { day: '2026-12-30', value: analysis.comps.raw.average ?? 20 },
      ],
      heldPrice: analysis.comps.raw.average,
    }),
  )

  return [
    blankCard({
      id: 'example-live',
      status: 'analyzing',
      images: [cardArt('Scanning', '#38bdf8')],
      stage: 'raw',
      stageLabel: 'Raw comps',
      previewName: 'Shohei Ohtani',
      createdAt: Date.now() + 2,
    }),
    blankCard({
      id: 'example-queued',
      status: 'queued',
      images: [cardArt('Queued', '#64748b')],
      stageLabel: 'Waiting',
      previewName: 'Next snap',
      createdAt: Date.now() + 1,
    }),
    ...done,
  ]
}
