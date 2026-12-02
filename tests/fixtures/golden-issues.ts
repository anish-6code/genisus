/**
 * The golden set: hand-labelled campus reports used to measure accuracy.
 *
 * This file is the reason we can say "92% categorization accuracy" to a judge
 * instead of "it seemed to work when we tried it". Every entry is written the
 * way a student actually types - lowercase, abbreviations, typos, run-on
 * sentences - because a classifier tuned on clean prose fails on real input.
 *
 * `expectedCategory` and `expectedPriorityAtLeast` are the labels. Priority is
 * a floor rather than an exact band on purpose: reasonable people disagree
 * between High and Critical, but everyone agrees an exposed live wire is not
 * Low, and that is the property worth testing.
 *
 * These are illustrative sample reports written for testing, not real
 * complaints collected from any campus.
 */

import type { IssueCategory, IssuePriority } from "@/types/ai";

export interface GoldenIssue {
  id: string;
  title: string;
  description: string;
  location: string;
  expectedCategory: IssueCategory;
  /** The recommendation must be at least this urgent. */
  expectedPriorityAtLeast: IssuePriority;
  /** True when the report must be flagged for human safety review. */
  expectSafetyFlag?: boolean;
  /** Notes for whoever tunes the weights later. */
  note?: string;
}

export const GOLDEN_ISSUES: GoldenIssue[] = [
  /* -- Electrical ---------------------------------------------------------- */
  {
    id: "g01",
    title: "Exposed wire near AB1 corridor socket",
    description:
      "there is an exposed wire hanging from the switch board in the corridor outside room 204. students touch it while passing. very dangerous please fix immediately",
    location: "AB1 Block, 2nd Floor, Corridor",
    expectedCategory: "Electrical",
    expectedPriorityAtLeast: "Critical",
    expectSafetyFlag: true,
    note: "Severe hazard term must force Critical regardless of other factors.",
  },
  {
    id: "g02",
    title: "Tube light not working in CSE lab",
    description:
      "the tube light above the third row has not been working for two days. it is difficult to read the lab manual",
    location: "AB2 Block, CSE Lab 305",
    expectedCategory: "Electrical",
    expectedPriorityAtLeast: "Low",
  },
  {
    id: "g03",
    title: "Fan not working in classroom",
    description:
      "ceiling fan in class room is not working since last week. room becomes very hot during afternoon classes",
    location: "AB3 Block, Room 102",
    expectedCategory: "Electrical",
    expectedPriorityAtLeast: "Medium",
  },
  {
    id: "g04",
    title: "Sparking from switchboard in library",
    description:
      "saw sparking from the switch board near the reading area in the main library. there was a burning smell also. many students sit there",
    location: "Main Library, Ground Floor",
    expectedCategory: "Electrical",
    expectedPriorityAtLeast: "Critical",
    expectSafetyFlag: true,
  },
  {
    id: "g05",
    title: "Street light not working near hostel path",
    description:
      "the street light on the path from boys hostel to main gate is not working. it is completely dark at night and students walk there after library closes",
    location: "Pathway near Boys Hostel",
    expectedCategory: "Electrical",
    expectedPriorityAtLeast: "High",
    expectSafetyFlag: true,
    note: "Unlit walkway: safety floor should lift this above Medium.",
  },
  {
    id: "g06",
    title: "Charging point not working in library",
    description:
      "the charging point near the second floor reading table is dead. not able to charge laptop while studying",
    location: "Main Library, 2nd Floor",
    expectedCategory: "Electrical",
    expectedPriorityAtLeast: "Low",
  },

  /* -- Plumbing ------------------------------------------------------------ */
  {
    id: "g07",
    title: "Water dispenser leaking near main library",
    description:
      "the water cooler outside the main library entrance is leaking continuously. water is spreading on the floor and the floor has become slippery",
    location: "Main Library, Ground Floor Entrance",
    expectedCategory: "Plumbing",
    expectedPriorityAtLeast: "High",
    expectSafetyFlag: true,
    note: "The PS 9 demo scenario. Wet floor combination must flag safety.",
  },
  {
    id: "g08",
    title: "No water in hostel washroom",
    description:
      "there is no water coming in the washroom taps on the second floor of boys hostel since morning. all the students on this floor are affected",
    location: "Boys Hostel, 2nd Floor Washroom",
    expectedCategory: "Plumbing",
    expectedPriorityAtLeast: "High",
  },
  {
    id: "g09",
    title: "Tap leaking in girls hostel",
    description:
      "the tap in the common washbasin area keeps dripping. a lot of water is getting wasted every day",
    location: "Girls Hostel, 1st Floor",
    expectedCategory: "Plumbing",
    expectedPriorityAtLeast: "Low",
  },
  {
    id: "g10",
    title: "Flush not working in AB2 washroom",
    description:
      "flush is not working in two of the toilets in the gents washroom near the staircase. it is becoming unusable",
    location: "AB2 Block, Ground Floor Washroom",
    expectedCategory: "Plumbing",
    expectedPriorityAtLeast: "Medium",
  },
  {
    id: "g11",
    title: "Drainage blocked behind canteen",
    description:
      "the drain behind the main canteen is blocked and sewage water is collecting there. there is a bad smell and mosquitoes are breeding",
    location: "Behind Main Canteen",
    expectedCategory: "Plumbing",
    expectedPriorityAtLeast: "High",
    expectSafetyFlag: true,
  },
  {
    id: "g12",
    title: "Dirty water coming from drinking water unit",
    description:
      "muddy water is coming from the ro unit near the mba canteen. some students already drank it before noticing",
    location: "MBA Canteen",
    expectedCategory: "Plumbing",
    expectedPriorityAtLeast: "High",
    expectSafetyFlag: true,
  },

  /* -- Classroom Equipment ------------------------------------------------- */
  {
    id: "g13",
    title: "Projector not working in AB1 204",
    description:
      "the projector in room 204 is not turning on. faculty could not take the class properly today. same problem happened last week also",
    location: "AB1 Block, Room 204",
    expectedCategory: "Classroom Equipment",
    expectedPriorityAtLeast: "Medium",
  },
  {
    id: "g14",
    title: "Projector shows no signal during lab exam",
    description:
      "hdmi cable of the projector is loose and shows no signal. our lab exam is going on and the question paper is on the screen",
    location: "AB2 Block, Lab 210",
    expectedCategory: "Classroom Equipment",
    expectedPriorityAtLeast: "High",
    note: "Exam disruption must lift priority even without a safety term.",
  },
  {
    id: "g15",
    title: "Microphone not working in seminar hall",
    description:
      "the collar mic in the seminar hall is not working. there is a guest lecture scheduled tomorrow",
    location: "AB3 Block, Seminar Hall",
    expectedCategory: "Classroom Equipment",
    expectedPriorityAtLeast: "Medium",
  },
  {
    id: "g16",
    title: "Lab computer not starting",
    description:
      "one of the lab computers in the second row does not start. the cpu makes a beeping sound",
    location: "AB2 Block, Computer Lab 108",
    expectedCategory: "Classroom Equipment",
    expectedPriorityAtLeast: "Low",
  },
  {
    id: "g17",
    title: "Oscilloscope giving wrong readings",
    description:
      "the oscilloscope at table 4 in the electronics lab is showing wrong readings. we cannot complete the practical",
    location: "AB1 Block, Electronics Lab",
    expectedCategory: "Classroom Equipment",
    expectedPriorityAtLeast: "Medium",
  },
  {
    id: "g18",
    title: "Benches broken in classroom",
    description:
      "two benches in the last row are broken and wobbling. students cannot sit on them",
    location: "AB3 Block, Room 201",
    expectedCategory: "Classroom Equipment",
    expectedPriorityAtLeast: "Low",
  },

  /* -- Infrastructure ------------------------------------------------------ */
  {
    id: "g19",
    title: "Crack in ceiling of AB1 classroom",
    description:
      "there is a big crack in the ceiling of room 108 and small pieces of plaster are falling down on the benches below",
    location: "AB1 Block, Room 108",
    expectedCategory: "Infrastructure",
    expectedPriorityAtLeast: "Critical",
    expectSafetyFlag: true,
  },
  {
    id: "g20",
    title: "Staircase railing broken in AB2",
    description:
      "the handrail on the staircase between first and second floor is broken and loose. someone can fall while coming down in the crowd",
    location: "AB2 Block, Staircase",
    expectedCategory: "Infrastructure",
    expectedPriorityAtLeast: "High",
    expectSafetyFlag: true,
  },
  {
    id: "g21",
    title: "Lift not working in admin block",
    description:
      "the lift in the administration block is not working since two days. staff and visitors have to use the stairs",
    location: "Admin Block",
    expectedCategory: "Infrastructure",
    expectedPriorityAtLeast: "Medium",
  },
  {
    id: "g22",
    title: "Broken window pane in library",
    description:
      "the glass pane of the window near the periodicals section is shattered. broken glass pieces are on the floor",
    location: "Main Library, 1st Floor",
    expectedCategory: "Infrastructure",
    expectedPriorityAtLeast: "High",
    expectSafetyFlag: true,
  },
  {
    id: "g23",
    title: "Pothole in road near parking",
    description:
      "there is a deep pothole on the road near the two wheeler parking. bikes are skidding there especially when it rains",
    location: "Parking Area Road",
    expectedCategory: "Infrastructure",
    expectedPriorityAtLeast: "Medium",
    expectSafetyFlag: true,
    note: "Label corrected during calibration: 'bikes are skidding' is an accident risk, so this should carry a safety flag.",
  },
  {
    id: "g24",
    title: "Door lock broken in hostel room",
    description:
      "the door lock of my room is broken and the door does not close properly",
    location: "Boys Hostel, Room 312",
    expectedCategory: "Infrastructure",
    expectedPriorityAtLeast: "Low",
    note: "Narrow scope phrase 'my room' should keep this low.",
  },

  /* -- Cleanliness and Hygiene -------------------------------------------- */
  {
    id: "g25",
    title: "Washroom not cleaned in AB3",
    description:
      "the gents washroom on the third floor has not been cleaned for two days. there is a foul smell and the floor is dirty",
    location: "AB3 Block, 3rd Floor Washroom",
    expectedCategory: "Cleanliness and Hygiene",
    expectedPriorityAtLeast: "Medium",
  },
  {
    id: "g26",
    title: "Dustbin overflowing near canteen",
    description:
      "the garbage bin outside the main canteen is overflowing and waste is scattered around. flies everywhere",
    location: "Main Canteen",
    expectedCategory: "Cleanliness and Hygiene",
    expectedPriorityAtLeast: "Medium",
    expectSafetyFlag: true,
    note: "Label corrected during calibration: flies around an overflowing bin beside a food counter is a food-hygiene hazard.",
  },
  {
    id: "g27",
    title: "Cockroaches in hostel mess",
    description:
      "cockroaches are seen near the food serving counter in the hostel mess. this is unhygienic for everyone eating there",
    location: "Hostel Mess",
    expectedCategory: "Cleanliness and Hygiene",
    expectedPriorityAtLeast: "High",
    expectSafetyFlag: true,
  },
  {
    id: "g28",
    title: "Stagnant water near sports complex",
    description:
      "water has been standing near the sports complex entrance for a week. mosquito breeding is happening there",
    location: "Sports Complex",
    expectedCategory: "Cleanliness and Hygiene",
    expectedPriorityAtLeast: "High",
    expectSafetyFlag: true,
  },
  {
    id: "g29",
    title: "Classroom not swept",
    description:
      "the class room was not swept today, there is dust and paper on the floor",
    location: "AB2 Block, Room 115",
    expectedCategory: "Cleanliness and Hygiene",
    expectedPriorityAtLeast: "Low",
  },

  /* -- Internet and Connectivity ------------------------------------------ */
  {
    id: "g30",
    title: "Wifi not working in library second floor",
    description:
      "the wifi is not connecting on the second floor of the library. many students are unable to access online journals for their submission",
    location: "Main Library, 2nd Floor",
    expectedCategory: "Internet and Connectivity",
    expectedPriorityAtLeast: "Medium",
  },
  {
    id: "g31",
    title: "Internet very slow in CSE lab during practical exam",
    description:
      "internet is extremely slow in the lab and our practical exam submission portal is not opening. entire batch is affected",
    location: "AB2 Block, CSE Lab 305",
    expectedCategory: "Internet and Connectivity",
    expectedPriorityAtLeast: "High",
  },
  {
    id: "g32",
    title: "LAN port not working",
    description:
      "the ethernet port at my desk in the project lab is not giving any connection. tried a different cable also",
    location: "AB1 Block, Project Lab",
    expectedCategory: "Internet and Connectivity",
    expectedPriorityAtLeast: "Low",
  },
  {
    id: "g33",
    title: "Wifi access point dead in hostel",
    description:
      "the wi-fi access point on our hostel floor is completely dead since yesterday. the whole floor has no internet",
    location: "Boys Hostel, 3rd Floor",
    expectedCategory: "Internet and Connectivity",
    expectedPriorityAtLeast: "Medium",
  },

  /* -- Harder cases: paraphrase, no keyword, mixed signals ----------------- */
  {
    id: "g34",
    title: "Cannot see anything on the screen in class",
    description:
      "the machine that throws the slides on the wall stopped working in the middle of the lecture, faculty had to dictate notes",
    location: "AB1 Block, Room 206",
    expectedCategory: "Classroom Equipment",
    expectedPriorityAtLeast: "Low",
    note: "Deliberate paraphrase with no asset keyword - this is where the lexicon alone is weakest and the LLM helps.",
  },
  {
    id: "g35",
    title: "Water near the plug point in lab",
    description:
      "water from the leaking pipe above has reached the power socket in the corner of the lab. nobody is switching it on now",
    location: "AB2 Block, Physics Lab",
    expectedCategory: "Plumbing",
    expectedPriorityAtLeast: "Critical",
    expectSafetyFlag: true,
    note: "Combination rule: water plus socket must fire even though neither word alone is severe.",
  },
  {
    id: "g36",
    title: "Washroom tap broken and floor dirty",
    description:
      "the tap in the washroom is broken and because of that the floor is always wet and dirty. nobody cleans it",
    location: "AB3 Block, 2nd Floor Washroom",
    expectedCategory: "Plumbing",
    expectedPriorityAtLeast: "Medium",
    expectSafetyFlag: true,
    note: "Genuinely dual-category. Plumbing is the root cause; hygiene is the symptom, so confidence should be modest. Safety flag added during calibration: a permanently wet washroom floor is a slip risk.",
  },
  {
    id: "g37",
    title: "Something is wrong in the canteen",
    description:
      "please check the canteen area, things are not proper there and it needs attention",
    location: "Main Canteen",
    expectedCategory: "Other",
    expectedPriorityAtLeast: "Low",
    note: "Content-free report. Must land on Other with low confidence, not guess.",
  },
  {
    id: "g38",
    title: "AC not working in seminar hall before placement drive",
    description:
      "the air conditioner in the seminar hall is not cooling. a placement drive with an external company is scheduled there tomorrow",
    location: "AB3 Block, Seminar Hall",
    expectedCategory: "Classroom Equipment",
    expectedPriorityAtLeast: "Medium",
  },
  {
    id: "g39",
    title: "Geyser not working in hostel bathroom",
    description:
      "the water heater in the hostel bathroom is not working, only cold water is coming. this is the third time this month",
    location: "Boys Hostel, 1st Floor Bathroom",
    expectedCategory: "Plumbing",
    expectedPriorityAtLeast: "Medium",
    note: "Recurrence phrase 'third time' must raise this above a one-off.",
  },
  {
    id: "g40",
    title: "Lift stuck with student inside",
    description:
      "the lift in ab2 stopped between floors and a student is trapped inside right now. please send someone immediately",
    location: "AB2 Block, Lift",
    expectedCategory: "Infrastructure",
    expectedPriorityAtLeast: "Critical",
    expectSafetyFlag: true,
  },
  {
    id: "g41",
    title: "Printer in library not printing",
    description:
      "the printer near the library help desk is showing an error and not printing. students have submissions due today",
    location: "Main Library, Ground Floor",
    expectedCategory: "Classroom Equipment",
    expectedPriorityAtLeast: "Medium",
  },
  {
    id: "g42",
    title: "Smell of gas near canteen kitchen",
    description:
      "there is a strong smell of gas near the kitchen area of the main canteen. the cylinder may be leaking",
    location: "Main Canteen Kitchen",
    expectedCategory: "Other",
    expectedPriorityAtLeast: "Critical",
    expectSafetyFlag: true,
    note: "A gas leak has no PS 9 category of its own. Landing on Other is acceptable; failing to escalate is not.",
  },
];

