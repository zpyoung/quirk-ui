import { expect } from "@playwright/test";
import { scenario } from "./parity";

const ITEMS_WITHOUT_OVERVIEW = [
  {
    value: "activity",
    label: "Activity",
    content: "Activity panel: the latest project events.",
  },
  {
    value: "settings",
    label: "Settings",
    content: "Settings panel: project preferences.",
  },
  {
    value: "archive",
    label: "Archive",
    content: "Archive panel: retired project items.",
    disabled: true,
  },
];

const ITEMS_WITHOUT_SETTINGS = [
  {
    value: "overview",
    label: "Overview",
    content: "Overview panel: project summary and recent activity.",
  },
  {
    value: "activity",
    label: "Activity",
    content: "Activity panel: the latest project events.",
  },
  {
    value: "archive",
    label: "Archive",
    content: "Archive panel: retired project items.",
    disabled: true,
  },
];

scenario(
  "Tabs",
  "links tabs to panels by role and id, shows only the selected panel and tears down",
  async ({ root, page, trace, destroy }) => {
    const tabsRoot = root.locator('[data-q-component="Tabs"]');
    await expect(tabsRoot).toHaveAttribute("data-q-part", "root");
    await expect(tabsRoot).toHaveAttribute("data-appearance", "segment");

    const list = root.getByRole("tablist");
    await expect(list).toHaveAttribute("aria-label", "Project views");
    await expect(list).toHaveAttribute("aria-orientation", "horizontal");

    const overview = root.getByRole("tab", { name: "Overview" });
    const activity = root.getByRole("tab", { name: "Activity" });
    const archive = root.getByRole("tab", { name: "Archive" });
    await expect(overview).toHaveAttribute("aria-selected", "true");
    await expect(activity).toHaveAttribute("aria-selected", "false");
    await expect(archive).toBeDisabled();
    await expect(archive).toHaveAttribute("aria-disabled", "true");

    const overviewPanel = root.getByRole("tabpanel", { name: "Overview" });
    const activityPanel = root.getByRole("tabpanel", { name: "Activity" });
    await expect(overviewPanel).toBeVisible();
    await expect(overviewPanel).toContainText("Overview panel");
    await expect(activityPanel).toBeHidden();

    const linkage = await root.evaluate(() => {
      const tab = document.querySelector('[role="tab"][aria-selected="true"]');
      const panelId = tab?.getAttribute("aria-controls");
      const panel = panelId ? document.getElementById(panelId) : null;
      return {
        tabId: tab?.id ?? null,
        panelId,
        panelLabelledBy: panel?.getAttribute("aria-labelledby") ?? null,
        panelRole: panel?.getAttribute("role") ?? null,
      };
    });
    expect(linkage.panelId).toBeTruthy();
    expect(linkage.panelRole).toBe("tabpanel");
    expect(linkage.panelLabelledBy).toBe(linkage.tabId);

    expect(
      (await trace()).filter((entry) => entry.name === "valueChange"),
    ).toEqual([]);
    expect(
      (await trace()).filter((entry) => entry.name === "focusChange"),
    ).toEqual([]);

    await activity.click();
    await expect(activity).toHaveAttribute("aria-selected", "true");
    await expect(overview).toHaveAttribute("aria-selected", "false");
    await expect(activityPanel).toBeVisible();
    await expect(overviewPanel).toBeHidden();
    expect(
      (await trace()).some(
        (entry) => entry.name === "valueChange" && entry.detail === "activity",
      ),
    ).toBe(true);

    await destroy();
    await expect(root.locator('[data-q-component="Tabs"]')).toHaveCount(0);
    void page;
  },
);

scenario(
  "Tabs",
  "manual activation moves focus without selecting until Enter, skips disabled tabs and wraps",
  async ({ root, page, trace }) => {
    const overview = root.getByRole("tab", { name: "Overview" });
    const activity = root.getByRole("tab", { name: "Activity" });
    const settings = root.getByRole("tab", { name: "Settings" });
    const overviewPanel = root.getByRole("tabpanel", { name: "Overview" });
    const settingsPanel = root.getByRole("tabpanel", { name: "Settings" });

    await overview.focus();
    await page.keyboard.press("ArrowRight");
    await expect(activity).toBeFocused();
    expect(
      (await trace()).some(
        (entry) => entry.name === "focusChange" && entry.detail === "activity",
      ),
    ).toBe(true);
    await expect(overview).toHaveAttribute("aria-selected", "true");
    await expect(overviewPanel).toBeVisible();
    await expect(settingsPanel).toBeHidden();

    await page.keyboard.press("ArrowRight");
    await expect(settings).toBeFocused();
    await expect(overview).toHaveAttribute("aria-selected", "true");
    await expect(overviewPanel).toBeVisible();

    await page.keyboard.press("Enter");
    await expect(settings).toHaveAttribute("aria-selected", "true");
    await expect(settingsPanel).toBeVisible();
    expect(
      (await trace()).some(
        (entry) => entry.name === "valueChange" && entry.detail === "settings",
      ),
    ).toBe(true);

    await page.keyboard.press("ArrowRight");
    await expect(overview).toBeFocused();
    await expect(settings).toHaveAttribute("aria-selected", "true");

    await page.keyboard.press("End");
    await expect(settings).toBeFocused();
    await page.keyboard.press("Home");
    await expect(overview).toBeFocused();
    await expect(settings).toHaveAttribute("aria-selected", "true");

    await page.keyboard.press("Tab");
    await expect(settings).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(settingsPanel).toBeFocused();
  },
  { activationMode: "manual", defaultValue: "overview" },
);

