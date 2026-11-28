import type { MultiSelectField, TrainingMaterial } from "../../src/lib/chat-agent/context";
import {
  NEAREST_LIMIT,
  rankBySearchTerms,
  searchTerms,
  type LocationFinder,
} from "../../src/lib/chat-agent/location-search";
import type { ChatLocation, Material } from "../../src/types";

// Fixed use cases so eval results only change when the agent changes, not
// when the database does. The material categories are global in the real app
// (every use case gets them), so all use cases share them here too.
//
// - recycling: mirrors the real setup, one "Materiaalit" field whose choices
//   repeat the category names, and training materials large enough to be
//   searched with search_training_materials.
// - repair: deliberately different. Two location types, fields unrelated to
//   the categories, and a small training material kept inline in the prompt.

// A location with the field choices it offers (location_fields in the app).
type FixtureLocation = Omit<ChatLocation, "distanceMeters"> & { choices: string[] };

export type EvalUseCase = {
  useCaseInfo: { name: string; description: string };
  multiSelectFields: MultiSelectField[];
  trainingMaterials: TrainingMaterial[];
  locations: FixtureLocation[];
};

const recyclingInfo = {
  name: "Jäteasema Kierto",
  description: "Kunnallinen jäteasema ja ekopisteet. Neuvoo mihin tavarat viedään ja miten ne valmistellaan.",
};

export const materials: Material[] = [
  { code: 100, name: "Sekajäte" },
  { code: 101, name: "Puutarhajäte" },
  { code: 102, name: "Energiajäte" },
  { code: 103, name: "Paperi" },
  { code: 104, name: "Pahvi" },
  { code: 105, name: "Kartonki" },
  { code: 106, name: "Metalli" },
  { code: 107, name: "Lasi" },
  { code: 108, name: "Vaarallinen jäte" },
  { code: 109, name: "Sähkölaitteet (SER)" },
  { code: 110, name: "Kannettavat akut ja paristot" },
  { code: 111, name: "Muovi" },
  { code: 112, name: "Biojäte" },
  { code: 113, name: "Tekstiili" },
  { code: 114, name: "Muu jäte" },
  { code: 115, name: "Ajoneuvoakut (lyijy)" },
  { code: 116, name: "Lamput" },
  { code: 117, name: "Puu" },
  { code: 118, name: "Kyllästetty puu" },
  { code: 119, name: "Rakennus- ja purkujäte" },
  { code: 120, name: "Poistotekstiili" },
];

const recyclingFields: MultiSelectField[] = [
  {
    id: "field-materials",
    name: "Materiaalit",
    typeName: "Jäteasema",
    choices: materials.map((m) => m.name),
    choiceInfo: {
      "Ajoneuvoakut (lyijy)":
        "Lyijyakut otetaan vastaan maksutta. Akku tuodaan pystyasennossa ja napat teipattuina. Vuotava akku pakataan tiiviiseen muoviastiaan. Enintään 5 akkua kerralla.",
      "Vaarallinen jäte":
        "Vaarallinen jäte tuodaan alkuperäisessä, suljetussa pakkauksessa ja annetaan henkilökunnalle, ei jätetä lavalle. Eri aineita ei saa sekoittaa keskenään. Kotitalouksilta maksuton enintään 20 kg kerralla.",
      "Sähkölaitteet (SER)":
        "Kaikki pistotulpalliset ja paristokäyttöiset laitteet ovat SER-jätettä. Maksuton. Poista irrotettavat paristot ja akut ja tuo ne erikseen. Jääkaapit ja pakastimet tuodaan pystyasennossa.",
      "Kannettavat akut ja paristot":
        "Teippaa litiumparistojen ja -akkujen navat ennen palautusta. Paristot palautetaan jäteaseman paristolaatikkoon tai kaupan keräyslaatikkoon. Turvonnut tai vaurioitunut akku annetaan henkilökunnalle.",
    },
  },
];

