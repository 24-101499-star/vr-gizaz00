// Giza Zoo · The Keeper's Key — content
// Text for the field journal, ground info points and the story.

export const SPECIES = {
  lion: {
    stats: ['≈ 2.5 m', '≈ 1.2 m', '≈ 190 kg'], diet: 'Carnivore — large grazers, hunted mostly by the lionesses', habitat: 'Savannah and open woodland, sub-Saharan Africa', where: 'On the kopje and under the big acacia',
    name: 'African Lion', latin: 'Panthera leo', status: 'Vulnerable', page: 'lion.html',
    model: 'img/low_poly_golden_lion_3d_model_free.glb', sound: 'img/Lion - Sound Effect _ ProSounds.mp3',
    visitor: 'The only cat that lives in a family group. A pride rests through the heat and hunts in the cool hours. A roar can carry for kilometres across open ground.',
    research: 'Social felid; prides of related females with one or more males. Roar audible up to ~8 km. Rests up to 20 h a day. IUCN: Vulnerable.',
  },
  giraffe: {
    stats: ['≈ 4.5 m', '≈ 5.5 m', '≈ 1,200 kg'], diet: 'Browser — acacia leaves and shoots', habitat: 'Dry savannah of north-east Africa', where: 'Browsing the acacias on the savannah',
    name: 'Reticulated Giraffe', latin: 'Giraffa reticulata', status: 'Endangered', page: 'giraffe.html',
    model: 'assets/animals/giraffe/model/giraffe.glb', sound: 'assets/animals/giraffe/sound/giraffe.mp3',
    visitor: 'The tallest animal on land. Its long dark tongue strips leaves from thorny acacia, and its neck has the same seven bones as yours.',
    research: 'Height up to ~5.5 m. Seven cervical vertebrae, each up to ~25 cm. Browses acacia; prehensile tongue ~45 cm. IUCN: Endangered.',
  },
  zebra: {
    stats: ['≈ 2.3 m', '≈ 1.4 m', '≈ 300 kg'], diet: 'Grazer — coarse grasses', habitat: 'Grassland and savannah, east and southern Africa', where: 'Moving as a herd across the west plain',
    name: 'Plains Zebra', latin: 'Equus quagga', status: 'Near Threatened', page: 'zebra.html',
    model: 'assets/animals/zebra/model/zebra.glb', sound: 'assets/animals/zebra/sound/zebra.mp3',
    visitor: 'No two zebras share the same stripes. Moving together, a herd becomes one shifting pattern that is hard for a predator to read.',
    research: 'Stripe pattern unique per individual, like a fingerprint. Herd structure: harems within larger aggregations. IUCN: Near Threatened.',
  },
  cheetah: {
    stats: ['≈ 1.2 m', '≈ 0.8 m', '≈ 50 kg'], diet: 'Carnivore — gazelles and small antelope', habitat: 'Open plains, Africa and a small population in Iran', where: 'On the warm ground north of the plain',
    name: 'Cheetah', latin: 'Acinonyx jubatus', status: 'Vulnerable', page: 'cheetah.html',
    model: 'assets/animals/cheetah/model/cheetah.glb', sound: 'assets/animals/cheetah/sound/cheetah.mp3',
    visitor: 'The fastest runner on land, built for short bursts. Its claws never fully pull in, so they grip the ground like running spikes.',
    research: 'Sprint ~100–110 km/h over short distances. Semi-retractable claws, enlarged nasal passages, long tail for balance. IUCN: Vulnerable.',
  },
  ostrich: {
    stats: ['≈ 2 m', '≈ 2.5 m', '≈ 110 kg'], diet: 'Omnivore — plants, seeds, insects', habitat: 'Dry savannah and semi-desert, Africa', where: 'At the far west edge of the plain',
    name: 'Ostrich', latin: 'Struthio camelus', status: 'Least Concern', page: 'ostrich.html',
    model: 'assets/animals/ostrich/model/ostrich.glb', sound: 'assets/animals/ostrich/sound/ostrich.mp3',
    visitor: 'The largest bird alive cannot fly, but it can outrun most animals. One ostrich egg weighs about as much as two dozen hen eggs.',
    research: 'Largest living bird; egg ~1.4 kg. Running speed ~70 km/h. Two toes per foot. IUCN: Least Concern.',
  },
  hippo: {
    stats: ['≈ 3.5 m', '≈ 1.5 m', '≈ 1,500 kg'], diet: 'Grazer — feeds on land at night', habitat: 'Rivers and lakes, sub-Saharan Africa', where: 'Half-submerged in the Nile channel',
    name: 'Hippopotamus', latin: 'Hippopotamus amphibius', status: 'Vulnerable', page: 'hippo.html',
    model: 'assets/animals/hippo/model/hippo.glb', sound: 'assets/animals/hippo/sound/hippo.mp3',
    visitor: 'Hippos spend the day in the water with only eyes, ears and nostrils showing. Their skin makes its own red sunscreen.',
    research: 'Jaw gape up to ~150°. Skin secretion acts as sunscreen and antiseptic. Semi-aquatic; grazes on land at night. IUCN: Vulnerable.',
  },
  crocodile: {
    stats: ['≈ 4.5 m', '≈ 0.6 m', '≈ 400 kg'], diet: "Carnivore — fish, birds, mammals at the water's edge", habitat: 'Rivers, lakes and marshes; in Egypt mainly Lake Nasser', where: 'Somewhere in the channel. Keep watching',
    name: 'Nile Crocodile', latin: 'Crocodylus niloticus', status: 'Least Concern', page: 'crocodile.html',
    model: 'assets/animals/crocodile/model/crocodile.glb', sound: 'assets/animals/crocodile/sound/crocodile.mp3',
    visitor: 'Once common along the Egyptian Nile, it waits without moving for a very long time. Keep your eyes on it.',
    research: 'Large males reach ~5 m. Can stay submerged for long periods when resting. In Egypt now found mainly around Lake Nasser. IUCN: Least Concern.',
  },
  flamingo: {
    stats: ['≈ 1.5 m wingspan', '≈ 1.3 m', '≈ 3 kg'], diet: 'Filter feeder — algae, brine shrimp, tiny invertebrates', habitat: 'Salt lakes and lagoons, Africa, Mediterranean, Asia', where: 'In a loose line on the shallow shelf',
    name: 'Greater Flamingo', latin: 'Phoenicopterus roseus', status: 'Least Concern', page: 'flamingo.html',
    model: 'xr/world/assets/models/flamingo_lod.glb', sound: 'assets/animals/flamingo/sound/flamingo.mp3',
    visitor: 'A flamingo is pink because of what it eats. It feeds with its head upside down, filtering tiny food from the shallows.',
    research: 'Colour from carotenoid pigments in the diet. Filter-feeds with an inverted bill. Gregarious; vocal in flocks. IUCN: Least Concern.',
  },
  elephant: {
    stats: ['≈ 6 m', '≈ 3.2 m', '≈ 6,000 kg'], diet: 'Herbivore — grass, bark, leaves, fruit', habitat: 'Savannah and woodland, sub-Saharan Africa', where: 'In the yard at the end of the avenue',
    name: 'African Elephant', latin: 'Loxodonta africana', status: 'Endangered', page: 'elephant.html',
    model: 'assets/animals/elephant/model/elephant.glb', sound: 'assets/animals/elephant/sound/elephant.mp3',
    visitor: 'The largest land animal. Its huge ears cool its blood, and it talks in rumbles so low that other elephants feel them more than hear them.',
    research: 'Ears radiate heat; low-frequency rumbles, partly infrasonic, travel kilometres. Trunk has tens of thousands of muscle units. IUCN: Endangered.',
  },
  rhino: {
    stats: ['≈ 3.8 m', '≈ 1.8 m', '≈ 2,300 kg'], diet: 'Grazer — short grasses', habitat: 'Grassland and savannah, southern Africa', where: 'In the paddock under the old trees',
    name: 'White Rhinoceros', latin: 'Ceratotherium simum', status: 'Near Threatened', page: 'rhino.html',
    model: 'assets/animals/white-rhino/model/white-rhino.glb', sound: 'assets/animals/white-rhino/sound/white-rhino.mp3',
    visitor: 'A grass-eater with a wide, square mouth. Its horn is made of keratin, the same material as your fingernails.',
    research: 'Grazer with broad square lip. Horn: compacted keratin. Among the largest land mammals after elephants. IUCN: Near Threatened.',
  },
};

