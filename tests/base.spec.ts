import { expect, test, type Locator } from "@playwright/test";
import darkTheme from "../dark-theme.json" with { type: "json" };
import savedStyle from "../quirk-style.json" with { type: "json" };
import { scenario } from "./parity";

function themeToken(root: Locator, name: string) {
  return expect.poll(() =>
    root.evaluate(
      (el, token) => getComputedStyle(el).getPropertyValue(token).trim(),
      name,
    ),
  );
}

scenario(
  "QuirkProvider",
  "scopes the theme tokens and renders its children",
  async ({ root, update }) => {
    const provider = root.locator('[data-q-component="QuirkProvider"]').first();
    await expect(provider).toHaveClass(/q-ui/);
    await expect(provider.getByText("Team inbox")).toBeVisible();
    const accent = await provider.evaluate((el) =>
      getComputedStyle(el).getPropertyValue("--accent").trim(),
    );
    expect(accent).not.toBe("");
    await update({ children: "Workspace inbox" });
    await expect(provider.getByText("Workspace inbox")).toBeVisible();
  },
  { children: "Team inbox" },
);

scenario(
  "QuirkProvider",
  "switches palettes and can reset to light inside a dark scope",
  async ({ root, update }) => {
    const provider = root.locator('[data-q-component="QuirkProvider"]');
    await expect(provider).toHaveAttribute("data-theme", "dark");
    await expect(provider).toHaveCSS("color-scheme", "dark");
    await themeToken(provider, "--bg").toBe(darkTheme["--bg"]);

    await root.evaluate((el) => el.setAttribute("data-theme", "dark"));
    await update({ theme: "light" });
    await expect(provider).toHaveCSS("color-scheme", "light");
    await themeToken(provider, "--bg").toBe(savedStyle.tokens["--bg"]);

    await update({ theme: "dark" });
    await themeToken(provider, "--bg").toBe(darkTheme["--bg"]);
  },
  { theme: "dark" },
);

scenario(
  "QuirkProvider",
  "prefers style over tokens and drops replaced overrides",
  async ({ root, update }) => {
    const provider = root.locator('[data-q-component="QuirkProvider"]');
    await themeToken(provider, "--bg").toBe("#1a2b3c");
    await themeToken(provider, "--accent").toBe("#789abc");
    await themeToken(provider, "--provider-custom").toBe("2rem");

    await update({ style: {} });
    await themeToken(provider, "--bg").toBe("#304050");

    await update({ tokens: {} });
    await themeToken(provider, "--bg").toBe(darkTheme["--bg"]);
    await themeToken(provider, "--accent").toBe(darkTheme["--accent"]);
    await themeToken(provider, "--provider-custom").toBe("");
  },
  {
    theme: "dark",
    tokens: {
      "--bg": "#304050",
      "--accent": "#789abc",
      "--provider-custom": "2rem",
    },
    style: { "--bg": "#1a2b3c" },
  },
);

test("QuirkProvider restores existing attributes and inline styles on update and destroy", async ({
  page,
}) => {
  await page.goto("/tests/fixture.html");
  const result = await page.evaluate(async () => {
    // Import the Vite entry in the page so the factory runs against its DOM.
    const vanillaPath = "/vanilla/index.ts";
    const vanilla = await import(/* @vite-ignore */ vanillaPath);
    const provider = document.createElement("div");
    provider.id = "enhanced-provider";
    provider.setAttribute("data-theme", "dark");
    provider.setAttribute("style", "--bg: #273849 !important; --kept: 1rem");
    document.body.append(provider);

    const handle = vanilla.createQuirkProvider(
      {
        theme: "light",
        tokens: { "--bg": "#abcdef", "--temporary": "1rem" },
        style: "--bg: #987654",
      },
      provider,
    );
    const bg = getComputedStyle(provider).getPropertyValue("--bg").trim();
    handle.update({ theme: undefined, tokens: {}, style: undefined });
    const updatedTheme = provider.dataset.theme;
    const updatedStyle = provider.getAttribute("style");

    handle.update({ theme: "light", style: { "--temporary": "2rem" } });
    handle.destroy();
    return { bg, updatedTheme, updatedStyle };
  });
  const provider = page.locator("#enhanced-provider");
  const originalStyle = "--bg: #273849 !important; --kept: 1rem";
  expect(result).toEqual({
    bg: "#987654",
    updatedTheme: "dark",
    updatedStyle: originalStyle,
  });
  await expect(provider).toHaveAttribute("data-theme", "dark");
  await expect(provider).toHaveAttribute("style", originalStyle);
  await expect(provider).not.toHaveAttribute("data-q-component");
});

