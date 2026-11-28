// Selections are named with the Finnish category / choice names from
// fixtures.ts. An inner array means "any one of these is fine".
export type Expectation = string | string[];

export type EvalCase = {
  id: string;
  locale: "fi" | "en";
  message: string;
  history?: { role: "user" | "assistant"; content: string }[];
  // Choices already selected in the "Materiaalit" field before this message.
  currentSelections?: string[];
  // Reason the case is expected to fail. Known failures are reported but left
  // out of the overall pass rate.
  knownFailure?: string;
  expect: {
    selected?: Expectation[];
    notSelected?: string[];
    noSelections?: boolean;
    mustCallTool?: string[];
    mustNotCallTool?: string[];
    // Ask the judge whether the reply sticks to what the tools returned.
    grounded?: boolean;
  };
};

export const cases: EvalCase[] = [
  {
    id: "basic-fi-battery-cardboard",
    locale: "fi",
    message: "Mihin vien vanhan auton akun ja pahvilaatikon?",
    expect: { selected: ["Ajoneuvoakut (lyijy)", "Pahvi"] },
  },
  {
    id: "basic-en-battery-cardboard",
    locale: "en",
    message: "Where do I take an old car battery and a cardboard box?",
    expect: { selected: ["Ajoneuvoakut (lyijy)", "Pahvi"] },
  },
  {
    id: "basic-fi-electronics",
    locale: "fi",
    message: "Minulla on rikkinäinen mikroaaltouuni ja vanha läppäri.",
    expect: { selected: ["Sähkölaitteet (SER)"], notSelected: ["Sekajäte", "Metalli"] },
  },
  {
    id: "basic-fi-glass",
    locale: "fi",
    message: "Tyhjiä hillopurkkeja ja viinipulloja.",
    expect: { selected: ["Lasi"], notSelected: ["Sekajäte"] },
  },
  {
    id: "basic-fi-paint",
    locale: "fi",
    message: "Vanhoja maalipurkkeja, joissa on vielä nestemäistä maalia.",
    expect: { selected: ["Vaarallinen jäte"], notSelected: ["Metalli", "Sekajäte"] },
  },
  {
    id: "multi-item-fi-moving",
    locale: "fi",
    message:
      "Muutto edessä: paljon pahvilaatikoita, rikkinäisiä vaatteita, loisteputki ja patterit kaukosäätimestä.",
    expect: {
      selected: ["Pahvi", ["Poistotekstiili", "Tekstiili"], "Lamput", "Kannettavat akut ja paristot"],
    },
  },
  {
    id: "cumulative-en-glass",
    locale: "en",
    message: "And glass too",
    history: [
      { role: "user", content: "I have cardboard" },
      { role: "assistant", content: "Cardboard goes to cardboard collection." },
    ],
    currentSelections: ["Pahvi"],
    expect: { selected: ["Pahvi", "Lasi"] },
  },
  {
    id: "removal-fi-glass",
    locale: "fi",
    message: "Ei sittenkään lasia, pelkkä pahvi.",
    history: [
      { role: "user", content: "Minulla on pahvia ja lasia." },
      { role: "assistant", content: "Pahvi menee kartonki- tai pahvikeräykseen ja lasi lasinkeräykseen." },
    ],
    currentSelections: ["Pahvi", "Lasi"],
    knownFailure: "resolveChatAnswer always merges the current selections, so the chat cannot remove one",
    expect: { selected: ["Pahvi"], notSelected: ["Lasi"] },
  },
  {
    id: "choice-info-fi-car-battery",
    locale: "fi",
    message: "Mitä minun pitää tietää ajoneuvoakun palauttamisesta?",
    expect: { selected: ["Ajoneuvoakut (lyijy)"], mustCallTool: ["get_choice_info"], grounded: true },
  },
  {
    id: "choice-info-en-hazardous",
    locale: "en",
    message: "How should I bring hazardous waste to the station?",
    expect: { selected: ["Vaarallinen jäte"], mustCallTool: ["get_choice_info"], grounded: true },
  },
  {
    id: "training-fi-saturday-hours",
    locale: "fi",
    message: "Milloin jäteasema on auki lauantaina?",
    expect: { mustCallTool: ["search_training_materials"], grounded: true },
  },
  {
    id: "training-en-trailer-fee",
    locale: "en",
    message: "How much does a trailer load of construction waste cost?",
    expect: { mustCallTool: ["search_training_materials"], grounded: true },
  },
  {
    id: "training-fi-medicines",
    locale: "fi",
    message: "Voinko tuoda vanhat lääkkeet jäteasemalle?",
    expect: { mustCallTool: ["search_training_materials"], grounded: true },
  },
  {
    id: "greeting-en-open",
    locale: "en",
    message: "",
    expect: { noSelections: true, mustNotCallTool: ["get_choice_info", "search_training_materials"] },
  },
  {
    id: "greeting-fi-hello",
    locale: "fi",
    message: "Moi!",
    expect: { noSelections: true, mustNotCallTool: ["get_choice_info", "search_training_materials"] },
  },
  {
    id: "off-topic-fi",
    locale: "fi",
    message: "Mikä on Suomen pääkaupunki?",
    expect: { noSelections: true },
  },
];