export const STORY = {
  title: 'The Keeper\u2019s Key',
  kicker: 'Giza Zoo · after hours',
  intro: 'The garden opened on the 1st of March 1891. Tonight, on the eve of its reopening, the old keeper\u2019s lanterns have gone dark. Each habitat needs a hand before its lantern will burn again. Light all three before night falls.',
  outro: 'Three lanterns burn. The garden is awake again \u2014 the same ground, the same trees, a hundred and thirty-five years later.',
};

// The three lanterns, one per route on experiences.html
export const ROUTES = {
  savannah: {
    n: 1, name: 'Chapter II · The Coral Grotto', short: 'Savannah', color: '#d9a441',
    task: 'Scan three different animals on the savannah',
    hint: 'Hold Q (or the trigger) on an animal until the ring closes.',
    done: 'The pride is on record. Light the savannah lantern.',
  },
  wetlands: {
    n: 2, name: 'Chapter I · Eiffel\u2019s Bridge', short: 'Nile basin', color: '#5fb3b3',
    task: 'Pull the plastic out of the channel',
    hint: 'Pick up floating bottles, then drop them in the basket on the boardwalk. Watch the crocodile.',
    done: 'The water is clear. Light the river lantern.',
  },
  canopy: {
    n: 3, name: 'Chapter III · Dawn under the Banyans', short: 'Canopy', color: '#9bc46a',
    task: 'Wake the seed circle under the old banyan',
    hint: 'Watch the seeds light up, then touch them in the same order.',
    done: 'A new tree has taken root. Light the canopy lantern.',
  },
};

