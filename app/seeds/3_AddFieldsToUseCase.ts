import { Knex } from "knex";

const USE_CASE_ID = "88dca1e6-b1f4-4151-ae9d-9c59eb6cb04f";

export async function seed(knex: Knex): Promise<void> {
  await knex("recycler.fields").where({ use_case_id: USE_CASE_ID }).delete();

  // Fields belong to an object (location type); reuse the existing one or create a default.
  let object = await knex("recycler.objects")
    .where({ use_case_id: USE_CASE_ID })
    .first("id");
  if (!object) {
    [object] = await knex("recycler.objects")
      .insert({ name: "Default Object", use_case_id: USE_CASE_ID })
      .returning("id");
  }
  const OBJECT_ID = object.id;

  await knex("recycler.fields").insert([
    {
      id: knex.raw("uuid_generate_v4()"),
      use_case_id: USE_CASE_ID,
      object_id: OBJECT_ID,
      name: "Materiaalit",
      field_type: "multi_select",
      options: JSON.stringify({
        choices: [
          "Ajoneuvoakut",
          "Biojäte",
          "Energiajäte",
          "Kannettavat akut ja paristot",
          "Kartonkipakkaukset",
          "Kyllästetty puu",
          "Lamput",
          "Lasipakkaukset",
          "Metalli",
          "Suurikokoinen sekajäte",
          "Muovipakkaukset",
          "Aaltopahvi",
          "Paperi",
          "Poistotekstiili",
          "Puu",
          "Puutarhajäte",
          "Rakennus- ja purkujäte",
          "Sähkölaitteet (SER)",
          "Sekajäte",
          "Vaatekeräys",
          "Vaarallinen jäte",
        ],
        choiceColors: {
          "Ajoneuvoakut": "#d9001e",
          "Biojäte": "#139339",
          "Energiajäte": "#000000",
          "Kannettavat akut ja paristot": "#d9001e",
          "Kartonkipakkaukset": "#176eb1",
          "Kyllästetty puu": "#d9001e",
          "Lamput": "#d9001e",
          "Lasipakkaukset": "#21a07b",
          "Metalli": "#485b66",
          "Suurikokoinen sekajäte": "#000000",
          "Muovipakkaukset": "#820f71",
          "Aaltopahvi": "#176eb1",
          "Paperi": "#176eb1",
          "Poistotekstiili": "#6b9030",
          "Puu": "#d9001e",
          "Puutarhajäte": "#139339",
          "Rakennus- ja purkujäte": "#0c3a6f",
          "Sähkölaitteet (SER)": "#d9001e",
          "Sekajäte": "#000000",
          "Vaatekeräys": "#6b9030",
          "Vaarallinen jäte": "#d9001e",
        },
      }),
      required: true,
      order: 1,
      created_at: knex.fn.now(),
    },
    {
      id: knex.raw("uuid_generate_v4()"),
      use_case_id: USE_CASE_ID,
      object_id: OBJECT_ID,
      name: "Aukioloajat",
      field_type: "text_input",
      options: JSON.stringify({
        placeholder: "esim. Ma–Pe 8–20, La 9–16",
        helpText: "Kirjoita aukioloajat vapaana tekstinä.",
      }),
      required: false,
      order: 2,
      created_at: knex.fn.now(),
    },
    {
      id: knex.raw("uuid_generate_v4()"),
      use_case_id: USE_CASE_ID,
      object_id: OBJECT_ID,
      name: "Lisätiedot",
      field_type: "text_input",
      options: JSON.stringify({
        placeholder: "esim. Maksullinen palvelu, vaatii rekisteröitymisen",
      }),
      required: false,
      order: 3,
      created_at: knex.fn.now(),
    },
  ]);
}