const guideRows: [string, string][] = [
  ["Aerosolipullo, tyhjä", "metalli"],
  ["Aerosolipullo, jossa on vielä ainetta", "vaarallinen jäte"],
  ["Akvaario", "lasi, jos ei silikoneja; muuten sekajäte"],
  ["Alumiinifolio, puhdas", "metalli"],
  ["Astiat, posliini ja keramiikka", "sekajäte tai rakennusjäte isoina erinä"],
  ["Autonrenkaat", "rengasliikkeet; jäteasemalla maksullinen 4 €/kpl"],
  ["Betoni ja tiilet", "rakennus- ja purkujäte, puhdas kiviaines omaan lavaansa"],
  ["Elohopeakuumemittari", "vaarallinen jäte"],
  ["Energiansäästölamppu", "lamput"],
  ["Hehkulamppu", "sekajäte"],
  ["Huonekalut, puu", "puu tai energiajäte"],
  ["Huonekalut, pehmustetut", "energiajäte"],
  ["Ikkunalasi", "rakennusjäte, ei lasinkeräykseen"],
  ["Juomatölkki", "palautus kauppaan pantillisena, muuten metalli"],
  ["Kattohuopa", "rakennus- ja purkujäte"],
  ["Kestovaipat", "tekstiili, jos puhtaita"],
  ["Kipsilevy", "rakennus- ja purkujäte, oma lava"],
  ["Kirjat", "paperi, kovat kannet irrotetaan"],
  ["Kumisaappaat", "sekajäte"],
  ["Kyllästetty puu", "kyllästetty puu, aina erikseen, ei polttoon"],
  ["Lasipurkit ja -pullot", "lasi, kannet metalliin"],
  ["Liuottimet ja tinneri", "vaarallinen jäte"],
  ["Loisteputki", "lamput"],
  ["Maalit, kuivunut", "sekajäte"],
  ["Maalit, nestemäinen", "vaarallinen jäte"],
  ["Matot", "energiajäte, isot matot jäteasemalle"],
  ["Metalliromu", "metalli, maksuton"],
  ["Muovipakkaukset", "muovi, tyhjinä ja huuhdeltuina"],
  ["Oksat ja risut", "puutarhajäte, enintään 10 cm paksut"],
  ["Paristot", "kannettavat akut ja paristot"],
  ["Peili", "sekajäte, isot peilit rakennusjätteeseen"],
  ["Polkupyörä", "metalli"],
  ["Puhelin", "sähkölaitteet (SER)"],
  ["Puutarhaletku", "sekajäte"],
  ["Ruukut, savi", "sekajäte"],
  ["Silikonituubi", "vaarallinen jäte, jos ei kuivunut"],
  ["Styrox", "energiajäte, pakkausstyrox muovinkeräykseen"],
  ["Sohva", "energiajäte, metalliosat erikseen"],
  ["Tekstiilit, ehjät", "tekstiili, kirpputorit"],
  ["Tekstiilit, rikkinäiset", "poistotekstiili, puhtaina ja kuivina"],
  ["Tulitikut", "sekajäte"],
  ["Tuulilasi", "rakennusjäte"],
  ["Uuni ja liesi", "sähkölaitteet (SER)"],
  ["Vaatteet, likaiset tai märät", "sekajäte"],
  ["Vanerit ja lastulevyt", "puu"],
  ["Villa, eriste", "rakennus- ja purkujäte, pakattuna"],
  ["Ylijäämälääkkeet", "apteekki, ei jäteasemalle"],
  ["Öljy, voiteluöljy", "vaarallinen jäte"],
  ["Öljynsuodatin", "vaarallinen jäte"],
];

