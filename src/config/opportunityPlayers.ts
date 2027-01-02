export type OpportunitySport = 'NFL' | 'NBA' | 'MLB' | 'Pokemon'

export type OpportunityRole = 'qb' | 'scorer' | 'hr' | 'star' | 'rookie' | 'young'

export interface OpportunityPlayer {
  name: string
  sport: OpportunitySport
  role: OpportunityRole
  /** Higher scans first. Quarterbacks, NBA scorers, and MLB home-run hitters start at 100. */
  priority: number
}

function p(sport: OpportunitySport, role: OpportunityRole, names: string[], priority: number): OpportunityPlayer[] {
  return names.map((name) => ({ name, sport, role, priority }))
}

/**
 * Curated watchlist for the Opportunities tab. Edit this file to change the default names.
 * In the app, Colin can also add or remove players; those overrides live on the phone.
 *
 * Coverage goal: current stars plus key rookies and young stars, with every rookie card of
 * these players eligible once a listing parses to an exact year / set / parallel / serial.
 */
export const OPPORTUNITY_PLAYERS: OpportunityPlayer[] = [
  ...p('NFL', 'qb', [
    'Patrick Mahomes',
    'Josh Allen',
    'Lamar Jackson',
    'Joe Burrow',
    'Jalen Hurts',
    'Justin Herbert',
    'C.J. Stroud',
    'Jordan Love',
    'Brock Purdy',
    'Dak Prescott',
    'Jared Goff',
    'Tua Tagovailoa',
    'Trevor Lawrence',
    'Kyler Murray',
    'Caleb Williams',
    'Jayden Daniels',
    'Drake Maye',
    'Bo Nix',
    'J.J. McCarthy',
    'Bryce Young',
  ], 100),
  ...p('NFL', 'star', [
    'Justin Jefferson',
    "Ja'Marr Chase",
    'CeeDee Lamb',
    'Tyreek Hill',
    'Travis Kelce',
    'Christian McCaffrey',
    'Saquon Barkley',
    'Derrick Henry',
    'Amon-Ra St. Brown',
    'Puka Nacua',
    'Jahmyr Gibbs',
    'Bijan Robinson',
  ], 70),
  ...p('NFL', 'young', [
    'Marvin Harrison Jr.',
    'Malik Nabers',
    'Rome Odunze',
    'Ashton Jeanty',
  ], 80),
  ...p('NFL', 'rookie', [
    'Cam Ward',
    'Travis Hunter',
    'Tetairoa McMillan',
    'Cam Skattebo',
  ], 90),

  ...p('NBA', 'scorer', [
    'Shai Gilgeous-Alexander',
    'Luka Doncic',
    'Giannis Antetokounmpo',
    'Jayson Tatum',
    'Nikola Jokic',
    'Joel Embiid',
    'Anthony Edwards',
    'Donovan Mitchell',
    'Devin Booker',
    'Stephen Curry',
    'LeBron James',
    'Kevin Durant',
    'Jalen Brunson',
    'Tyrese Haliburton',
    'Anthony Davis',
    'Ja Morant',
    'Trae Young',
    'Jaylen Brown',
    'Damian Lillard',
  ], 100),
  ...p('NBA', 'star', [
    "De'Aaron Fox",
    'Domantas Sabonis',
    'Paolo Banchero',
    'Cade Cunningham',
    'Scottie Barnes',
    'LaMelo Ball',
    'Zion Williamson',
    'Kyrie Irving',
    'James Harden',
  ], 70),
  ...p('NBA', 'young', [
    'Victor Wembanyama',
    'Chet Holmgren',
    'Amen Thompson',
    'Jalen Williams',
  ], 85),
  ...p('NBA', 'rookie', [
    'Cooper Flagg',
    'Dylan Harper',
    'Ace Bailey',
    'VJ Edgecombe',
    'Kon Knueppel',
    'Zaccharie Risacher',
    'Stephon Castle',
  ], 90),

  ...p('MLB', 'hr', [
    'Aaron Judge',
    'Shohei Ohtani',
    'Juan Soto',
    'Kyle Schwarber',
    'Pete Alonso',
    'Yordan Alvarez',
    'Matt Olson',
    'Ronald Acuna Jr.',
    'Mookie Betts',
    'Freddie Freeman',
    'Bryce Harper',
    'Mike Trout',
    'Fernando Tatis Jr.',
    'Rafael Devers',
    'Austin Riley',
    'Vladimir Guerrero Jr.',
    'Jose Ramirez',
    'Manny Machado',
    'Corey Seager',
    'Gunnar Henderson',
  ], 100),
  ...p('MLB', 'star', [
    'Bobby Witt Jr.',
    'Julio Rodriguez',
    'Francisco Lindor',
    'Trea Turner',
    'Marcus Semien',
    'Adley Rutschman',
    'Paul Skenes',
  ], 75),
  ...p('MLB', 'young', [
    'Elly De La Cruz',
    'Jackson Chourio',
    'Jackson Merrill',
    'Junior Caminero',
    'James Wood',
    'Wyatt Langford',
    'Jackson Holliday',
  ], 85),
  ...p('MLB', 'rookie', [
    'Roman Anthony',
    'Jac Caglianone',
    'Nick Kurtz',
    'Kristian Campbell',
  ], 90),
  ...p('Pokemon', 'star', [
    'Charizard', 'Pikachu', 'Umbreon', 'Rayquaza', 'Mewtwo',
    'Lugia', 'Gengar', 'Mew', 'Espeon', 'Giratina',
    'Blastoise', 'Venusaur', 'Dragonite', 'Sylveon', 'Kyogre',
    'Groudon', 'Arceus', 'Gyarados', 'Snorlax', 'Eevee',
    'Celebi', 'Ho-Oh', 'Suicune', 'Tyranitar', 'Alakazam',
    'Gardevoir', 'Greninja', 'Latias', 'Latios', 'Flareon',
  ], 100),
]

export const SPORT_QUERY: Record<OpportunitySport, string> = {
  NFL: 'football',
  NBA: 'basketball',
  MLB: 'baseball',
  Pokemon: 'pokemon card',
}

export const SPORT_CATEGORY: Record<OpportunitySport, 'Football' | 'Basketball' | 'Baseball' | 'Pokemon'> = {
  NFL: 'Football',
  NBA: 'Basketball',
  MLB: 'Baseball',
  Pokemon: 'Pokemon',
}

export function defaultPlayersFor(sport: OpportunitySport): OpportunityPlayer[] {
  const seen = new Set<string>()
  return OPPORTUNITY_PLAYERS
    .filter((player) => player.sport === sport)
    .filter((player) => {
      const key = player.name.toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .sort((a, b) => b.priority - a.priority || a.name.localeCompare(b.name))
}
