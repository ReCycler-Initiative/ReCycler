import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import LocationDetails from "../src/components/map/location-details";
import { LocaleProvider } from "../src/i18n/locale-provider";
import { Locale } from "../src/i18n/locale-config";

const renderDetails = (
  locale: Locale,
  properties: Record<string, unknown>,
) => renderToStaticMarkup(createElement(
  LocaleProvider,
  { initialLocale: locale },
  createElement(LocationDetails, { properties, latitude: 60, longitude: 25 }),
));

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