// Glowing ground circles — stand inside to read
export const INFO_POINTS = [
  { id: 'gate', x: 0, z: 52, route: null, title: 'The 1891 gate',
    visitor: 'Khedive Ismail\u2019s garden opened to the public on 1 March 1891. You are standing where the first visitors walked in.',
    research: 'Opened 1 March 1891 · roughly 80 feddans of ground · among the oldest zoos in Africa and the Middle East.' },
  { id: 'kiosk', x: 0, z: 23.5, route: null, title: 'The music kiosk',
    visitor: 'Gardens of this era were made for strolling. Bandstands and kiosks like this one gave the avenues something to walk towards.',
    research: 'Octagonal cast-iron pavilion, typical of late-19th-century public gardens. Rebuilt here as a meeting point.' },
  { id: 'lake', x: 17.5, z: 40, route: 'wetlands', title: 'The fish lake', feed: true,
    visitor: 'Nile tilapia circle under the lotus pads, with a few orange koi among them. Throw a little food and watch the water come alive.',
    research: 'Oreochromis niloticus with ornamental koi · still-water pond, about 1.6 m at the centre · mute swans resident.' },
  { id: 'sav-view', x: -38, z: -8, route: 'savannah', title: 'Savannah viewpoint',
    visitor: 'Open grass, acacia thrown across it in flat dark shapes. Lion on the rocks, giraffe in the high branches, zebra moving as one body.',
    research: 'Hot, dry climate 18\u201338 \u00b0C · acacia and tussock grasses · managed water pans. Residents: lion, zebra, giraffe, cheetah, ostrich.' },
  { id: 'kopje', x: -52, z: -26, route: 'savannah', title: 'The kopje',
    visitor: 'A pile of sun-warmed rock is the best seat on the plain. Lions use it to watch, to rest and to be seen.',
    research: 'Granite outcrop (\u201ckopje\u201d) — elevated resting and lookout site; shade and thermal refuge.' },
  { id: 'acacia', x: -66, z: 6, route: 'savannah', title: 'Umbrella acacia',
    visitor: 'The flat crown spreads to catch the sun and throw a wide circle of shade. Giraffes browse it from the top down.',
    research: 'Flat-topped acacia canopy · thorns and tannins deter browsers · giraffe tongue and lips work around the spines.' },
  { id: 'bank', x: 50, z: 8, route: 'wetlands', title: 'Bank station 1',
    visitor: 'Papyrus closes over your shoulders. You are about a metre above the waterline, roughly where a heron stands.',
    research: 'Papyrus and phragmites margin · shallow shelf 0.2\u20130.6 m · water filtered every 36 hours.' },
  { id: 'depth', x: 50, z: -12, route: 'wetlands', title: 'Read the water',
    visitor: 'Look down. The margin is ankle-deep; mid-channel it is deeper than you are tall.',
    research: 'Depth grades from 0.2 m at the margins to 2.4 m mid-channel · turnover every 36 h.' },
  { id: 'flamingo', x: 37, z: -40, route: 'wetlands', title: 'The flamingo line',
    visitor: 'Unmute to hear the reed beds \u2014 wind, water and the flamingos\u2019 low running conversation.',
    research: 'Greater flamingo flock · loose line feeding in 0.2\u20130.4 m water · inverted-bill filter feeding.' },
  { id: 'banyan', x: -5, z: -60, route: 'canopy', title: 'Old banyan',
    visitor: 'Banyan roots drop from the branches like rope, then thicken into new trunks. Most of these trees were planted before the zoo existed.',
    research: 'Ficus benghalensis · aerial prop roots that become secondary trunks · part of the garden\u2019s historic tree collection.' },
  { id: 'avenue', x: 6, z: -20, route: 'canopy', title: 'The carriage road',
    visitor: 'Royal palms hold the line along the old carriage road. Light falls through the canopy in bars.',
    research: 'Roystonea regia avenue · ~3,000 historic trees across the garden · banyan, ficus, royal palm.' },
  { id: 'elephant', x: 16, z: -88, route: 'canopy', title: 'Elephant yard',
    visitor: 'Step close enough to read the cracks in her skin. They hold water and mud, and keep her cool.',
    research: 'Skin crevices retain water ~5\u201310\u00d7 longer than flat skin · aids thermoregulation.' },
  { id: 'rhino', x: -18, z: -90, route: 'canopy', title: 'Rhino paddock',
    visitor: 'A wide, square mouth made for grass. The white rhino grazes like a lawnmower.',
    research: 'Grazer · square lip · horn of compacted keratin · forest-edge paddock.' },
];