const stationRules = `JÄTEASEMA KIERTO – ASIAKASOHJE

Osoite ja yhteystiedot
Jäteasema sijaitsee osoitteessa Kiertotie 12. Asiakaspalvelu vastaa arkisin klo 9–15 numerossa 010 123 4567. Kysymykset voi lähettää myös sähköpostitse osoitteeseen asiakaspalvelu@jateasemakierto.example.

Aukioloajat
Maanantai–perjantai klo 7–20.
Lauantai klo 9–15.
Sunnuntaisin jäteasema on suljettu.
Arkipyhinä jäteasema on suljettu. Juhannusaattona ja jouluaattona suljettu. Kesä–elokuussa lauantaisin auki klo 9–17.
Portti suljetaan 15 minuuttia ennen sulkemisaikaa, joten saavu ajoissa.

Asiointi jäteasemalla
Aja ensin vaa'alle ja kerro henkilökunnalle mitä tuot. Lajittele kuorma valmiiksi jo kotona, jolloin purkaminen on nopeaa. Henkilökunta neuvoo oikean lavan. Asemalla on kamera­valvonta. Lapsia ja lemmikkejä ei saa päästää kävelemään lavojen välissä. Lavoille ei saa kiivetä.

Maksut
Maksuttomia jätteitä ovat kotitalouksien sähkölaitteet, paristot, lyijyakut, metalliromu, pahvi, paperi, lasi, muovipakkaukset ja kotitalouksien vaarallinen jäte enintään 20 kg kerralla.
Henkilöautokuorma (enintään 1 m³) sekajätettä, energiajätettä tai rakennusjätettä maksaa 15 €.
Peräkärryllinen (enintään 3 m³) maksaa 35 €.
Pakettiautollinen maksaa 60 €.
Rakennus- ja purkujäte yli 3 m³ punnitaan, hinta 140 €/tonni, vähimmäismaksu 35 €.
Puutarhajäte: henkilöautokuorma 5 €, peräkärry 10 €.
Kyllästetty puu: 160 €/tonni, vähimmäismaksu 10 €.
Renkaat ilman vannetta 4 €/kpl, vanteella 6 €/kpl.
Maksutapoina käyvät pankki- ja luottokortit sekä mobiilimaksu. Käteistä ei oteta vastaan.

Yritysasiakkaat
Yritysten jätteet ovat aina maksullisia, myös sähkölaitteet ja vaarallinen jäte. Yritysasiakkaan tulee esittää siirtoasiakirja vaarallista jätettä tuodessaan. Laskutusasiakkuus haetaan asiakaspalvelusta.

Mitä jäteasemalle ei oteta vastaan
Räjähteet, ilotulitteet, ammukset ja hätäraketit (palauta poliisille tai myyjälle). Lääkkeet (apteekki). Tartuntavaarallinen jäte. Asbestia sisältävä jäte otetaan vastaan vain ennalta sovittuna ja tiiviisti pakattuna. Eläinten raadot. Nestemäinen jäte suurina määrinä.

Ekopisteet
Ekopisteillä kerätään pakkauslasi, metalli, kartonki ja muovipakkaukset. Ekopisteille ei saa jättää muuta jätettä; roskaamisesta voidaan periä 150 € siivousmaksu. Lähin ekopiste löytyy kartalta.

Lajitteluopas A–Ö
${guideRows.map(([item, where]) => `${item}: ${where}.`).join("\n")}

Ohjeita yleisimpiin kysymyksiin
Saako jäteasemalle tuoda naapurin jätteet? Saa, mutta maksuttomat määrät koskevat yhtä kotitaloutta kerrallaan.
Voiko jäteasemalta ottaa tavaraa mukaan? Ei voi. Jäteasemalla on erillinen kierrätyshylly, josta saa ottaa vapaasti.
Mihin vien muuttolaatikot? Pahvi on maksutonta, litistä laatikot ja poista muovit.
Mitä teen vanhalle jääkaapille? Sähkölaitteena maksuton, tuodaan pystyasennossa.
Voinko tuoda puutarhajätettä säkeissä? Voit, mutta säkit tyhjennetään lavalle ja viedään sekajätteeseen.
`;

