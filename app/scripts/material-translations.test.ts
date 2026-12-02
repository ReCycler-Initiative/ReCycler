import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getLocalizedMaterialName,
  localizeMaterialNameCandidate,
  localizeMaterials,
  materialNameMatches,
} from "../src/lib/material-translations";

const renamedCategories = [
  {
    code: 104,
    fi: "Aaltopahvi",
    en: "Corrugated cardboard",
    aliases: ["Pahvi", "Cardboard", "Isot pahvipakkaukset", "Large cardboard packaging"],
  },
  {
    code: 105,
    fi: "Kartonkipakkaukset",
    en: "Carton packaging",
    aliases: ["Kartonki", "Carton", "Cardboard packaging"],
  },
  {
    code: 107,
    fi: "Lasipakkaukset",
    en: "Glass packaging",
    aliases: ["Lasi", "Glass"],
  },
  {
    code: 111,
    fi: "Muovipakkaukset",
    en: "Plastic packaging",
    aliases: ["Muovi", "Plastic"],
  },
  {
    code: 113,
    fi: "Vaatekeräys",
    en: "Clothing collection",
    aliases: ["Tekstiili", "Textile", "Textiles"],
  },
  {
    code: 114,
    fi: "Suurikokoinen sekajäte",
    en: "Bulky mixed waste",
    aliases: ["Muu jäte", "Other waste"],
  },
  {
    code: 115,
    fi: "Ajoneuvoakut",
    en: "Vehicle batteries",
    aliases: ["Ajoneuvoakut (lyijy)", "Vehicle batteries (lead-acid)"],
  },
];

test("renamed categories are localized by code without changing material identifiers", () => {
  const materials = renamedCategories.map(({ code, aliases }) => ({
    code,
    name: aliases[0],
    id: `material-${code}`,
  }));
  for (const locale of ["fi", "en"] as const) {
    const localized = localizeMaterials(materials, locale);
    assert.deepEqual(
      localized,
      renamedCategories.map((category) => ({
        code: category.code,
        name: category[locale],
        id: `material-${category.code}`,
      }))
    );
  }
  assert.equal(materials[0].name, "Pahvi");
});

test("saved legacy choices and renamed categories work in both languages", () => {
  for (const category of renamedCategories) {
    for (const candidate of [category.fi, category.en, ...category.aliases]) {
      const normalizedVariant = `  ${candidate.toUpperCase()}  `;
      for (const locale of ["fi", "en"] as const) {
        assert.equal(
          localizeMaterialNameCandidate(normalizedVariant, locale),
          category[locale]
        );
      }
      assert.equal(
        materialNameMatches(
          { code: category.code, name: category.en },
          normalizedVariant
        ),
        true
      );
    }
  }
});

test("renamed aliases do not match other categories or replace material descriptions", () => {
  assert.equal(
    materialNameMatches({ code: 105, name: "Kartonkipakkaukset" }, "Muovi"),
    false
  );
  assert.equal(
    materialNameMatches({ code: 105, name: "Kartonkipakkaukset" }, "Pahvi"),
    false
  );
  assert.equal(
    materialNameMatches({ code: 104, name: "Aaltopahvi" }, "Cardboard packaging"),
    false
  );
  for (const category of renamedCategories) {
    for (const other of renamedCategories.filter((item) => item.code !== category.code)) {
      for (const candidate of [other.fi, other.en, ...other.aliases]) {
        assert.equal(materialNameMatches({ code: category.code, name: category.fi }, candidate), false);
      }
    }
  }
  assert.equal(
    materialNameMatches({ code: 113, name: "Vaatekeräys" }, "Poistotekstiili"),
    false
  );
  assert.equal(localizeMaterialNameCandidate("Poistotekstiili", "en"), "Discarded textile");
  assert.equal(localizeMaterialNameCandidate("Sekajäte", "en"), "Mixed waste");
  assert.equal(localizeMaterialNameCandidate("Kannettavat akut ja paristot", "en"), "Portable batteries");
  assert.equal(localizeMaterialNameCandidate("PVC plastic", "fi"), "PVC plastic");
  assert.equal(localizeMaterialNameCandidate("Ikkunalasi", "en"), "Ikkunalasi");
  assert.equal(
    getLocalizedMaterialName({ code: 999, name: "Custom category" }, "en"),
    "Custom category"
  );
});
