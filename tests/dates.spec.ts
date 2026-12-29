import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { scenario } from "./parity";

async function addForm(root: Locator): Promise<void> {
  await root.evaluate((el) => {
    if (!document.getElementById("dates-form")) {
      const form = document.createElement("form");
      form.id = "dates-form";
      el.appendChild(form);
    }
  });
}

async function formEntries(root: Locator): Promise<[string, string][]> {
  return root.evaluate(() => {
    const form = document.getElementById(
      "dates-form",
    ) as HTMLFormElement | null;
    if (!form) return [];
    return Array.from(new FormData(form).entries()).map(
      ([key, value]) => [key, String(value)] as [string, string],
    );
  });
}

async function resetForm(root: Locator): Promise<void> {
  await root.evaluate(() => {
    const form = document.getElementById(
      "dates-form",
    ) as HTMLFormElement | null;
    form?.reset();
  });
}

function input(root: Locator): Locator {
  return root.locator('[data-q-part="input"]').first();
}

function cell(root: Locator, iso: string): Locator {
  return root.locator(`[data-q-part="cell"][data-value="${iso}"]`);
}

async function activePart(page: Page): Promise<string> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    return el?.dataset?.qPart ?? el?.tagName ?? "";
  });
}

async function valueChanges(
  trace: () => Promise<Array<{ name: string; detail: unknown }>>,
): Promise<unknown[]> {
  const entries = await trace();
  return entries
    .filter((entry) => entry.name === "valueChange")
    .map((entry) => entry.detail);
}

const pickerOptions = {
  label: "Date",
  name: "date",
  defaultValue: "2028-02-29",
  min: "2028-01-01",
  max: "2028-12-31",
  locale: "en-US",
  timeZone: "UTC",
};

scenario(
  "DatePicker",
  "shows the leap day, selects a new date and submits its ISO value",
  async ({ root, trace, update }) => {
    await expect(input(root)).toHaveValue("02/29/2028");
    await addForm(root);
    await update({ form: "dates-form" });
    await expect
      .poll(() => formEntries(root))
      .toEqual([["date", "2028-02-29"]]);
    await root.locator('[data-q-part="trigger"]').click();
    await expect(cell(root, "2028-02-29")).toBeVisible();
    await cell(root, "2028-03-01").click();
    await expect(input(root)).toHaveValue("03/01/2028");
    await expect(root.locator('[data-q-part="content"]')).toBeHidden();
    await expect.poll(async () => valueChanges(trace)).toContain("2028-03-01");
    await expect
      .poll(() => formEntries(root))
      .toEqual([["date", "2028-03-01"]]);
  },
  pickerOptions,
);

scenario(
  "DatePicker",
  "validates typed invalid and excluded dates, then accepts a valid typed date",
  async ({ root, page, trace }) => {
    const field = input(root);
    await field.fill("02/30/2028");
    await page.keyboard.press("Tab");
    await expect(root.locator('[data-q-part="error"]')).toBeVisible();
    await expect(root.locator('[data-q-part="error"]')).toHaveText(
      "Enter a valid date.",
    );
    await expect(field).toHaveAttribute("aria-invalid", "true");
    expect(await valueChanges(trace)).toEqual([]);
    await field.fill("02/14/2028");
    await page.keyboard.press("Tab");
    await expect(root.locator('[data-q-part="error"]')).toHaveText(
      "That date is unavailable.",
    );
    await field.fill("03/02/2028");
    await page.keyboard.press("Enter");
    await expect.poll(async () => valueChanges(trace)).toContain("2028-03-02");
    await expect(field).toHaveValue("03/02/2028");
    await expect(root.locator('[data-q-part="error"]')).toBeHidden();
  },
  { ...pickerOptions, excludeDates: ["2028-02-14"] },
);