const sortingGuide = `KOTITALOUKSIEN LAJITTELUOHJE

Biojäte
Biojätteeseen kuuluvat ruoantähteet, hedelmien ja vihannesten kuoret, kahvinporot suodatinpusseineen, teepussit, kananmunankuoret, talouspaperit ja lautasliinat sekä kukat ja huonekasvit multineen. Biojäte pakataan paperipussiin tai biohajoavaan pussiin. Muovipussia ei saa käyttää. Nesteet valutetaan pois ennen lajittelua. Biojätteeseen ei kuulu tuhka, tupakantumpit, vaipat, lemmikkien kuivikkeet eikä pölynimurin pussit, ne ovat sekajätettä.

Muovipakkaukset
Muovinkeräykseen kuuluvat tyhjät ja kuivat kotitalouksien muovipakkaukset: jogurttipurkit, voirasiat, juustopakkaukset, muovipussit ja -kassit, shampoopullot, pesuainepullot sekä leikkeleiden ja lihan pakkaukset. Pakkaukset huuhdellaan tarvittaessa kylmällä vedellä. Sisäkkäin pakkaamista kannattaa välttää. Muovinkeräykseen eivät kuulu muoviset tavarat kuten lelut, ämpärit, puutarhakalusteet tai CD-levyt, ne ovat sekajätettä tai energiajätettä. PVC-muovit ovat sekajätettä.

Kartonki
Kartonkiin kuuluvat maito- ja mehutölkit, muropaketit, munakennot, paperikassit, voimapaperi, pizzalaatikot ja wc-paperirullien hylsyt. Tölkit huuhdellaan, valutetaan ja litistetään. Kartonkiin eivät kuulu likaiset pakkaukset, ne kuuluvat biojätteeseen tai sekajätteeseen. Isot pahvilaatikot viedään litistettynä jäteasemalle tai kartonkikeräykseen paloiteltuina.

Paperi
Paperinkeräykseen kuuluvat sanomalehdet, aikakauslehdet, mainokset, kirjekuoret ikkunoineen, toimistopaperi ja pehmeäkantiset kirjat. Paperinkeräykseen eivät kuulu kartonki, märkä tai likainen paperi, talouspaperi eikä lahjapaperi, jossa on muovia tai foliota.

Lasi
Lasinkeräykseen kuuluvat värilliset ja kirkkaat lasipullot ja -purkit. Kannet ja korkit irrotetaan ja lajitellaan metalliin tai muoviin. Pakkaukset huuhdellaan. Etiketit saavat jäädä. Lasinkeräykseen eivät kuulu ikkunalasi, peililasi, juomalasit, posliini, keramiikka, kristalli eivätkä lamput. Rikkinäiset juomalasit pakataan huolellisesti ja laitetaan sekajätteeseen.

Metalli
Metallinkeräykseen kuuluvat säilyketölkit, metallikannet ja -korkit, alumiinifoliot ja -vuoat, tyhjät aerosolipullot, tyhjät ja kuivat maalipurkit sekä pienet metalliesineet kuten kattilat ja ruokailuvälineet. Paineettomat ja tyhjät pakkaukset vain. Suuret metalliesineet ja polkupyörät viedään jäteasemalle metallilavalle. Metallinkeräykseen eivät kuulu sähkölaitteet, paristot eivätkä kaasupullot.

Tekstiili
Ehjät ja puhtaat vaatteet ja kodintekstiilit kannattaa viedä kirpputorille tai hyväntekeväisyyteen. Rikkinäiset, puhtaat ja kuivat tekstiilit kuuluvat poistotekstiilin keräykseen, joka on jäteasemalla ja osalla ekopisteistä. Poistotekstiili pakataan muovipussiin, ettei se kastu. Märät, homeiset tai öljyiset tekstiilit ovat sekajätettä. Kengät, laukut ja vyöt eivät kuulu poistotekstiiliin.

Sekajäte
Sekajätteeseen kuuluu se, mitä ei voi lajitella muualle: vaipat, tuhka (jäähtynyt), tupakantumpit, pölynimurin pussit, kumi, nahka, posliini, muoviset tavarat ja likaiset pakkaukset. Sekajäte hyödynnetään energiana. Sekajätteeseen ei saa laittaa vaarallisia jätteitä, sähkölaitteita eikä paristoja.

Vaaralliset jätteet kotona
Kotitalouksien vaarallisia jätteitä ovat esimerkiksi maali- ja liuotinjätteet, öljyt ja öljynsuodattimet, akut, torjunta-aineet ja elohopeakuumemittarit. Säilytä vaaralliset jätteet alkuperäispakkauksessa ja lasten ulottumattomissa. Älä kaada nesteitä viemäriin. Kaikki kotitalouksien vaaralliset jätteet otetaan vastaan jäteasemalla maksutta enintään 20 kg kerralla.

Sähkö- ja elektroniikkalaitteet
Sähkölaitteita ovat kaikki laitteet, joissa on johto, paristo tai akku: puhelimet, tietokoneet, kodinkoneet, työkalut, lelut ja valaisimet. Ne voi palauttaa maksutta jäteasemalle tai myymälöihin, jotka myyvät vastaavia laitteita. Pienet laitteet (alle 25 cm) voi palauttaa isoihin elektroniikkaliikkeisiin ostamatta uutta. Poista paristot ennen palautusta.
`;

