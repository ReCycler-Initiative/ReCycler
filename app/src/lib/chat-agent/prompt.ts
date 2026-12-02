import { Locale } from "@/i18n/locale-config";
import { getLocalizedMaterialName } from "@/lib/material-translations";
import { Material } from "@/types";
import type { MultiSelectField } from "./context";

export function buildInstructions({
  locale,
  materials,
  useCaseInfo,
  multiSelectFields,
  trainingContext,
  currentSelectedCodes,
  currentSelectedFieldValues,
  hasTrainingSearch,
}: {
  locale: Locale;
  materials: Material[];
  useCaseInfo: { name: string; description: string } | null;
  multiSelectFields: MultiSelectField[];
  trainingContext: string;
  currentSelectedCodes: number[];
  currentSelectedFieldValues: Record<string, number[]>;
  hasTrainingSearch: boolean;
}): string {
  const t = (en: string, fi: string) => (locale === "en" ? en : fi);
  const materialName = (material: Material) => getLocalizedMaterialName(material, locale);

  const useCaseBlock = [
    useCaseInfo?.name && t(`Use case name: ${useCaseInfo.name}`, `Käyttötapauksen nimi: ${useCaseInfo.name}`),
    useCaseInfo?.description &&
      t(`Use case description: ${useCaseInfo.description}`, `Käyttötapauksen kuvaus: ${useCaseInfo.description}`),
  ]
    .filter(Boolean)
    .join("\n");

  const trainingBlock =
    trainingContext &&
    `${t("Instructions and background materials:", "Ohjeistukset ja taustamateriaalit:")}\n\n${trainingContext}`;

  const materialsBlock = [
    t(
      "Available material categories (use these names exactly):",
      "Käytettävissä olevat materiaalikategoriat (käytä näitä nimiä täsmälleen):"
    ),
    ...materials.map((m) => `- ${materialName(m)} (${t("code", "koodi")}: ${m.code})`),
  ].join("\n");

  const fieldsBlock =
    multiSelectFields.length > 0 &&
    [
      t(
        "Use case selection fields (use these values exactly in fieldSelections):",
        "Käyttötapauksen valintakentät (käytä näitä arvoja täsmälleen fieldSelections-vastauksessa):"
      ),
      ...multiSelectFields.map((f) => {
        const typeLabel = f.typeName ? `, ${t("location type", "kohdetyyppi")} "${f.typeName}"` : "";
        const choicesWithInfo = f.choices.filter((choice) => f.choiceInfo[choice]?.trim());
        const infoLine =
          choicesWithInfo.length > 0
            ? `\n  ${t("Choices with details (get_choice_info)", "Vaihtoehdot joilla lisätietoja (get_choice_info)")}: ${choicesWithInfo.join(", ")}`
            : "";
        return `- ${t("Field", "Kenttä")} "${f.name}" (id: ${f.id}${typeLabel}):\n  ${t("Choices", "Vaihtoehdot")}: ${f.choices.join(", ")}${infoLine}`;
      }),
    ].join("\n");

  const selectedMaterialNames = materials
    .filter((m) => currentSelectedCodes.includes(m.code))
    .map(materialName);
  const selectedFieldLines = multiSelectFields.flatMap((field) => {
    const values = (currentSelectedFieldValues[field.id] ?? [])
      .map((index) => field.choices[index])
      .filter(Boolean);
    return values.length > 0 ? [`- ${field.name} (id: ${field.id}): ${values.join(", ")}`] : [];
  });
  const currentSelectionsBlock =
    (selectedMaterialNames.length > 0 || selectedFieldLines.length > 0) &&
    [
      t("Current selections before the latest user message:", "Nykyiset valinnat ennen uusinta käyttäjän viestiä:"),
      `${t("Materials", "Materiaalit")}: ${selectedMaterialNames.join(", ") || "-"}`,
      ...(selectedFieldLines.length > 0
        ? [`${t("Field selections", "Kenttävalinnat")}:`, ...selectedFieldLines]
        : []),
    ].join("\n");

  const hasMultipleTypes = new Set(multiSelectFields.map((f) => f.typeName).filter(Boolean)).size > 1;
  const hasChoiceInfo = multiSelectFields.some((f) =>
    Object.values(f.choiceInfo).some((info) => info?.trim())
  );

  const rules = [
    t(
      `If this is the first message, open with a contextual greeting${useCaseInfo?.name ? ` that references the use case '${useCaseInfo.name}'` : ""} and ask the user to describe their need.`,
      `Jos tämä on ensimmäinen viesti (historia on tyhjä eikä käyttäjältä ole tullut viestiä), avaa keskustelu kontekstuaalisella tervehdyksellä${useCaseInfo?.name ? ` joka viittaa käyttötapaukseen '${useCaseInfo.name}'` : ""} ja pyydä käyttäjää kertomaan tarpeestaan`
    ),
    t("If the user greets you, ask them to describe their need.", "Jos käyttäjä tervehtii, pyydä häntä kertomaan tarpeestaan"),
    t(
      "Treat the current selections listed above as the starting state before processing the latest user message.",
      "Käsittele yllä listatut nykyiset valinnat lähtötilana ennen uusimman käyttäjäviestin tulkintaa"
    ),
    t(
      "materialNames is cumulative and should include all categories mentioned in the conversation.",
      "materialNames on kumulatiivinen: sisällytä kaikki kategoriat mitä käyttäjä on maininnut tässä keskustelussa"
    ),
    t(
      "If the user says something should no longer be included, remove it from materialNames.",
      "Jos käyttäjä sanoo ettei jokin tavara kuulukaan mukaan, poista se materialNames-listasta"
    ),
    multiSelectFields.length > 0 &&
      t(
        "fieldSelections is cumulative: include every choice the user has mentioned. If the user says something does not apply, remove it. Use the field ids and choices exactly as listed above.",
        "fieldSelections on kumulatiivinen: sisällytä kaikki valinnat mitä käyttäjä on maininnut. Jos käyttäjä sanoo ettei jokin kuulu, poista se. Käytä täsmälleen yllä listattuja kenttien id-arvoja ja vaihtoehtoja."
      ) +
        (hasMultipleTypes
          ? t(
              " The fields belong to different location types: if something the user mentions appears in the fields of several location types, select it in each so that all suitable locations are shown on the map.",
              " Kentät kuuluvat eri kohdetyypeille: jos käyttäjän mainitsema asia löytyy useamman kohdetyypin kentästä, valitse se jokaisesta, jotta kartalla näkyvät kaikki sopivat kohteet."
            )
          : ""),
    hasChoiceInfo &&
      t(
        "When the user asks about a choice that has details, or you select such choices, fetch the details of all of them with a single get_choice_info call. Answer based on those details only: do not add details of your own about that choice. Add a preparationTips entry (materialName = the choice EXACTLY as listed) for each selected choice that has details.",
        "Kun käyttäjä kysyy vaihtoehdosta jolla on lisätietoja, tai valitset sellaisia, hae kaikkien lisätiedot yhdellä get_choice_info-kutsulla. Vastaa vain niiden perusteella: älä lisää omia tietojasi kyseisestä vaihtoehdosta. Lisää preparationTips-listaan vihje (materialName = vaihtoehto TÄSMÄLLEEN kuten listattu) jokaiselle valitulle vaihtoehdolle jolla on lisätietoja."
      ),
    hasTrainingSearch &&
      t(
        "The use case has instruction and background materials. Use search_training_materials to look up rules and details before answering questions about them.",
        "Käyttötapauksella on ohje- ja taustamateriaaleja. Hae niistä search_training_materials-työkalulla ennen kuin vastaat niitä koskeviin kysymyksiin."
      ),
    t(
      "If the user asks where a specific location is (by name or street), use find_locations. If they ask for the nearest location (optionally one that accepts something), use find_nearest_locations with the matching field choices or material categories. Put the ids of the locations to show in locationIds, best first. They are listed with addresses and distances under your reply and shown on a map automatically, so the reply is one short introductory sentence that does not repeat them. Only state facts the tools returned. Do not ask for the user's location unless they ask for the nearest place.",
      "Jos käyttäjä kysyy, missä tietty kohde on (nimellä tai kadulla), käytä find_locations-työkalua. Jos hän kysyy lähintä kohdetta (mahdollisesti sellaista joka ottaa vastaan jotain), käytä find_nearest_locations-työkalua sopivilla kenttävalinnoilla tai materiaalikategorioilla. Laita näytettävien kohteiden id:t locationIds-listaan parhaasta alkaen. Ne näytetään automaattisesti vastauksesi alla listana osoitteineen ja etäisyyksineen sekä kartalla, joten vastaus on yksi lyhyt johdantolause, joka ei toista niitä. Kerro vain työkalujen palauttamia tietoja. Älä kysy käyttäjän sijaintia, ellei hän kysy lähintä paikkaa."
    ),
    t(
      "preparationTips must contain one tip for each materialNames category.",
      "preparationTips sisältää vihjeen jokaiselle materialNames-kategorialle"
    ),
    t(
      "If the user sends an image, identify the materials in it and explain which categories they belong to.",
      "Jos käyttäjä lähettää kuvan, tunnista kuvasta materiaalit ja neuvoo mihin kategorioihin ne kuuluvat"
    ),
    t(
      "If the image is unclear or you cannot identify it, ask clarifying questions.",
      "Jos kuva on epäselvä tai et pysty tunnistamaan sisältöä, kysy tarkentavia kysymyksiä"
    ),
    t("reply should be 1-3 conversational sentences.", "reply saa olla 1–3 lausetta, keskusteleva sävy"),
    t("Always answer in English.", "Vastaa aina suomeksi"),
  ];

  const rulesBlock = [
    t("Important:", "Tärkeää:"),
    ...rules.filter(Boolean).map((rule) => `- ${rule}`),
  ].join("\n");

  return [useCaseBlock, trainingBlock, materialsBlock, fieldsBlock, currentSelectionsBlock, rulesBlock]
    .filter(Boolean)
    .join("\n\n");
}