scenario(
  "DatePicker",
  "traverses across the month boundary by keyboard and Escape returns focus",
  async ({ root, page, trace }) => {
    await root.locator('[data-q-part="trigger"]').click();
    await expect(cell(root, "2028-01-30")).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(cell(root, "2028-01-31")).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(cell(root, "2028-02-01")).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(cell(root, "2028-01-31")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect.poll(async () => valueChanges(trace)).toContain("2028-01-31");
    await expect(input(root)).toHaveValue("01/31/2028");
    await root.locator('[data-q-part="trigger"]').click();
    await expect(root.locator('[data-q-part="content"]')).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(root.locator('[data-q-part="content"]')).toBeHidden();
    // Opened from the trigger, with focus in the grid: Escape returns
    // focus to the trigger (Zag's native restoration), not the input.
    // Escape pressed from the text input itself keeps focus there.
    await expect.poll(() => activePart(page)).toBe("trigger");
  },
  { ...pickerOptions, defaultValue: "2028-01-30" },
);

scenario(
  "DatePicker",
  "normalizes a reversed range, submits both ISO dates and selects a new range",
  async ({ root, trace, update }) => {
    const inputs = root.locator('[data-q-part="input"]');
    await expect(inputs.nth(0)).toHaveValue("03/02/2028");
    await expect(inputs.nth(1)).toHaveValue("03/10/2028");
    await addForm(root);
    await update({ form: "dates-form" });
    await expect
      .poll(() => formEntries(root))
      .toEqual([
        ["trip", "2028-03-02"],
        ["trip", "2028-03-10"],
      ]);
    await root.locator('[data-q-part="trigger"]').click();
    await cell(root, "2028-03-05").click();
    await expect
      .poll(async () => valueChanges(trace))
      .toContainEqual(["2028-03-05"]);
    await expect(root.locator('[data-q-part="content"]')).toBeVisible();
    await cell(root, "2028-03-08").click();
    await expect
      .poll(async () => valueChanges(trace))
      .toContainEqual(["2028-03-05", "2028-03-08"]);
    await expect(inputs.nth(0)).toHaveValue("03/05/2028");
    await expect(inputs.nth(1)).toHaveValue("03/08/2028");
  },
  {
    label: "Trip",
    name: "trip",
    selectionMode: "range",
    defaultValue: ["2028-03-10", "2028-03-02"],
    min: "2028-01-01",
    max: "2028-12-31",
    locale: "en-US",
    timeZone: "UTC",
  },
);

scenario(
  "DatePicker",
  "blocks excluded and out-of-bounds dates and clears the value",
  async ({ root, trace }) => {
    await root.locator('[data-q-part="trigger"]').click();
    await expect(root.locator('[data-q-part="next"]')).toBeDisabled();
    await expect(cell(root, "2028-02-14")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    // aria-disabled cells are not Playwright-actionable; force the click so
    // the Zag selectable guard (not Playwright) is what blocks selection.
    await cell(root, "2028-02-14").click({ force: true });
    expect(await valueChanges(trace)).toEqual([]);
    await root.locator('[data-q-part="clear"]').click();
    await expect(input(root)).toHaveValue("");
    await expect.poll(async () => valueChanges(trace)).toContain("");
  },
  {
    ...pickerOptions,
    min: "2028-02-01",
    max: "2028-02-29",
    excludeDates: ["2028-02-14"],
  },
);

scenario(
  "DatePicker",
  "keeps the calendar date across locales and time zones",
  async ({ root, update }) => {
    const field = input(root);
    await expect(field).toHaveValue("29/02/2028");
    await update({ timeZone: "America/New_York" });
    await expect(field).toHaveValue("29/02/2028");
    await update({ locale: "en-US" });
    await expect(field).toHaveValue("02/29/2028");
    await root.locator('[data-q-part="trigger"]').click();
    await expect(root.locator('[data-q-part="weekday"]').first()).toHaveText(
      "Sun",
    );
  },
  { ...pickerOptions, locale: "en-GB", timeZone: "Pacific/Auckland" },
);

scenario(
  "DatePicker",
  "restores the default ISO date on form reset",
  async ({ root, update }) => {
    await addForm(root);
    await update({ form: "dates-form" });
    await root.locator('[data-q-part="trigger"]').click();
    await cell(root, "2028-03-01").click();
    await expect
      .poll(() => formEntries(root))
      .toEqual([["date", "2028-03-01"]]);
    await resetForm(root);
    await expect(input(root)).toHaveValue("02/29/2028");
    await expect
      .poll(() => formEntries(root))
      .toEqual([["date", "2028-02-29"]]);
  },
  pickerOptions,
);

scenario(
  "DatePicker",
  "drops an invalid external date and recovers with a valid one",
  async ({ root, update }) => {
    await update({ value: "2027-02-29" });
    await expect(input(root)).toHaveValue("");
    await update({ defaultValue: "2028-02-29", value: "2028-02-29" });
    await expect(input(root)).toHaveValue("02/29/2028");
  },
  pickerOptions,
);

scenario(
  "Calendar",
  "selects the leap day inline and submits its ISO value",
  async ({ root, trace, update }) => {
    await expect(root.locator('[data-q-part="trigger"]')).toHaveCount(0);
    await expect(root.locator('[data-q-part="view-trigger"]')).toHaveText(
      "January 2028",
    );
    await addForm(root);
    await update({ form: "dates-form" });
    await root.locator('[data-q-part="next"]').click();
    await expect(root.locator('[data-q-part="view-trigger"]')).toHaveText(
      "February 2028",
    );
    await cell(root, "2028-02-29").click();
    await expect.poll(async () => valueChanges(trace)).toContain("2028-02-29");
    await expect(
      root.locator('[data-q-part="cell-wrap"][data-value="2028-02-29"]'),
    ).toHaveAttribute("aria-selected", "true");
    await expect
      .poll(() => formEntries(root))
      .toEqual([["calendar-date", "2028-02-29"]]);
  },
  {
    label: "Choose date",
    name: "calendar-date",
    defaultValue: "2028-01-15",
    min: "2028-01-01",
    max: "2028-12-31",
    locale: "en-US",
    timeZone: "UTC",
  },
);

scenario(
  "Calendar",
  "moves the focused cell and visible month on an external value change",
  async ({ root, page, update }) => {
    await cell(root, "2028-01-20").click();
    await page.keyboard.press("ArrowRight");
    await expect(cell(root, "2028-01-21")).toBeFocused();
    await update({ value: "2028-03-15" });
    await expect(cell(root, "2028-03-15")).toBeFocused();
    await expect(root.locator('[data-q-part="view-trigger"]')).toHaveText(
      "March 2028",
    );
    await expect(
      root.locator('[data-q-part="cell-wrap"][data-value="2028-03-15"]'),
    ).toHaveAttribute("aria-selected", "true");
  },
  {
    label: "Choose date",
    name: "calendar-date",
    defaultValue: "2028-01-15",
    min: "2028-01-01",
    max: "2028-12-31",
    locale: "en-US",
    timeZone: "UTC",
  },
);

scenario(
  "Calendar",
  "validates range bounds and keeps an incomplete range unsubmitted as a pair",
  async ({ root, trace }) => {
    await cell(root, "2028-03-05").click();
    await expect
      .poll(async () => valueChanges(trace))
      .toContainEqual(["2028-03-05"]);
    await cell(root, "2028-03-08").click();
    await expect
      .poll(async () => valueChanges(trace))
      .toContainEqual(["2028-03-05", "2028-03-08"]);
    await expect(
      root.locator('[data-q-part="cell-wrap"][data-value="2028-03-05"]'),
    ).toHaveAttribute("aria-selected", "true");
  },
  {
    label: "Choose dates",
    name: "dates",
    selectionMode: "range",
    defaultValue: ["2028-03-02", "2028-03-10"],
    min: "2028-03-01",
    max: "2028-03-31",
    locale: "en-US",
    timeZone: "UTC",
  },
);