const recyclingTraining: TrainingMaterial[] = [
  { filename: "jateasema-ohje.md", content_text: stationRules },
  { filename: "lajitteluohje.md", content_text: sortingGuide },
];

const repairInfo = {
  name: "Korjausverkosto Kestä",
  description:
    "Paikallisten korjaamojen ja varaosaliikkeiden verkosto. Auttaa löytämään paikan, jossa rikkinäinen tavara korjataan tai josta saa varaosan.",
};

const repairFields: MultiSelectField[] = [
  {
    id: "field-repair-services",
    name: "Korjauspalvelut",
    typeName: "Korjaamo",
    choices: ["Polkupyörät", "Kodinkoneet", "Vaatteet ja kengät", "Elektroniikka", "Huonekalut"],
    choiceInfo: {
      Polkupyörät:
        "Perushuolto 59 €, sisältää vaihteiden ja jarrujen säädön sekä ketjujen puhdistuksen. Renkaan paikkaus 15 €. Huoltoon pääsee yleensä viikon sisällä, ajanvaraus suositeltava.",
      Kodinkoneet:
        "Korjaamme pesukoneet, astianpesukoneet, kuivausrummut ja liedet. Kotikäynti 49 € (sisältää vianmäärityksen), työ 60 €/h. Jääkaappeja ja pakastimia emme korjaa.",
    },
  },
  {
    id: "field-spare-parts",
    name: "Varaosat",
    typeName: "Varaosaliike",
    choices: ["Pyörän osat", "Kodinkoneiden osat", "Elektroniikan osat"],
    choiceInfo: {},
  },
];

const repairGuide = `KORJAUSVERKOSTO KESTÄ – YLEISET EHDOT

Takuu
Kaikilla verkoston korjaamoilla on korjaustyölle 6 kuukauden takuu. Takuu kattaa saman vian uusiutumisen, mutta ei uusia vikoja eikä käyttäjän aiheuttamia vaurioita. Varaosilla on valmistajan takuu.

Hinta-arvio
Pyydä hinta-arvio ennen korjausta. Arvio on maksuton, jos korjaus tehdään. Jos korjausta ei tehdä, vianmäärityksestä peritään 25 €.

Noutamattomat tavarat
Korjattu tavara on noudettava kolmen kuukauden kuluessa valmistumisilmoituksesta. Sen jälkeen korjaamolla on oikeus myydä tai hävittää tavara.

Maksaminen
Maksu korjauksen valmistuttua kortilla tai MobilePaylla. Kotitalousvähennyksen voi hakea kotona tehdystä kodinkonekorjauksesta.
`;

