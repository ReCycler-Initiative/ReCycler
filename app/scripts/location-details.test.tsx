import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import LocationDetails from "../src/components/map/location-details";
import { LocaleProvider } from "../src/i18n/locale-provider";
import { Locale } from "../src/i18n/locale-config";

const renderDetails = (
  locale: Locale,
  properties: Record<string, unknown>,
) => renderToStaticMarkup(
  <LocaleProvider initialLocale={locale}>
    <LocationDetails properties={properties} latitude={60} longitude={25} />
  </LocaleProvider>,
);

test("location details localize disclosure controls and structured weekdays", () => {
  const properties = {
    description_fi: "Kohteen kuvaus",
    description_en: "Location description",
    fields: [{
      id: "hours", name: "Hours", field_type: "opening_hours", order: 0,
      value: ["ma|closed", "su|closed"],
    }],
  };
  const english = renderDetails("en", properties);
  assert.match(english, />Show</);
  assert.match(english, />Hide</);
  assert.match(english, />Mon</);
  assert.match(english, />Sun</);
  assert.match(english, />Closed</);
  assert.doesNotMatch(english, /Näytä|Piilota|Suljettu/);

  const finnish = renderDetails("fi", properties);
  assert.match(finnish, />Näytä</);
  assert.match(finnish, />Piilota</);
  assert.match(finnish, />Ma</);
  assert.match(finnish, />Su</);
  assert.match(finnish, />Suljettu</);
});

test("all current opening statuses follow the selected locale", (context) => {
  context.mock.timers.enable({
    apis: ["Date"],
    now: new Date(2027, 0, 4, 10).getTime(),
  });

  for (const [entry, en, fi] of [
    ["ma|09:00|18:00", "Open now", "Auki nyt"],
    ["ma|09:00|10:30", "Closing soon", "Sulkeutuu pian"],
    ["ma|closed", "Closed", "Suljettu"],
  ]) {
    const properties = {
      fields: [{
        id: "hours", name: "Hours", field_type: "opening_hours", order: 0,
        value: [entry],
      }],
    };
    assert.ok(renderDetails("en", properties).includes(`>${en}</div>`));
    assert.ok(renderDetails("fi", properties).includes(`>${fi}</div>`));
  }
});

test("address copying is offered for collection-spot and structured addresses in both locales", () => {
  const collectionSpot = { address: "Testikatu 1", postal_code: "00100", post_office: "Helsinki" };
  const useCaseLocation = {
    fields: [{
      id: "address", name: "Address", field_type: "address", order: 0,
      value: ["Testikatu 2", "00200", "Helsinki"],
    }],
  };
  for (const properties of [collectionSpot, useCaseLocation]) {
    assert.match(renderDetails("fi", properties), />Kopioi osoite</);
    assert.match(renderDetails("en", properties), />Copy address</);
  }
});

test("missing and whitespace-only addresses do not offer a copy button", () => {
  for (const properties of [
    {},
    { address: " ", postal_code: "", post_office: "" },
    { fields: [{
      id: "address", name: "Address", field_type: "address", order: 0,
      value: [" ", "", ""],
    }] },
  ]) {
    assert.doesNotMatch(renderDetails("en", properties), />Copy address</);
  }
  assert.match(renderDetails("en", { address: "Testikatu 1" }), />Copy address</);
});