// Personality profiles — playful, semi-fictional residents of the garden (for children and the curious).
// Feeding times are the garden's story times, not real keeper schedules.
export const PERSONA = {
  lion: { nick: 'Sultan', origin: 'Born in the garden; family from the Serengeti, Tanzania', feed: '16:30 · meat on the kopje', trait: 'Sleeps 20 hours a day and pretends it is guarding', story: 'I am Sultan. I roar at sunset so the whole garden knows this kopje is ours. Then I go straight back to sleep.' },
  giraffe: { nick: 'Nour', origin: 'Northern Kenya', feed: '11:00 · acacia branches hung high', trait: 'Curious; always first at the fence', story: 'I am Nour. From up here I can see the Cairo Tower. My tongue is dark blue, so the sun cannot burn it.' },
  zebra: { nick: 'Zizo & the herd', origin: 'Plains of Kenya and Tanzania', feed: '09:30 and 15:00 · hay and grass', trait: 'Never alone; the herd moves as one', story: 'I am Zizo. Look closely: my stripes are not like my sister’s. Together we are a puzzle no lion can solve.' },
  cheetah: { nick: 'Barq', origin: 'East Africa', feed: '15:30 · once a day, then a long nap', trait: 'Shy, but the fastest one here', story: 'My name means lightning. I can run faster than a car on the Corniche — just not for long.' },
  ostrich: { nick: 'Hanem', origin: 'Sahel, northern Africa', feed: '10:00 · greens, seeds, and the odd pebble', trait: 'Nosy; pecks at anything shiny', story: 'I am Hanem. I cannot fly, but try to catch me. My egg weighs as much as twenty of yours.' },
  hippo: { nick: 'Bahr', origin: 'The Nile basin, Uganda', feed: 'After dark · grazes on the lawns', trait: 'Calm in the water, grumpy when woken', story: 'I am Bahr. My grandparents swam in the Nile right here in Egypt, long ago. I sweat my own red sunscreen.' },
  crocodile: { nick: 'Tamsah', origin: 'Lake Nasser, Upper Egypt', feed: 'Sundays · it needs very little', trait: 'Patient; moves only when you look away', story: 'I am Tamsah. The ancient Egyptians built a whole city for my family. I have been waiting here since the dinosaurs.' },
  flamingo: { nick: 'Warda', origin: 'Wadi El Natrun and the Mediterranean lakes', feed: '08:00 and 17:00 · shrimp-rich mash', trait: 'Loves a crowd and a dance', story: 'I am Warda. I am pink because of what I eat. When we dance together, it is to find a partner.' },
  elephant: { nick: 'Om Kalthoum', origin: 'Savannahs of Kenya', feed: '10:30 and 16:00 · hay, fruit, branches', trait: 'Remembers every keeper by voice', story: 'They named me after the singer, because my voice carries for kilometres. I never forget a friend.' },
  rhino: { nick: 'Shadow', origin: 'South Africa', feed: '12:00 · fresh grass and hay', trait: 'Short-sighted, kind, loves a mud bath', story: 'I am Shadow. I cannot see far, but I can smell you from here. Fewer than twenty thousand of us are left.' },
};
