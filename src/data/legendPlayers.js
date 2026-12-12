import { IPL_PLAYERS } from './players.js';
import { vintagePlayerPool } from './vintagePlayers.js';
import { mega2025PlayerPool } from './mega2025Players.js';
import { getPlayerAvatar } from '../lib/auctionDisplay.js';

export const LEGEND_SETS = {
  1: 'Marquee Legends',
  2: 'Batsmen & Wicketkeepers',
  3: 'All-Rounders',
  4: 'Bowlers',
};

const ALIAS_TO_POOL = {
  'ms dhoni': 'mahendra singh dhoni',
  'francois du plessis': 'faf du plessis',
  'sreesanth': 's sreesanth',
  'manoj tiwari': 'manoj tiwary',
  'thissara perera': 'thisara perera',
  'morne morkel': 'morné morkel',
};

const MARQUEE_NAMES = new Set([
  'mahendra singh dhoni', 'virat kohli', 'sachin tendulkar', 'virender sehwag',
  'suresh raina', 'gautam gambhir', 'yuvraj singh', 'chris gayle',
  'ab de villiers', 'david warner', 'jacques kallis', 'adam gilchrist',
  'shane warne', 'shane watson', 'dale steyn', 'lasith malinga',
  'harbhajan singh', 'rohit sharma', 'kieron pollard', 'kumar sangakkara',
  'rahul dravid', 'sourav ganguly', 'kevin pietersen', 'brendon mccullum',
  'yusuf pathan', 'zaheer khan', 'ravichandran ashwin', 'ravindra jadeja',
  'jasprit bumrah', 'sunil narine', 'andre russell', 'rashid khan',
]);

// Cut lesser-known/fringe overseas entries so overseas count (~65) stays balanced for 10-team 4-OS-max squads.
const EXCLUDED_OVERSEAS = new Set([
  'michael klinger', 'john hastings', 'luke ronchi', 'rangana herath', 'roelof van der merwe',
  'alfonso thomas', 'suraj randiv', 'andrew mcdonald', 'rusty theron', 'michael lumb',
  'davy jacobs', 'johan van der wath', 'luke pomersbach', 'travis birt', 'aiden blizzard',
  "stephen o'keefe", 'loots bosman', 'nuwan pradeep', 'robert frylinck', 'jamie how',
  'daniel harris', 'nathan rimmington', 'dillon du preez', 'colin de grandhomme', 'jonathan vandiar',
  'colin ingram', 'jerome taylor', 'nuwan kulasekara', 'ben hilfenhaus', 'scott styris',
  'wayne parnell', 'james pattinson', 'james franklin', 'adam voges', 'tim paine',
  'clint mckay', 'dimitri mascarenhas', 'jesse ryder', 'charl langeveldt', 'nathan mccullum',
  'xavier doherty', 'matthew wade', 'callum ferguson', 'owais shah', 'james hopes',
  'paul collingwood', 'dirk nannes', 'ryan harris', 'brad haddin', 'evin lewis',
  'chris woakes', 'jason roy', 'corey anderson', 'sam billings',
  'naveen-ul-haq', 'mohammad nabi', 'kevon cooper', 'ravi bopara', 'andrew tye',
  'cameron white', 'brad hogg', 'jonny bairstow',
]);