scenario(
  "Stack",
  "lays children out in a column and updates its content",
  async ({ root, update }) => {
    const stack = root.locator(".q-stack").first();
    await expect(stack.getByText("First stack item")).toBeVisible();
    const layout = await stack.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { display: cs.display, direction: cs.flexDirection };
    });
    expect(layout).toEqual({ display: "flex", direction: "column" });
    await update({ children: "Second stack item" });
    await expect(stack.getByText("Second stack item")).toBeVisible();
  },
  { children: "First stack item" },
);

scenario(
  "Inline",
  "wraps items onto new lines in a narrow container",
  async ({ root, update }) => {
    const inline = root.locator(".q-inline").first();
    await expect(inline.getByText("Alpha beta gamma")).toBeVisible();
    const layout = await inline.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { display: cs.display, wrap: cs.flexWrap };
    });
    expect(layout).toEqual({ display: "flex", wrap: "wrap" });
    await root.evaluate((el) => {
      el.style.width = "220px";
    });
    await expect(inline).toBeVisible();
    await update({ children: "One two three four five six seven" });
    await expect(inline.getByText("One two three four five")).toBeVisible();
  },
  { children: "Alpha beta gamma" },
);

scenario(
  "Card",
  "renders a bordered surface container and updates its content",
  async ({ root, update }) => {
    const card = root.locator(".q-card").first();
    await expect(card.getByText("Card content")).toBeVisible();
    const border = await card.evaluate(
      (el) => getComputedStyle(el).borderTopWidth,
    );
    expect(border).not.toBe("0px");
    await update({ children: "Release summary" });
    await expect(card.getByText("Release summary")).toBeVisible();
  },
  { children: "Card content" },
);

scenario(
  "Heading",
  "renders h1 by default level updates, and wraps a multiline title",
  async ({ root, update }) => {
    const heading = root.locator(".q-heading").first();
    await expect(heading).toHaveCount(1);
    expect(await heading.evaluate((el) => el.tagName)).toBe("H1");
    await root.evaluate((el) => {
      el.style.width = "220px";
    });
    await update({
      level: 3,
      children: "Review feedback summary for the launch meeting notes",
    });
    await expect(root.locator("h1.q-heading")).toHaveCount(0);
    await expect(heading).toHaveCount(1);
    expect(await heading.evaluate((el) => el.tagName)).toBe("H3");
    await expect(heading.getByText("Review feedback summary")).toBeVisible();
    const height = await heading.evaluate(
      (el) => el.getBoundingClientRect().height,
    );
    expect(height).toBeGreaterThan(36);
  },
  { level: 1, children: "Release feedback" },
);

scenario(
  "Button",
  "renders variants and icon first, emits one click per activation, honours disabled and form type",
  async ({ root, page, target, handle, trace, update }) => {
    const button = root.locator("button.q-button").first();
    await expect(button).toHaveAttribute("type", "button");
    await expect(button).toHaveClass(/q-button-secondary/);
    await expect(button.getByText("Add reviewer")).toBeVisible();
    const icon = button.locator(".q-button-icon").first();
    await expect(icon).toHaveText("★");
    await expect(icon).toHaveAttribute("aria-hidden", "true");
    const order = await button.evaluate((el) => {
      const slot = el.querySelector(".q-button-icon");
      return Boolean(slot && el.firstChild === slot);
    });
    expect(order).toBe(true);
    expect(await trace()).toHaveLength(0);

    await button.click();
    const afterFirst = await trace();
    const firstDelta = afterFirst.length;
    expect(firstDelta).toBeGreaterThan(0);
    await button.click();
    const secondDelta = (await trace()).length - afterFirst.length;
    expect(secondDelta).toBe(firstDelta);

    await update({ variant: "danger", children: "Delete release" });
    await expect(button).toHaveClass(/q-button-danger/);
    await expect(button.getByText("Delete release")).toBeVisible();
    await update({ variant: "quiet", disabled: true });
    await expect(button).toHaveClass(/q-button-quiet/);
    await expect(button).toBeDisabled();
    await update({ disabled: false, variant: "primary" });
    await expect(button).toBeEnabled();
    await expect(button).toHaveClass(/q-button-primary/);

    if (target === "vanilla") {
      const jsHandle = await handle();
      await page.evaluate((hd: any) => {
        const span = document.createElement("span");
        span.className = "node-icon";
        span.textContent = "◆";
        hd.update({ icon: span });
      }, jsHandle as any);
      await expect(button.locator(".node-icon")).toHaveText("◆");
      await update({ label: "Save from label" });
      await expect(button.getByText("Save from label")).toBeVisible();
    }

    const formType = await button.evaluate((el) => {
      const form = document.createElement("form");
      el.parentNode?.insertBefore(form, el);
      form.appendChild(el);
      return (el as HTMLButtonElement).type;
    });
    expect(formType).toBe("button");
  },
  { children: "Add reviewer", variant: "secondary", icon: "★" },
);

