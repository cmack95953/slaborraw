import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { compFromSales, qualify, saleMatchesCard, soldQuery, soldQueryVariants } from '../../worker/src/soldComps'
import { parseBingImages, pickStockImage, stockCardFromQuery, stockImageQuery } from '../../worker/src/cardImage'
import { canUseStockImage, hasScanPhoto } from './cardImages'

const blueWave = {
  year: '2026',
  manufacturer: 'Topps',
  setName: 'Chrome Football',
  playerOrPokemon: 'Mason Graham',
  cardNumber: '70',
  officialParallel: 'Blue Wave Refractor',
  printRun: '/150',
  sportOrCategory: 'Football',
}

const realTitles = [
  { title: '2026 Topps Chrome Mason Graham Blue RayWave Refractor /150 Cleveland Browns #70', price: 1.04, soldAt: 'Dec 24, 2026', url: 'https://www.ebay.com/itm/111111111111', platform: 'eBay' },
  { title: '2026 Topps Chrome Football #70 Mason Graham Blue RayWave /150', price: 1.5, soldAt: 'Dec 19, 2026', url: 'https://www.ebay.com/itm/222222222222', platform: 'eBay' },
]

function bingHtml(items: Array<{ murl: string; t: string }>): string {
  return items.map((item) => '<a class="iusc" m="' + JSON.stringify(item).replace(/"/g, '&quot;') + '"></a>').join('')
}

describe('Blue Wave Refractor card matches real Blue RayWave sales', () => {
  it('queries RayWave and keeps both real sales, averaging 1.27', () => {
    expect(soldQuery(blueWave, 'raw')).toBe('2026 Topps Chrome Mason Graham Blue RayWave /150')
    for (const sale of realTitles) expect(saleMatchesCard(sale.title, blueWave, 'raw')).toBe(true)
    const kept = qualify(realTitles, blueWave, 'raw')
    expect(kept).toHaveLength(2)
    expect(compFromSales(kept).average).toBe(1.27)
  })

  it('tries RayWave/Wave spellings and the card number before giving up', () => {
    const variants = soldQueryVariants(blueWave, 'raw')
    expect(variants[0]).toContain('Blue RayWave')
    expect(variants.some((q) => /Blue Wave/.test(q))).toBe(true)
    expect(variants.some((q) => q.includes('#70'))).toBe(true)
    expect(soldQueryVariants(blueWave, 'psa10').every((q) => q.endsWith('PSA 10'))).toBe(true)
  })

  it('still rejects other parallels and other print runs', () => {
    expect(saleMatchesCard('2026 Topps Chrome Mason Graham Blue Refractor /150 #70', blueWave, 'raw')).toBe(false)
    expect(saleMatchesCard('2026 Topps Chrome Mason Graham Blue RayWave Refractor /99 #70', blueWave, 'raw')).toBe(false)
  })
})

describe('stock images for manually added cards', () => {
  const dartBase = bingHtml([
    { murl: 'https://i.ebayimg.com/images/g/JiIAAeSwjX5rKajd/s-l1600.jpg', t: 'JAXSON DART 2025 TOPPS CHROME FOOTBALL REFRACTOR ROOKIE RC #306 GIANTS ...' },
    { murl: 'https://i.ebayimg.com/images/g/HLAAAeSwAd5rB5sK/s-l1600.jpg', t: '2025 Topps Chrome Jaxson Dart #306 Refractor RC Rookie PSA 10 | eBay' },
    { murl: 'https://i.ebayimg.com/images/g/ttIAAeSwq-JrMSZu/s-l1600.jpg', t: '2025 Topps Chrome #306 Jaxson Dart Rookie RC | eBay' },
  ])
  const dart = { year: '2025', setName: 'Topps Chrome', playerOrPokemon: 'Jaxson Dart', cardNumber: '306', officialParallel: null, sportOrCategory: 'Football' }

  it('picks the base listing photo for a base card, not a refractor or slab', () => {
    expect(pickStockImage(parseBingImages(dartBase), dart)).toBe('https://i.ebayimg.com/images/g/ttIAAeSwq-JrMSZu/s-l1600.jpg')
  })

  it('picks the refractor photo when the variant is Refractor', () => {
    expect(pickStockImage(parseBingImages(dartBase), { ...dart, officialParallel: 'Refractor' })).toBe('https://i.ebayimg.com/images/g/JiIAAeSwjX5rKajd/s-l1600.jpg')
  })

  it('returns nothing when no listing is the exact parallel', () => {
    expect(pickStockImage(parseBingImages(dartBase), { ...dart, officialParallel: 'Blue Wave Refractor', printRun: '/150' })).toBeNull()
  })

  it('builds the stock query from the image lookup fields including the parallel', () => {
    const card = stockCardFromQuery({ year: '2025', set: 'Topps Chrome', player: 'Jaxson Dart', number: '306', variant: 'Refractor', sport: 'Football' })
    expect(card.officialParallel).toBe('Refractor')
    expect(stockImageQuery(card)).toContain('Jaxson Dart #306 Refractor')
    expect(stockCardFromQuery({ variant: 'Base' }).officialParallel).toBeNull()
  })

  it('never puts a stock image over the user scan', () => {
    expect(hasScanPhoto(['blob:https://localhost/abc'])).toBe(true)
    expect(canUseStockImage({ images: ['blob:https://localhost/abc'], stockImage: false })).toBe(false)
    expect(canUseStockImage({ images: ['data:image/jpeg;base64,abc'] })).toBe(false)
    expect(canUseStockImage({ images: [] })).toBe(true)
    expect(canUseStockImage({ images: ['https://i.ebayimg.com/x.jpg'], stockImage: true })).toBe(true)
    expect(canUseStockImage({ images: ['https://i.ebayimg.com/x.jpg'], stockImage: false })).toBe(false)
  })
})

describe('build 14 UI wiring', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

  it('shows a Change variant control on the detail sheet and raises the picker above the sheet', () => {
    const detail = read('../components/DetailSheet.tsx')
    expect(detail).toContain('aria-label="Change variant"')
    expect(detail).toContain('<PriceDetails />')
    expect(read('../components/VariantPicker.tsx')).toContain('z-[80]')
    const app = read('../App.tsx')
    expect(app).toContain('onVariant={() => selected && setVariantId(selected.id)}')
  })

  it('refreshes collection prices through the device-capable reprice and backfills stock images', () => {
    const app = read('../App.tsx')
    const refresh = app.slice(app.indexOf('async function refreshOneCard'), app.indexOf('async function refreshCollectionPrices'))
    expect(refresh).toContain('repriceIdentity')
    expect(refresh).not.toContain('refreshHeldPrice')
    expect(app).toContain('void ensureStockImage(selectedId)')
    expect(app).toContain('await ensureStockImage(id, { replaceStock: true })')
  })

  it('removes the Fast pill and bumps the iOS build to 16', () => {
    expect(read('../components/ScanScreen.tsx')).not.toContain('label="Fast"')
    const pbx = read('../../ios/App/App.xcodeproj/project.pbxproj')
    expect(pbx).toMatch(/CURRENT_PROJECT_VERSION = (?:1[6-9]|[2-9]\d);/)
    expect(pbx).not.toContain('CURRENT_PROJECT_VERSION = 14;')
    expect(pbx).toContain('EbayPagePlugin.swift in Sources')
  })

  it('falls back to a placeholder when an image fails to load', () => {
    const image = read('../components/CardImage.tsx')
    expect(image).toContain('onError')
    expect(read('../components/CollectionPanel.tsx')).toContain('<CardImage src={card.images[0]} />')
  })
})