// IPL 2011 dataset (12 retained + 144 auctioned = 156 players), basePrice normalized to INR Cr.
const IPL_2011_BASE_PRICES = {
  'MS Dhoni': 2, 'Suresh Raina': 2, 'Murali Vijay': 2, 'Albie Morkel': 2,
  'Virender Sehwag': 2, 'Sachin Tendulkar': 2, 'Harbhajan Singh': 2, 'Kieron Pollard': 2,
  'Lasith Malinga': 2, 'Shane Warne': 2, 'Shane Watson': 2, 'Virat Kohli': 2,
  'Gautam Gambhir': 1, 'Yusuf Pathan': 1.5, 'Robin Uthappa': 1, 'Rohit Sharma': 1,
  'Irfan Pathan': 1, 'Yuvraj Singh': 2, 'Saurabh Tiwary': 0.5, 'Mahela Jayawardene': 2,
  'David Hussey': 1, 'Dale Steyn': 1, 'Muttiah Muralitharan': 1.5, 'Cameron White': 1.5,
  'Jacques Kallis': 1.5, 'AB de Villiers': 2, 'Ross Taylor': 2, 'Angelo Mathews': 1,
  'Ravindra Jadeja': 0.5, 'Johan Botha': 1, 'Dinesh Karthik': 1, 'Piyush Chawla': 0.5,
  'Sreesanth': 1, 'Adam Gilchrist': 2, 'Zaheer Khan': 1.5, 'Dan Christian': 0.3,
  'Ravichandran Ashwin': 0.5, 'Ashish Nehra': 1, 'Andrew Symonds': 1.5,
  'Subramaniam Badrinath': 0.5, 'Praveen Kumar': 1, 'Abhishek Nayar': 0.3,
  'David Warner': 1, 'Umesh Yadav': 0.3, 'Munaf Patel': 0.5, 'Venugopal Rao': 0.5,
  'Kumar Sangakkara': 1.5, 'Cheteshwar Pujara': 0.5, 'Doug Bollinger': 1,
  'Dirk Nannes': 1, 'Tillakaratne Dilshan': 2, 'Kevin Pietersen': 2, 'Daniel Vettori': 2,
  'Pragyan Ojha': 1, 'Rahul Dravid': 2, 'Graeme Smith': 2, 'RP Singh': 1,
  'Lakshmipathy Balaji': 0.5, 'Manoj Tiwari': 0.5, 'Morne Morkel': 1.5,
  'Brendon McCullum': 2, 'Vinay Kumar': 0.5, 'Ishant Sharma': 1, 'Brad Hodge': 1,
  'Shakib Al Hasan': 1, 'Michael Hussey': 1, 'Brett Lee': 2, 'Shaun Marsh': 2,
  'Stuart Broad': 2, 'VVS Laxman': 1.5, 'Murali Kartik': 1, 'Ashok Dinda': 0.5,
  'Eoin Morgan': 1, 'James Hopes': 1, 'Ryan Harris': 1, 'Brad Haddin': 1,
  'Callum Ferguson': 1, 'Aaron Finch': 0.5, 'Amit Mishra': 0.5, 'Shikhar Dhawan': 0.5,
  'JP Duminy': 1, 'Shaun Tait': 1.5, 'Parthiv Patel': 0.5, 'Mitchell Marsh': 0.5,
  'Manpreet Gony': 0.3, 'Naman Ojha': 0.5, 'Tim Paine': 0.5, 'Abhimanyu Mithun': 0.5,
  'Jaydev Unadkat': 0.3, 'Paul Collingwood': 1, 'Sudeep Tyagi': 0.3, 'Ajit Agarkar': 0.5,
  'Steve Smith': 1, 'Dwayne Bravo': 1, 'Owais Shah': 1, 'Scott Styris': 0.5,
  'Davy Jacobs': 0.3, 'Ramesh Powar': 0.5, 'Wayne Parnell': 0.5, 'Ryan ten Doeschate': 0.3,
  'Jesse Ryder': 0.5, 'Joginder Sharma': 0.5, 'Charl Langeveldt': 0.5, 'Mohammad Kaif': 0.5,
  'Francois du Plessis': 0.3, 'Clint McKay': 0.5, 'Nathan McCullum': 0.5,
  'James Franklin': 0.5, 'Wriddhiman Saha': 0.5, 'Jerome Taylor': 0.5,
  'James Pattinson': 0.5, 'Alfonso Thomas': 0.3, 'Nuwan Kulasekara': 0.5,
  'Matthew Wade': 0.5, 'Dimitri Mascarenhas': 0.5, 'Colin Ingram': 0.5,
  'Ben Hilfenhaus': 0.5, 'Pankaj Singh': 0.3, 'Rusty Theron': 0.3, 'Suraj Randiv': 0.3,
  'John Hastings': 0.3, 'Andrew McDonald': 0.3, 'Thissara Perera': 0.3,
  'Michael Lumb': 0.3, 'Michael Klinger': 0.3, 'Johan van der Wath': 0.3,
  'Moises Henriques': 0.3, 'George Bailey': 0.3, 'Roelof van der Merwe': 0.3,
  'Luke Pomersbach': 0.3, 'Rilee Rossouw': 0.3, 'Nuwan Pradeep': 0.3, 'Chris Lynn': 0.3,
  'Travis Birt': 0.3, 'Nathan Rimmington': 0.3, 'Jonathan Vandiar': 0.3,
  'Aiden Blizzard': 0.3, 'Robert Frylinck': 0.3, "Stephen O'Keefe": 0.3,
  'Sourav Ganguly': 2, 'Chris Gayle': 2, 'David Miller': 0.5, 'Glenn Maxwell': 0.3,
  'Tim Southee': 0.5, 'Luke Ronchi': 0.3, 'Adam Voges': 0.5, 'Wasim Jaffer': 0.5,
  'Rangana Herath': 0.3, 'Xavier Doherty': 0.5, 'Jamie How': 0.3,
  'Colin de Grandhomme': 0.3, 'Lendl Simmons': 0.3, 'Loots Bosman': 0.3,
  'Daniel Harris': 0.3, 'Dillon du Preez': 0.3, 'VRV Singh': 0.5,
};

