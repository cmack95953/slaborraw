/**
 * Strict "same exact card" check for Deals comps.
 * The parsed card (year, set, parallel, number, grade) is not enough on its own: inserts and
 * parallel variants such as Gold Wave vs Sapphire Gold, or Prizm Green vs Green Choice, can share
 * those fields. So the descriptive words of the listing title and the sold title must be the same
 * after dropping player, year, grade, serial, team names and filler words.
 */

const STOP = new Set(
  'the a an and of with rc rookie rookies card cards psa bgs sgc cgc tag gem mint mt nm ex authentic panini topps football basketball baseball nfl nba mlb ssp sp rare case hit hot invest read description look wow no nr qty'.split(' '),
)

const TEAMS = new Set(
  'cardinals falcons ravens bills panthers bears bengals browns cowboys broncos lions packers texans colts jaguars chiefs raiders chargers rams dolphins vikings patriots saints giants jets eagles steelers 49ers seahawks buccaneers bucs titans commanders washington arizona atlanta baltimore buffalo carolina chicago cincinnati cleveland dallas denver detroit green bay houston indianapolis jacksonville kansas city las vegas angeles miami minnesota england orleans york philadelphia pittsburgh san francisco seattle tampa tennessee hawks celtics nets hornets cavaliers cavs mavericks mavs nuggets pistons warriors rockets pacers clippers lakers grizzlies heat bucks timberwolves pelicans knicks thunder magic 76ers sixers suns blazers kings spurs raptors jazz wizards toronto utah boston brooklyn charlotte memphis orlando sacramento portland milwaukee oklahoma diamondbacks dbacks braves orioles red sox white cubs reds guardians rockies tigers astros royals angels dodgers marlins brewers twins mets yankees athletics phillies pirates padres mariners rays rangers blue jays nationals prospect prospects flagship edition ii jr sr iii'.split(' '),
)

const SYN: Record<string, string> = { prizms: 'prizm', refractors: 'refractor' }

function norm(value: string): string {
  return value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, '').replace(/[^a-z0-9/#.-]+/g, ' ')
}

export function titleDescriptors(title: string, player: string): Set<string> {
  let text = norm(title)
  text = text.replace(/\b(psa|bgs|sgc|cgc|tag)\s*\d+(\.\d+)?\b/g, ' ')
  text = text.replace(/\b(19|20)\d{2}\b(\s*[-/]\s*\d{2}\b)?/g, ' ')
  text = text.replace(/#?\s*\d{1,4}\s*\/\s*\d{1,4}\b/g, ' ')
  text = text.replace(/\/\s*\d{1,4}\b/g, ' ')
  const playerTokens = new Set(norm(player).split(' ').filter(Boolean))
  const out = new Set<string>()
  for (let word of text.split(' ')) {
    word = word.replace(/^[#.]+|[.#-]+$/g, '')
    if (!word || STOP.has(word) || TEAMS.has(word) || playerTokens.has(word)) continue
    if (/^\d{6,}$/.test(word)) continue
    if (SYN[word]) word = SYN[word]!
    out.add(word)
  }
  return out
}

export function sameExactCardTitle(listingTitle: string, saleTitle: string, player: string): boolean {
  const listing = titleDescriptors(listingTitle, player)
  const sale = titleDescriptors(saleTitle, player)
  if (listing.size !== sale.size) return false
  for (const word of listing) if (!sale.has(word)) return false
  return true
}