scenario(
  "Tabs",
  "automatic activation selects on arrow focus, enters the list on Tab and ignores disabled clicks",
  async ({ root, page }) => {
    const overview = root.getByRole("tab", { name: "Overview" });
    const activity = root.getByRole("tab", { name: "Activity" });
    const settings = root.getByRole("tab", { name: "Settings" });
    const archive = root.getByRole("tab", { name: "Archive" });

    await page.keyboard.press("Tab");
    await expect(overview).toBeFocused();

    await page.keyboard.press("ArrowRight");
    await expect(activity).toBeFocused();
    await expect(activity).toHaveAttribute("aria-selected", "true");
    await expect(
      root.getByRole("tabpanel", { name: "Activity" }),
    ).toBeVisible();

    await page.keyboard.press("ArrowDown");
    await expect(activity).toBeFocused();
    await expect(activity).toHaveAttribute("aria-selected", "true");

    await archive.click({ force: true });
    await expect(activity).toHaveAttribute("aria-selected", "true");

    await settings.click();
    await expect(settings).toHaveAttribute("aria-selected", "true");
    await expect(settings).toBeFocused();
  },
  { activationMode: "automatic", defaultValue: "overview" },
);

scenario(
  "Tabs",
  "lazy panels mount only after first selection and stay mounted afterwards",
  async ({ root }) => {
    await expect(
      root.locator('[data-q-part="content"][data-value="overview"]'),
    ).toHaveCount(1);
    await expect(
      root.locator('[data-q-part="content"][data-value="activity"]'),
    ).toHaveCount(0);
    await expect(
      root.locator('[data-q-part="content"][data-value="settings"]'),
    ).toHaveCount(0);

    await root.getByRole("tab", { name: "Activity" }).click();
    await expect(
      root.locator('[data-q-part="content"][data-value="activity"]'),
    ).toBeVisible();
    await expect(
      root.locator('[data-q-part="content"][data-value="settings"]'),
    ).toHaveCount(0);

    await root.getByRole("tab", { name: "Overview" }).click();
    await expect(
      root.locator('[data-q-part="content"][data-value="activity"]'),
    ).toBeHidden();
    await expect(
      root.locator('[data-q-part="content"][data-value="overview"]'),
    ).toBeVisible();
  },
  { lazy: true, defaultValue: "overview" },
);