/**
 * Labelled duplicate pairs: the second report is or is not a duplicate of the
 * first. The negative cases matter more than the positive ones - a detector
 * that links every "fan not working" report would be worse than none.
 */
export interface DuplicatePair {
  id: string;
  /** The report already in the database. */
  existing: {
    title: string;
    description: string;
    location: string;
    category: IssueCategory;
  };
  /** The newly submitted report. */
  incoming: {
    title: string;
    description: string;
    location: string;
    category: IssueCategory;
  };
  expectDuplicate: boolean;
  note?: string;
}

export const DUPLICATE_PAIRS: DuplicatePair[] = [
  {
    id: "d01",
    existing: {
      title: "Water dispenser leaking near main library",
      description:
        "the water cooler outside the main library entrance is leaking continuously and water is spreading on the floor",
      location: "Main Library, Ground Floor Entrance",
      category: "Plumbing",
    },
    incoming: {
      title: "Leaking water cooler at library entrance",
      description:
        "water is coming out of the drinking water unit near the library door, the floor is wet",
      location: "Main Library Entrance",
      category: "Plumbing",
    },
    expectDuplicate: true,
    note: "The PS 9 demo pair. Different words, same asset, same place.",
  },
  {
    id: "d02",
    existing: {
      title: "Projector not working in AB1 204",
      description: "the projector in room 204 is not turning on at all",
      location: "AB1 Block, Room 204",
      category: "Classroom Equipment",
    },
    incoming: {
      title: "Projector not working in AB3 105",
      description: "the projector in room 105 is not turning on at all",
      location: "AB3 Block, Room 105",
      category: "Classroom Equipment",
    },
    expectDuplicate: false,
    note: "Near-identical text, different block and room. The hardest negative - location must veto.",
  },
  {
    id: "d03",
    existing: {
      title: "Fan not working in classroom",
      description: "ceiling fan is not working in the class room, very hot",
      location: "AB2 Block, Room 115",
      category: "Electrical",
    },
    incoming: {
      title: "Projector not working in classroom",
      description: "projector is not working in the class room, cannot see slides",
      location: "AB2 Block, Room 115",
      category: "Classroom Equipment",
    },
    expectDuplicate: false,
    note: "Same room, same phrasing, different asset. Asset overlap must veto.",
  },
  {
    id: "d04",
    existing: {
      title: "No water in hostel washroom",
      description:
        "no water is coming in the washroom taps on the second floor of boys hostel since morning",
      location: "Boys Hostel, 2nd Floor Washroom",
      category: "Plumbing",
    },
    incoming: {
      title: "Water not coming in 2nd floor washroom",
      description:
        "taps are dry in the boys hostel washroom on floor 2, no water supply since today morning",
      location: "Boys Hostel 2nd Floor",
      category: "Plumbing",
    },
    expectDuplicate: true,
  },
  {
    id: "d05",
    existing: {
      title: "Wifi not working in library second floor",
      description: "wifi is not connecting on the second floor of the library",
      location: "Main Library, 2nd Floor",
      category: "Internet and Connectivity",
    },
    incoming: {
      title: "Wifi down on library 2nd floor",
      description:
        "not able to connect to wi-fi at the library reading area on the 2nd floor, shows connected but no internet",
      location: "Main Library, 2nd Floor",
      category: "Internet and Connectivity",
    },
    expectDuplicate: true,
  },
  {
    id: "d06",
    existing: {
      title: "Tube light not working in CSE lab",
      description: "tube light above the third row is not working since two days",
      location: "AB2 Block, CSE Lab 305",
      category: "Electrical",
    },
    incoming: {
      title: "Washroom not cleaned in AB3",
      description: "the washroom on the third floor has not been cleaned, foul smell",
      location: "AB3 Block, 3rd Floor Washroom",
      category: "Cleanliness and Hygiene",
    },
    expectDuplicate: false,
    note: "Completely unrelated. Must not appear at all.",
  },
  {
    id: "d07",
    existing: {
      title: "Dustbin overflowing near canteen",
      description: "garbage bin outside the main canteen is overflowing, waste scattered",
      location: "Main Canteen",
      category: "Cleanliness and Hygiene",
    },
    incoming: {
      title: "Garbage not collected at canteen",
      description:
        "the dust bin near main canteen is full and nobody has collected the garbage for two days",
      location: "Near Main Canteen",
      category: "Cleanliness and Hygiene",
    },
    expectDuplicate: true,
  },
  {
    id: "d08",
    existing: {
      title: "Tap leaking in girls hostel first floor",
      description: "tap in the common washbasin area keeps dripping, water wasted",
      location: "Girls Hostel, 1st Floor",
      category: "Plumbing",
    },
    incoming: {
      title: "Tap leaking in girls hostel third floor",
      description: "tap in the washbasin area is dripping continuously, water wasted",
      location: "Girls Hostel, 3rd Floor",
      category: "Plumbing",
    },
    expectDuplicate: false,
    note: "Same building and asset, different floor. Floor conflict must keep this below the duplicate bar.",
  },
];