const repairTraining: TrainingMaterial[] = [
  { filename: "ehdot.md", content_text: repairGuide },
];

const location = (
  id: string,
  name: string,
  typeName: string,
  address: string,
  lat: number,
  lng: number,
  choices: string[]
): FixtureLocation => ({ id, name, typeName, address, lat, lng, choices });

// Around Tampere, so distances between them are realistic.
const recyclingLocations: FixtureLocation[] = [
  location("loc-station", "Jäteasema Kierto", "Jäteasema", "Kiertotie 12, 33100 Tampere", 61.48, 23.8, materials.map((m) => m.name)),
  location("loc-keskusta", "Ekopiste Keskusta", "Ekopiste", "Hämeenkatu 5, 33100 Tampere", 61.4978, 23.761, ["Lasi", "Metalli", "Kartonki", "Muovi"]),
  location("loc-kaleva", "Ekopiste Kaleva", "Ekopiste", "Kalevantie 20, 33500 Tampere", 61.501, 23.792, ["Lasi", "Metalli", "Kartonki", "Muovi", "Poistotekstiili"]),
  location("loc-hervanta", "Ekopiste Hervanta", "Ekopiste", "Insinöörinkatu 40, 33720 Tampere", 61.45, 23.85, ["Lasi", "Metalli", "Kartonki"]),
  location("loc-pispala", "Paristopiste K-Market Pispala", "Paristopiste", "Pispalan valtatie 30, 33250 Tampere", 61.505, 23.71, ["Kannettavat akut ja paristot", "Lamput"]),
];

const repairLocations: FixtureLocation[] = [
  location("rep-ketju", "Pyöräkorjaamo Ketju", "Korjaamo", "Satakunnankatu 10, 33100 Tampere", 61.5, 23.757, ["Polkupyörät"]),
  location("rep-pyorre", "Kodinkonehuolto Pyörre", "Korjaamo", "Tesomankatu 3, 33300 Tampere", 61.5, 23.65, ["Kodinkoneet"]),
  location("rep-neula", "Ompelimo Neula", "Korjaamo", "Hämeenkatu 20, 33200 Tampere", 61.498, 23.765, ["Vaatteet ja kengät"]),
  location("rep-vauhti", "Varaosa Vauhti", "Varaosaliike", "Hervannan valtaväylä 5, 33720 Tampere", 61.452, 23.84, ["Pyörän osat", "Kodinkoneiden osat"]),
];

export const useCases = {
  recycling: {
    useCaseInfo: recyclingInfo,
    multiSelectFields: recyclingFields,
    trainingMaterials: recyclingTraining,
    locations: recyclingLocations,
  },
  repair: {
    useCaseInfo: repairInfo,
    multiSelectFields: repairFields,
    trainingMaterials: repairTraining,
    locations: repairLocations,
  },
} satisfies Record<string, EvalUseCase>;

const distanceMeters = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return Math.round(2 * 6371000 * Math.asin(Math.sqrt(h)));
};

// In-memory counterpart of createUseCaseLocationFinder: same ranking for search,
// great-circle distance for nearest.
export function createFixtureLocationFinder(
  locations: FixtureLocation[],
  userLocation?: { lat: number; lng: number }
): LocationFinder {
  const toChatLocation = ({ choices: _choices, ...rest }: FixtureLocation): ChatLocation => rest;
  return {
    async search(queries) {
      return rankBySearchTerms(locations.map(toChatLocation), searchTerms(queries));
    },
    async nearest(choices) {
      if (!userLocation) return null;
      return locations
        .filter((l) => choices.length === 0 || choices.some((c) => l.choices.includes(c)))
        .map((l) => ({ ...toChatLocation(l), distanceMeters: distanceMeters(userLocation, l) }))
        .sort((a, b) => a.distanceMeters - b.distanceMeters)
        .slice(0, NEAREST_LIMIT);
    },
  };
}

export type EvalUseCaseId = keyof typeof useCases;