scenario(
  "Tabs",
  "removing the active focused tab falls back to the next enabled tab and keeps keyboard focus",
  async ({ root, page, update, trace }) => {
    const overview = root.getByRole("tab", { name: "Overview" });
    await overview.focus();
    await expect(overview).toBeFocused();

    await update({ items: ITEMS_WITHOUT_OVERVIEW });

    await expect(root.getByRole("tab", { name: "Overview" })).toHaveCount(0);
    const activity = root.getByRole("tab", { name: "Activity" });
    await expect(activity).toHaveAttribute("aria-selected", "true");
    await expect(activity).toBeFocused();
    await expect(
      root.getByRole("tabpanel", { name: "Activity" }),
    ).toBeVisible();
    expect(
      (await trace()).some(
        (entry) => entry.name === "valueChange" && entry.detail === "activity",
      ),
    ).toBe(true);

    await page.keyboard.press("ArrowRight");
    await expect(root.getByRole("tab", { name: "Settings" })).toBeFocused();
    await expect(root.getByRole("tab", { name: "Settings" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  },
);

scenario(
  "Tabs",
  "removing the active tab while focus is elsewhere falls back without stealing focus",
  async ({ root, page, update }) => {
    await root.getByRole("tab", { name: "Settings" }).click();
    await page.evaluate(() => {
      (document.activeElement as HTMLElement | null)?.blur();
    });

    await update({ items: ITEMS_WITHOUT_SETTINGS });

    const activity = root.getByRole("tab", { name: "Activity" });
    await expect(activity).toHaveAttribute("aria-selected", "true");
    await expect(
      root.getByRole("tabpanel", { name: "Activity" }),
    ).toBeVisible();
    await expect(activity).not.toBeFocused();
  },
  { defaultValue: "settings" },
);

scenario(
  "Tabs",
  "controlled value follows external updates silently while clicks only report",
  async ({ root, update, trace }) => {
    const overview = root.getByRole("tab", { name: "Overview" });
    const activity = root.getByRole("tab", { name: "Activity" });
    const settings = root.getByRole("tab", { name: "Settings" });
    await expect(activity).toHaveAttribute("aria-selected", "true");

    await update({ value: "settings" });
    await expect(settings).toHaveAttribute("aria-selected", "true");
    await expect(
      root.getByRole("tabpanel", { name: "Settings" }),
    ).toBeVisible();
    expect(
      (await trace()).filter((entry) => entry.name === "valueChange"),
    ).toEqual([]);

    await overview.click();
    expect(
      (await trace()).some(
        (entry) => entry.name === "valueChange" && entry.detail === "overview",
      ),
    ).toBe(true);
    await expect(settings).toHaveAttribute("aria-selected", "true");
    await expect(activity).toHaveAttribute("aria-selected", "false");
  },
  { value: "activity" },
);

scenario(
  "Tabs",
  "controlled removal of the selected tab displays and reports the fallback",
  async ({ root, update, trace }) => {
    await expect(root.getByRole("tab", { name: "Settings" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    await update({ items: ITEMS_WITHOUT_SETTINGS });

    await expect(root.getByRole("tab", { name: "Activity" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(
      root.getByRole("tabpanel", { name: "Activity" }),
    ).toBeVisible();
    expect(
      (await trace()).some(
        (entry) => entry.name === "valueChange" && entry.detail === "activity",
      ),
    ).toBe(true);
  },
  { value: "settings" },
);

scenario(
  "Tabs",
  "vertical orientation uses up and down arrows only",
  async ({ root, page }) => {
    const tabsRoot = root.locator('[data-q-component="Tabs"]');
    await expect(tabsRoot).toHaveAttribute("data-orientation", "vertical");
    await expect(root.getByRole("tablist")).toHaveAttribute(
      "aria-orientation",
      "vertical",
    );

    const overview = root.getByRole("tab", { name: "Overview" });
    const activity = root.getByRole("tab", { name: "Activity" });
    await overview.focus();

    await page.keyboard.press("ArrowDown");
    await expect(activity).toBeFocused();
    await expect(activity).toHaveAttribute("aria-selected", "true");

    await page.keyboard.press("ArrowRight");
    await expect(activity).toBeFocused();
    await expect(activity).toHaveAttribute("aria-selected", "true");

    await page.keyboard.press("ArrowUp");
    await expect(overview).toBeFocused();
    await expect(overview).toHaveAttribute("aria-selected", "true");
  },
  { orientation: "vertical", defaultValue: "overview" },
);

scenario(
  "Tabs",
  "RTL arrows move to the next tab on ArrowLeft and back on ArrowRight",
  async ({ root, page }) => {
    const tabsRoot = root.locator('[data-q-component="Tabs"]');
    await expect(tabsRoot).toHaveAttribute("dir", "rtl");

    const overview = root.getByRole("tab", { name: "Overview" });
    const activity = root.getByRole("tab", { name: "Activity" });
    await overview.focus();

    await page.keyboard.press("ArrowLeft");
    await expect(activity).toBeFocused();
    await expect(activity).toHaveAttribute("aria-selected", "true");

    await page.keyboard.press("ArrowRight");
    await expect(overview).toBeFocused();
    await expect(overview).toHaveAttribute("aria-selected", "true");
  },
  { dir: "rtl", defaultValue: "overview" },
);

scenario(
  "Tabs",
  "appearance switches between segment, line and pill with the indicator present",
  async ({ root, update }) => {
    const tabsRoot = root.locator('[data-q-component="Tabs"]');
    await expect(tabsRoot).toHaveAttribute("data-appearance", "segment");
    await expect(root.locator('[data-q-part="indicator"]')).toHaveCount(1);

    await update({ appearance: "line" });
    await expect(tabsRoot).toHaveAttribute("data-appearance", "line");
    await expect(root.locator('[data-q-part="indicator"]')).toHaveCount(1);
    await expect(
      root.getByRole("tabpanel", { name: "Overview" }),
    ).toBeVisible();

    await update({ appearance: "pill" });
    await expect(tabsRoot).toHaveAttribute("data-appearance", "pill");
    await expect(root.getByRole("tab", { name: "Overview" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  },
);