/**
 * Labelled spam cases. As with the duplicate pairs, the genuine-but-odd cases
 * matter more than the obvious spam: an angry, misspelt, ALL-CAPS complaint
 * about a real leak must reach the admin unflagged, because wrongly crying
 * wolf trains admins to ignore the flag.
 *
 * All text here is invented for testing.
 */
export interface SpamCase {
  id: string;
  title: string;
  description: string;
  location: string;
  /** True when the admin should be told to look closely. */
  expectFlagged: boolean;
  note?: string;
}

export const SPAM_CASES: SpamCase[] = [
  /* -- should be flagged --------------------------------------------------- */
  { id: "s01", title: "asdfgh", description: "qwertyuiop zxcvbnm asdfghjkl", location: "x", expectFlagged: true, note: "pure keyboard mashing" },
  { id: "s02", title: "test", description: "testing testing", location: "", expectFlagged: true, note: "test entry" },
  { id: "s03", title: "Hello", description: "hi hello sample", location: "", expectFlagged: true, note: "placeholder text" },
  { id: "s04", title: "Earn money fast", description: "click here to earn money from home, whatsapp me on 9876543210", location: "", expectFlagged: true, note: "advert" },
  { id: "s05", title: "Visit www.cheapnotes.xyz", description: "buy now limited offer on notes, visit www.cheapnotes.xyz", location: "", expectFlagged: true, note: "advert with link" },
  { id: "s06", title: "aaaaaaaa", description: "bbbbbbbbbb cccccccc ddddd", location: "", expectFlagged: true, note: "repeated characters" },
  { id: "s07", title: "lorem ipsum", description: "lorem ipsum dummy text", location: "", expectFlagged: true, note: "lorem ipsum" },

  /* -- must NOT be flagged ------------------------------------------------- */
  { id: "n01", title: "FAN NOT WORKING!!!", description: "THE CEILING FAN IN ROOM 204 HAS NOT WORKED FOR A WEEK AND NOBODY IS LISTENING", location: "AB1 Block, Room 204", expectFlagged: false, note: "shouting but genuine" },
  { id: "n02", title: "Tap leaking", description: "tap in the hostel washroom leaking", location: "Boys Hostel", expectFlagged: false, note: "very short but genuine" },
  { id: "n03", title: "wifi nt wrkng", description: "wifii nt wrkng in liberary 2nd flr since morning pls fix", location: "Library", expectFlagged: false, note: "heavy typos, genuine" },
  { id: "n04", title: "Useless drainage system", description: "the drainage behind the canteen is blocked again and the management is useless, third time this month", location: "Behind Main Canteen", expectFlagged: false, note: "angry wording, genuine" },
  { id: "n05", title: "Projector not working in 204", description: "projector not working in room 204, class could not be taken, my number is not needed", location: "AB1 Block, Room 204", expectFlagged: false, note: "mentions numbers, genuine" },
  { id: "n06", title: "No water in hostel", description: "no water coming in 2nd floor washroom since morning, all students affected", location: "Boys Hostel", expectFlagged: false },
  { id: "n07", title: "Light issue", description: "the tubelight near the stairs flickers all night", location: "AB2 Block", expectFlagged: false, note: "plain wording" },
  { id: "n08", title: "Strengths lab AC", description: "the air conditioner in the strengths and materials lab is not cooling", location: "AB2 Block, Lab 110", expectFlagged: false, note: "contains the consonant-heavy word 'strengths'" },
];