scenario(
  "Button",
  "tears down cleanly on destroy",
  async ({ root, destroy }) => {
    await expect(root.locator("button.q-button")).toHaveCount(1);
    await destroy();
    await expect(root.locator('[data-q-component="Button"]')).toHaveCount(0);
    await destroy();
  },
  { children: "Remove last", variant: "secondary" },
);

scenario(
  "Badge",
  "shows release tones from the review fixture data",
  async ({ root, update }) => {
    const badge = root.locator(".q-badge").first();
    await expect(badge).toHaveText("Ready");
    await expect(badge).toHaveClass(/q-success/);
    await update({ tone: "warning", children: "On hold" });
    await expect(badge).toHaveText("On hold");
    await expect(badge).toHaveClass(/q-warning/);
    await update({ tone: "danger", children: "Failed" });
    await expect(badge).toHaveClass(/q-danger/);
    await update({ tone: "neutral", children: "Draft" });
    await expect(badge).toHaveClass(/q-neutral/);
  },
  { children: "Ready", tone: "success" },
);

scenario(
  "Alert",
  "uses alert role for danger and status otherwise, with role override",
  async ({ root, update }) => {
    const alertBox = root.locator(".q-alert").first();
    await expect(alertBox).toHaveAttribute("role", "alert");
    await expect(alertBox).toHaveClass(/q-danger/);
    await expect(alertBox.getByText("The build failed")).toBeVisible();
    await update({
      tone: "warning",
      children: "One reviewer still needs to approve the release.",
    });
    await expect(alertBox).toHaveAttribute("role", "status");
    await expect(alertBox).toHaveClass(/q-warning/);
    await update({ tone: "success", children: "All checks passed." });
    await expect(alertBox).toHaveAttribute("role", "status");
    await update({ role: "alert" });
    await expect(alertBox).toHaveAttribute("role", "alert");
  },
  {
    tone: "danger",
    children: "The build failed. Check the test report before retrying.",
  },
);

scenario(
  "Avatar",
  "falls back to initials when the image is missing",
  async ({ root, update }) => {
    const avatar = root.locator(".q-avatar").first();
    await expect(avatar).toHaveAttribute("role", "img");
    await expect(avatar).toHaveAttribute("aria-label", "Maya Chen");
    await expect(avatar).toHaveText("MC");
    await expect(avatar.locator("img")).toHaveCount(0);
    await update({ name: "Alex Rivera" });
    await expect(avatar).toHaveAttribute("aria-label", "Alex Rivera");
    await expect(avatar).toHaveText("AR");
    await update({ name: "Madonna" });
    await expect(avatar).toHaveText("M");
  },
  { name: "Maya Chen" },
);

scenario(
  "Avatar",
  "renders the image when src is supplied",
  async ({ root, update }) => {
    const avatar = root.locator(".q-avatar").first();
    const img = avatar.locator("img");
    await expect(img).toHaveCount(1);
    await expect(img).toHaveAttribute("alt", "");
    await expect(avatar).toHaveAttribute("aria-label", "Maya Chen");
    await update({ name: "Alex Rivera" });
    await expect(avatar).toHaveAttribute("aria-label", "Alex Rivera");
    await expect(img).toHaveCount(1);
  },
  {
    name: "Maya Chen",
    src: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='34' height='34'%3E%3Crect width='34' height='34' fill='%23087e99'/%3E%3C/svg%3E",
  },
);

scenario(
  "Sidebar",
  "labels the landmark and updating one sidebar leaves a second one intact",
  async ({ root, update }) => {
    const sidebar = root.locator('[data-q-component="Sidebar"]').first();
    await expect(sidebar).toHaveAttribute("aria-label", "Primary");
    await expect(sidebar.getByText("Inbox")).toBeVisible();
    await root.evaluate((el) => {
      const nav = el.querySelector('[data-q-component="Sidebar"]');
      if (nav) {
        const clone = nav.cloneNode(true) as HTMLElement;
        clone.setAttribute("data-base-clone", "sidebar");
        clone.removeAttribute("id");
        el.appendChild(clone);
      }
    });
    await update({ label: "Workspace", children: "Settings" });
    await expect(sidebar).toHaveAttribute("aria-label", "Workspace");
    await expect(sidebar.getByText("Settings")).toBeVisible();
    await expect(root.locator('[data-base-clone="sidebar"]')).toHaveAttribute(
      "aria-label",
      "Primary",
    );
  },
  { label: "Primary", children: "Inbox" },
);