// Remaining 2011-only players kept in pool: [name, country, role, basePrice, rating]
const EXTRA_2011_ROWS = [
  ['Brad Hodge', 'AUS', 'Batsman', 1, 78],
  ['Stuart Broad', 'ENG', 'Bowler', 2, 76],
  ['Ramesh Powar', 'IND', 'Bowler', 0.5, 70],
  ['VRV Singh', 'IND', 'Bowler', 0.5, 66],
];

const COUNTRY_CODE_MAP = {
  India: 'IND',
  Australia: 'AUS',
  England: 'ENG',
  'South Africa': 'RSA',
  'New Zealand': 'NZ',
  'West Indies': 'WI',
  'Sri Lanka': 'SL',
  Bangladesh: 'BAN',
  Afghanistan: 'AFG',
  Netherlands: 'NED',
  Zimbabwe: 'ZIM',
};

function normCountry(raw) {
  return COUNTRY_CODE_MAP[raw] || raw || 'IND';
}

function normRole(raw) {
  if (raw === 'Wicketkeeper') return 'Wicket-Keeper';
  return raw || 'Batsman';
}

function assignLegendSet(player) {
  const key = player.name.toLowerCase().trim();
  if (MARQUEE_NAMES.has(key)) return 1;
  if (player.role === 'All-Rounder') return 3;
  if (player.role === 'Bowler') return 4;
  return 2; // Batsman & Wicket-Keeper
}

function slug(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

const iplByIdLookup = new Map();
const poolByName = new Map();
for (const p of IPL_PLAYERS) {
  const k = p.name.toLowerCase().trim();
  if (!iplByIdLookup.has(k)) iplByIdLookup.set(k, p);
  if (!poolByName.has(k)) poolByName.set(k, p);
}
for (const p of [...vintagePlayerPool, ...mega2025PlayerPool]) {
  const k = p.name.toLowerCase().trim();
  if (!poolByName.has(k)) poolByName.set(k, p);
}

const seenNames = new Set();
const rawPool = [];

function pushPlayer(entry) {
  const k = entry.name.toLowerCase().trim();
  if (seenNames.has(k)) return;
  if (entry.type === 'Overseas' && EXCLUDED_OVERSEAS.has(k)) return;
  seenNames.add(k);
  const setNum = assignLegendSet(entry);
  rawPool.push({
    ...entry,
    legendSetNumber: setNum,
    set: LEGEND_SETS[setNum],
  });
}

// 1. Add IPL 2011 players (cross-matched with existing verified data where available).
for (const [rawName, basePrice] of Object.entries(IPL_2011_BASE_PRICES)) {
  const key = ALIAS_TO_POOL[rawName.toLowerCase()] || rawName.toLowerCase();
  const iplMatch = iplByIdLookup.get(key);
  const anyMatch = iplMatch || poolByName.get(key);
  if (anyMatch) {
    const country = normCountry(anyMatch.country);
    const role = normRole(anyMatch.role);
    pushPlayer({
      ...anyMatch,
      id: iplMatch ? iplMatch.id : `leg_${slug(anyMatch.name)}`,
      role,
      country,
      type: country === 'IND' ? 'Indian' : 'Overseas',
      basePrice,
      image: anyMatch.image || getPlayerAvatar(anyMatch.name, country),
    });
  }
}

for (const [name, country, role, basePrice, rating] of EXTRA_2011_ROWS) {
  pushPlayer({
    id: `leg_${slug(name)}`,
    name,
    role,
    type: country === 'IND' ? 'Indian' : 'Overseas',
    country,
    basePrice,
    rating,
    stats: { matches: 15 },
    image: getPlayerAvatar(name, country),
  });
}

// 2. Append remaining Hall-of-Fame Legends from IPL_PLAYERS so all classic stars & >=70 Indian players are present.
for (const p of IPL_PLAYERS) {
  if (p.set === 'Legends' || p.includeInLegends) {
    const country = normCountry(p.country);
    pushPlayer({
      ...p,
      role: normRole(p.role),
      country,
      type: country === 'IND' ? 'Indian' : 'Overseas',
    });
  }
}

export const legendPlayerPool = rawPool;
