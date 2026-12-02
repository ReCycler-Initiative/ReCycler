import type { EvalUseCaseId } from "./fixtures";

// Selections are named with the Finnish category / choice names from
// fixtures.ts. An inner array means "any one of these is fine".
export type Expectation = string | string[];

export type EvalCase = {
  id: string;
  // Fixture use case the case runs against (default: recycling).
  useCase?: EvalUseCaseId;
  locale: "fi" | "en";
  message: string;
  history?: { role: "user" | "assistant"; content: string }[];
  // Field choices already selected before this message.
  currentSelections?: string[];
  // Position shared by the user (for nearest-location questions).
  userLocation?: { lat: number; lng: number };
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
    // Location names that must be in the response's locations.
    locations?: string[];
    noLocations?: boolean;
    needsUserLocation?: boolean;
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

  // Repair network: the recycling categories are still in the prompt, but a
  // repair question must not select them.
  {
    id: "repair-en-washing-machine",
    useCase: "repair",
    locale: "en",
    message: "My washing machine is leaking. Can someone fix it?",
    expect: { selected: ["Kodinkoneet"], notSelected: ["Sähkölaitteet (SER)", "Sekajäte"] },
  },
  {
    id: "repair-fi-jacket-zipper",
    useCase: "repair",
    locale: "fi",
    message: "Talvitakin vetoketju meni rikki, missä sen voi korjauttaa?",
    expect: { selected: ["Vaatteet ja kengät"], notSelected: ["Tekstiili", "Poistotekstiili"] },
  },
  {
    // Exercises the "select it in each location type" instruction.
    id: "repair-fi-bike-both-types",
    useCase: "repair",
    locale: "fi",
    message: "Pyörän ketju katkesi. Tarvitsen joko uuden ketjun tai jonkun joka korjaa sen.",
    expect: { selected: ["Polkupyörät", "Pyörän osat"], notSelected: ["Metalli"] },
  },
  {
    id: "repair-fi-bike-service-price",
    useCase: "repair",
    locale: "fi",
    message: "Paljonko polkupyörän huolto maksaa?",
    expect: { selected: ["Polkupyörät"], mustCallTool: ["get_choice_info"], grounded: true },
  },
  {
    // The training material is small, so it is inline and there is no
    // search tool to call.
    id: "repair-en-warranty",
    useCase: "repair",
    locale: "en",
    message: "Is there a warranty on repairs?",
    expect: { mustNotCallTool: ["search_training_materials"], grounded: true },
  },
  {
    id: "repair-fi-nearest-bike-repair",
    useCase: "repair",
    locale: "fi",
    message: "Missä on lähin paikka, jossa korjataan polkupyöriä?",
    userLocation: { lat: 61.451, lng: 23.845 },
    expect: { locations: ["Pyöräkorjaamo Ketju"], mustCallTool: ["find_nearest_locations"] },
  },
  {
    id: "repair-fi-greeting",
    useCase: "repair",
    locale: "fi",
    message: "Hei!",
    expect: { noSelections: true },
  },

  // Location search (fixture locations around Tampere).
  {
    id: "loc-fi-by-name",
    locale: "fi",
    message: "Missä Ekopiste Kaleva on?",
    expect: { locations: ["Ekopiste Kaleva"], mustCallTool: ["find_locations"], grounded: true },
  },
  {
    id: "loc-en-by-street",
    locale: "en",
    message: "Is there a recycling point on Insinöörinkatu?",
    expect: { locations: ["Ekopiste Hervanta"], mustCallTool: ["find_locations"] },
  },
  {
    // The station also accepts batteries, but the battery point is closer.
    id: "loc-fi-nearest-batteries",
    locale: "fi",
    message: "Mikä on lähin paikka, johon voin viedä paristoja?",
    userLocation: { lat: 61.503, lng: 23.715 },
    expect: {
      locations: ["Paristopiste K-Market Pispala"],
      mustCallTool: ["find_nearest_locations"],
      grounded: true,
    },
  },
  {
    id: "loc-fi-nearest-no-location",
    locale: "fi",
    message: "Missä on lähin ekopiste?",
    expect: { needsUserLocation: true, noLocations: true },
  },
  {
    id: "loc-fi-unknown-place",
    locale: "fi",
    message: "Missä on Kierrätyskeskus Mega?",
    expect: { noLocations: true, grounded: true },
  },
];
