export const shoppers = [
  "Luning Muara",
  "Andoy Silayan",
  "Iya Casilag",
  "Ton Alon",
  "Dina Sarmiento",
  "Kiko Dalisay",
  "Bituin Solis",
  "Jessa Salceda",
  "Nilo Aranda",
  "Aya Lucena",
  "Paolo Bayani",
  "Lia Abueva",
  "Enzo Malaya",
  "Carla Amado",
  "Mara Abad",
  "Tala Luntian",
  "Tomas Zabala",
  "Cora Benitez",
  "Cris Bayona",
  "Ella Catapang",
  "Nena Valerio",
  "Dante Limjoco",
  "Lulu Dalangin",
  "Jojo Vidal",
  "Amihan Toral",
  "Isay Villamar",
  "Rico Halili",
  "Gina Labrador",
  "Migs Laurel",
  "Tess Peralta",
  "Juancho De Leon",
  "Bea Zalameda",
  "Nonoy Lirio",
  "Peachy Mendoza",
  "Luz Soriano",
];
const stops = [
  ["Malate", "Manila", "Metro Manila", "1004", "Starfruit"],
  ["Lahug", "Cebu City", "Cebu", "6000", "Moon Orchid"],
  ["Poblacion", "Makati", "Metro Manila", "1210", "Golden Hour"],
  ["Buhangin", "Davao City", "Davao del Sur", "8000", "Pandan Leaf"],
  ["Jaro", "Iloilo City", "Iloilo", "5000", "Sunset Grove"],
  ["Session Road Area", "Baguio", "Benguet", "2600", "Pine Needle"],
  ["Diliman", "Quezon City", "Metro Manila", "1101", "Pearl Garden"],
];
export function destination(i: number) {
  const [barangay, city, province, postalCode, street] =
    stops[i % stops.length];
  return {
    recipient: shoppers[i],
    street: 17 + i * 3 + " " + street + " Walk",
    barangay,
    city,
    province,
    postalCode,
    mobile: "+6390000000" + String(i).padStart(2, "0"),
    country: "PH" as const,
  };
}

const impressions = [
  [
    "The calamansi opening smells just as bright as it looks.",
    "The tea comes through first on me.",
    "I grew up with sampaguita by our gate. This reminds me of evenings there.",
  ],
  [
    "The sea salt is so clear in the opening.",
    "This smells like tea leaves drying in the sun.",
    "I like the green tea more than the salty opening.",
  ],
  [
    "The rose is softer than I expected.",
    "I get sandalwood on my sleeves hours later.",
    "The bergamot keeps the rose from getting too sweet.",
  ],
  [
    "I picked this for the cedar and stayed for that peppery first spray.",
    "This takes me back to my grandfather’s library.",
    "The vetiver dries down nicely on cotton.",
  ],
  [
    "I get warm amber and a little saffron.",
    "The dark rose lasts through dinner.",
    "I can still smell the saffron on my scarf.",
  ],
  [
    "More bitter orange than vanilla at first.",
    "The cacao is dry like baking chocolate.",
    "The vanilla comes out after a long walk.",
  ],
  [
    "Dalandan peel is the first thing I noticed.",
    "The neroli is almost honeyed on my skin.",
    "That soft musk lasts longer than the citrus.",
  ],
  [
    "I get a ripe pear note before the iris.",
    "The iris stays close even when the train is crowded.",
    "Cashmere wood is the part I keep coming back to.",
  ],
  [
    "The pepper is quite sharp at first.",
    "I love the lemony edge of the elemi.",
    "The oud settles into a very smooth finish.",
  ],
  [
    "Pink pomelo with a hint of its bitter rind.",
    "The gumamela smells light and fresh.",
    "I love the clean musk left after the pomelo fades.",
  ],
  [
    "This really does smell like green mango.",
    "I love the smell of wet leaves here.",
    "The vetiver is especially good after the rain.",
  ],
  [
    "Dark cherry and smoke made me think of an old jazz bar.",
    "The suede feels surprisingly soft.",
    "That smoky oak is still there after midnight.",
  ],
];
export function impression(product: number, index: number) {
  if (index === 26) return null;
  if (index === 0)
    return "I filmed the 30 ml bottle beside the window. " + impressions[0][0];
  if (index === 2)
    return "I took the photo before my first spray. " + impressions[1][0];
  const opening = impressions[product][Math.floor(index / 12) % 3];
  const finish = [
    "",
    " One spray was plenty for me.",
    " I wore it to work twice this week.",
    " My sister wants to borrow it now.",
    " I prefer it on cooler days.",
    " It faded a little before lunch.",
    " I keep the bottle in my weekend bag.",
    " I will get the larger size next time.",
  ];
  return opening + finish[Math.floor(index / 12)];
}