scenario(
  "NavItem",
  "is a real focusable anchor with icon, target and current state",
  async ({ root, trace, update }) => {
    const link = root.locator("a.q-nav-item").first();
    await expect(link).toHaveAttribute("href", "#inbox");
    await expect(link).toHaveAttribute("aria-current", "page");
    await expect(link.getByText("Inbox")).toBeVisible();
    const icon = link.locator('[aria-hidden="true"]').first();
    await expect(icon).toHaveText("★");
    await link.focus();
    await expect(link).toBeFocused();
    const before = (await trace()).length;
    await link.click();
    const delta = (await trace()).length - before;
    expect(delta).toBeGreaterThan(0);
    await update({
      "aria-current": "step",
      children: "Messages",
      href: "#messages",
    });
    await expect(link).toHaveAttribute("aria-current", "step");
    await expect(link).toHaveAttribute("href", "#messages");
    await expect(link.getByText("Messages")).toBeVisible();
    await update({ "aria-current": false });
    await expect(link).toHaveAttribute("aria-current", "false");
  },
  { href: "#inbox", children: "Inbox", icon: "★", "aria-current": "page" },
);

scenario(
  "InboxRow",
  "renders the messages fixture row, toggles unread on consumer update, and keeps long subjects named",
  async ({ root, trace, update }) => {
    const row = root.locator("button.q-inbox-row").first();
    await expect(row).toHaveAttribute("type", "button");
    expect(await row.getAttribute("aria-label")).toBeNull();
    await expect(row).toHaveClass(/q-unread/);
    await expect(row.getByText("Maya Chen")).toBeVisible();
    await expect(row.getByText("Pricing page is ready")).toBeVisible();
    await expect(row.getByText("9:42")).toBeVisible();
    const avatar = row.locator(".q-avatar").first();
    await expect(avatar).toHaveAttribute("aria-hidden", "true");
    await expect(avatar).toHaveAttribute("aria-label", "Maya Chen");
    await expect(avatar).toHaveText("MC");
    await expect(row.locator(".q-visually-hidden")).toHaveText("Unread: ");
    await expect(
      root.getByRole("button", { name: /Maya Chen.*Pricing page is ready/ }),
    ).toBeVisible();
    await row.focus();
    await expect(row).toBeFocused();

    const before = (await trace()).length;
    await row.click();
    const firstDelta = (await trace()).length - before;
    expect(firstDelta).toBeGreaterThan(0);
    await row.click();
    expect((await trace()).length - before).toBe(firstDelta * 2);

    // The consumer (messages example) toggles unread state from the click.
    await update({ unread: false });
    await expect(row).not.toHaveClass(/q-unread/);
    await expect(row.locator(".q-visually-hidden")).toHaveCount(0);
    await update({ unread: true });
    await expect(row).toHaveClass(/q-unread/);

    await update({
      subject:
        "A very long subject line that keeps going for the launch review meeting notes",
    });
    await root.evaluate((el) => {
      el.style.width = "260px";
    });
    const box = await row.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeLessThanOrEqual(280);
    await expect(
      root.getByRole("button", { name: /A very long subject line/ }),
    ).toBeVisible();

    await update({ disabled: true });
    await expect(row).toBeDisabled();
    await update({ disabled: false });
    await expect(row).toBeEnabled();
  },
  {
    sender: "Maya Chen",
    subject: "Pricing page is ready for review",
    time: "9:42",
    unread: true,
  },
);

scenario(
  "InboxRow",
  "renders a read row without a timestamp",
  async ({ root }) => {
    const row = root.locator("button.q-inbox-row").first();
    await expect(row).not.toHaveClass(/q-unread/);
    await expect(row.locator(".q-time")).toHaveCount(0);
    await expect(row.locator(".q-visually-hidden")).toHaveCount(0);
    await expect(row.locator(".q-avatar")).toHaveText("AR");
    await expect(row.getByText("Updated brand assets")).toBeVisible();
  },
  {
    sender: "Alex Rivera",
    subject: "Updated brand assets",
    time: "",
    unread: false,
  },
);
