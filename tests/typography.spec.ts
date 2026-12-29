import { expect } from "@playwright/test";
import { scenario } from "./parity";

scenario(
  "Text",
  "renders a paragraph at the profile body size, wraps a long URL, updates element and tone, and clamps to one then two lines while keeping the full text",
  async ({ root, update }) => {
    const text = root.locator(".q-text").first();
    await expect(text).toHaveCount(1);
    expect(await text.evaluate((el) => el.tagName)).toBe("P");
    const sizes = await text.evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        fontSize: cs.fontSize,
        bodySize: cs.getPropertyValue("--body-size").trim(),
        userSelect: cs.userSelect,
      };
    });
    expect(sizes.fontSize).toBe(sizes.bodySize);
    expect(sizes.userSelect).toBe("text");

    await root.evaluate((el) => {
      el.style.width = "240px";
    });
    const longUrl =
      "https://example.com/releases/2026/remarkable-release-notes-for-the-quiet-team";
    await update({ children: longUrl });
    await expect(text).toHaveText(longUrl, { useInnerText: false });
    const wrapped = await text.evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      height: el.getBoundingClientRect().height,
      text: el.textContent,
    }));
    expect(wrapped.scrollWidth).toBeLessThanOrEqual(wrapped.clientWidth + 1);
    expect(wrapped.height).toBeGreaterThan(40);
    expect(wrapped.text).toBe(longUrl);

    await update({
      as: "span",
      tone: "muted",
      size: "lg",
      weight: "bold",
      align: "center",
      children: "Release summary",
    });
    expect(await text.evaluate((el) => el.tagName)).toBe("SPAN");
    await expect(text).toHaveAttribute("data-tone", "muted");
    await expect(text).toHaveAttribute("data-size", "lg");
    await expect(text).toHaveAttribute("data-weight", "bold");
    await expect(text).toHaveAttribute("data-align", "center");
    const emphasized = await text.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { weight: cs.fontWeight, align: cs.textAlign };
    });
    expect(emphasized.weight).toBe("700");
    expect(emphasized.align).toBe("center");

    const sentence =
      "The release notes summarise every change that shipped this week for the whole team to review";
    await update({ as: "p", tone: "default", clamp: 1, children: sentence });
    const lineHeight = await text.evaluate((el) =>
      parseFloat(getComputedStyle(el).lineHeight),
    );
    const oneLine = await text.evaluate((el) => ({
      height: el.getBoundingClientRect().height,
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
      text: el.textContent,
    }));
    expect(oneLine.height).toBeLessThan(lineHeight * 1.6);
    expect(oneLine.text).toBe(sentence);

    await update({ clamp: 2 });
    const twoLines = await text.evaluate((el) => ({
      height: el.getBoundingClientRect().height,
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
      text: el.textContent,
    }));
    expect(twoLines.height).toBeGreaterThan(oneLine.height);
    expect(twoLines.height).toBeLessThan(lineHeight * 2.6);
    expect(twoLines.text).toBe(sentence);

    await update({ clamp: 0 });
    const unclamped = await text.evaluate(
      (el) => el.getBoundingClientRect().height,
    );
    expect(unclamped).toBeGreaterThan(twoLines.height);
  },
  { as: "p", children: "Release notes are ready for review." },
);

scenario(
  "Text",
  "keeps multilingual text intact when clamped and follows theme body-size changes",
  async ({ root, update }) => {
    const text = root.locator(".q-text").first();
    await root.evaluate((el) => {
      el.style.width = "240px";
    });
    const arabic = "مراجعة ملاحظات الإصدار للاجتماع القادم مع الفريق بالكامل";
    await update({ children: arabic, clamp: 2 });
    await expect(text).toHaveAttribute("data-clamp", "2");
    expect(await text.evaluate((el) => el.textContent)).toBe(arabic);

    const japanese =
      "これはリリースノートの長いテキストです。チーム全員で確認してください。";
    await update({ children: japanese, clamp: 0 });
    const fit = await text.evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      text: el.textContent,
    }));
    expect(fit.scrollWidth).toBeLessThanOrEqual(fit.clientWidth + 1);
    expect(fit.text).toBe(japanese);

    await root.evaluate((el) => {
      el.style.setProperty("--body-size", "20px");
    });
    expect(await text.evaluate((el) => getComputedStyle(el).fontSize)).toBe(
      "20px",
    );
  },
  { as: "p", children: "Release notes are ready for review." },
);

scenario(
  "Text",
  "tears down cleanly on destroy",
  async ({ root, destroy }) => {
    await expect(root.locator(".q-text")).toHaveCount(1);
    await destroy();
    await expect(root.locator('[data-q-component="Text"]')).toHaveCount(0);
    await destroy();
  },
  { as: "p", children: "Release notes are ready for review." },
);

scenario(
  "Separator",
  "exposes only meaningful dividers with orientation, takes its own line in a wrapping row, and stretches vertically in a flex row",
  async ({ root, update }) => {
    const separator = root.locator("hr.q-separator").first();
    await expect(separator).toHaveCount(1);
    await expect(separator).toHaveAttribute("role", "separator");
    await expect(separator).toHaveAttribute("aria-orientation", "horizontal");
    await expect(separator).not.toHaveAttribute("aria-hidden", "true");
    await expect(root.getByRole("separator")).toHaveCount(1);
    const line = await separator.evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        width: cs.borderTopWidth,
        style: cs.borderTopStyle,
        color: cs.borderTopColor,
        text: el.textContent,
        children: el.childElementCount,
      };
    });
    expect(line.width).toBe("1px");
    expect(line.style).toBe("solid");
    expect(line.color).not.toBe("rgba(0, 0, 0, 0)");
    expect(line.text).toBe("");
    expect(line.children).toBe(0);

    await separator.evaluate((el) => {
      const parent = el.parentElement as HTMLElement;
      parent.style.display = "flex";
      parent.style.flexWrap = "wrap";
      parent.style.width = "220px";
      // Vanilla enhances the fixture host in place, so the separator's
      // parent is the padded fixture root (16px inline padding); clear
      // it so the 220px container is the content box the rule spans.
      parent.style.padding = "0";
      for (let i = 0; i < 3; i += 1) {
        const chip = document.createElement("span");
        chip.className = "q-test-chip";
        chip.textContent = "Chip";
        chip.style.width = "90px";
        parent.insertBefore(chip, el);
      }
    });
    const wrappedWidth = await separator.evaluate(
      (el) => el.getBoundingClientRect().width,
    );
    expect(wrappedWidth).toBeGreaterThan(200);
    await root.evaluate(() => {
      document
        .querySelectorAll(".q-test-chip")
        .forEach((chip) => chip.remove());
    });

    await update({ decorative: true });
    await expect(separator).toHaveAttribute("aria-hidden", "true");
    await expect(separator).not.toHaveAttribute("role", "separator");
    await expect(separator).not.toHaveAttribute(
      "aria-orientation",
      "horizontal",
    );
    await expect(root.getByRole("separator")).toHaveCount(0);
    const decorativeLine = await separator.evaluate(
      (el) => getComputedStyle(el).borderTopWidth,
    );
    expect(decorativeLine).toBe("1px");

    await update({ decorative: false, orientation: "vertical" });
    await expect(separator).toHaveAttribute("role", "separator");
    await expect(separator).toHaveAttribute("aria-orientation", "vertical");
    await expect(root.getByRole("separator")).toHaveCount(1);
    await separator.evaluate((el) => {
      const parent = el.parentElement as HTMLElement;
      parent.style.display = "flex";
      parent.style.flexWrap = "nowrap";
      parent.style.width = "";
      parent.style.gap = "8px";
      const tall = document.createElement("span");
      tall.className = "q-test-tall";
      tall.textContent = "Alpha";
      tall.style.display = "block";
      tall.style.height = "64px";
      const other = document.createElement("span");
      other.className = "q-test-other";
      other.textContent = "Beta";
      parent.insertBefore(tall, el);
      parent.insertBefore(other, el.nextSibling);
    });
    const box = await separator.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThanOrEqual(60);
    expect(box!.width).toBeLessThanOrEqual(2);
    const inlineStart = await separator.evaluate(
      (el) => getComputedStyle(el).borderLeftWidth,
    );
    expect(inlineStart).toBe("1px");
  },
  { orientation: "horizontal", decorative: false },
);

scenario(
  "Separator",
  "tears down cleanly on destroy",
  async ({ root, destroy }) => {
    await expect(root.locator("hr.q-separator")).toHaveCount(1);
    await destroy();
    await expect(root.locator('[data-q-component="Separator"]')).toHaveCount(0);
    await destroy();
  },
  { orientation: "horizontal", decorative: false },
);

scenario(
  "Link",
  "is a native anchor with decorative icons excluded from its name, external destination text, visible focus, Enter and modified-click activation, wrapping, and a navigation that an intercepted click can cancel once",
  async ({ root, page, target, update, trace }) => {
    const link = root.locator("a.q-link").first();
    await expect(link).toHaveCount(1);
    await expect(
      root.getByRole("link", {
        name: /Quirk UI guide \(opens in a new tab\)/u,
      }),
    ).toHaveCount(1);
    await expect(link).toHaveAttribute(
      "href",
      "https://example.com/quirk-guide",
    );
    await expect(link).toHaveAttribute("target", "_blank");
    const relTokens = (await link.getAttribute("rel"))!.split(/\s+/);
    expect(relTokens).toContain("noopener");
    expect(relTokens).toContain("noreferrer");

    const icon = link.locator('[data-q-part="icon"]').first();
    await expect(icon).toHaveText("★");
    await expect(icon).toHaveAttribute("aria-hidden", "true");
    const externalGlyph = link
      .locator('[data-q-part="external"] .q-link-external-icon')
      .first();
    await expect(externalGlyph).toHaveText("↗");
    await expect(externalGlyph).toHaveAttribute("aria-hidden", "true");

    await page.keyboard.press("Tab");
    expect(
      await link.evaluate((el) => el === el.ownerDocument.activeElement),
    ).toBe(true);
    const outline = await link.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { style: cs.outlineStyle, width: cs.outlineWidth };
    });
    expect(outline.style).not.toBe("none");
    expect(outline.width).not.toBe("0px");

    await page.evaluate(() => {
      const win = window as unknown as {
        __qClicks: Array<{ ctrl: boolean; meta: boolean }>;
        __qModified: number;
      };
      win.__qClicks = [];
      win.__qModified = 0;
      document.addEventListener("click", (event) => {
        const anchor = (event.target as Element | null)?.closest?.("a.q-link");
        if (!anchor) return;
        win.__qClicks.push({ ctrl: event.ctrlKey, meta: event.metaKey });
        if (event.ctrlKey || event.metaKey) {
          win.__qModified += 1;
          // Keep the harness in this tab; the modified click itself is recorded.
          event.preventDefault();
        }
      });
    });
    const clicksSeen = () =>
      page.evaluate(
        () => (window as unknown as { __qClicks: unknown[] }).__qClicks.length,
      );

    await update({
      href: "#typography-target",
      target: "_self",
      external: true,
    });
    await expect(
      root.getByRole("link", {
        name: /Quirk UI guide \(opens in a new tab\)/u,
      }),
    ).toHaveCount(1);
    await update({ external: false });
    await expect(
      root.getByRole("link", { name: "Quirk UI guide", exact: true }),
    ).toHaveCount(1);

    await page.keyboard.press("Enter");
    expect(await clicksSeen()).toBe(1);
    expect(new URL(page.url()).hash).toBe("#typography-target");

    await link.click({ modifiers: ["ControlOrMeta"] });
    expect(await clicksSeen()).toBe(2);
    expect(
      await page.evaluate(
        () => (window as unknown as { __qModified: number }).__qModified,
      ),
    ).toBe(1);

    await update({ href: "#plain-target" });
    await link.click();
    expect(await clicksSeen()).toBe(3);
    expect(new URL(page.url()).hash).toBe("#plain-target");

    if (target !== "react") {
      await page.evaluate(() => {
        const win = window as unknown as { __qCanceled: number };
        win.__qCanceled = 0;
        document.getElementById("q-fixture-root")!.addEventListener(
          "q:click",
          (event) => {
            win.__qCanceled += 1;
            event.preventDefault();
          },
          { once: true },
        );
      });
      await update({ href: "#canceled-target" });
      const traceBefore = (await trace()).length;
      await link.click();
      expect(
        await page.evaluate(
          () => (window as unknown as { __qCanceled: number }).__qCanceled,
        ),
      ).toBe(1);
      expect((await trace()).length).toBeGreaterThan(traceBefore);
      expect(new URL(page.url()).hash).toBe("#plain-target");
    }

    await update({ href: "#once-target" });
    await link.evaluate((el) =>
      el.addEventListener("click", (event) => event.preventDefault(), {
        once: true,
      }),
    );
    await link.click();
    expect(new URL(page.url()).hash).not.toBe("#once-target");
    await link.click();
    expect(new URL(page.url()).hash).toBe("#once-target");

    await update({
      href: "https://example.com/quirk-guide",
      target: "_blank",
      rel: "nofollow",
    });
    const mergedRel = (await link.getAttribute("rel"))!.split(/\s+/);
    expect(mergedRel).toEqual(["nofollow", "noopener", "noreferrer"]);

    await update({ download: true });
    await expect(link).toHaveAttribute("download", "");
    await update({ download: "guide.pdf" });
    await expect(link).toHaveAttribute("download", "guide.pdf");

    await update({
      target: "_self",
      external: false,
      href: "#wrap-target",
      trailingIcon: "◆",
      children:
        "A very long link label that wraps across several lines inside narrow prose text",
    });
    const trailing = link.locator('[data-q-part="trailing-icon"]').first();
    await expect(trailing).toHaveText("◆");
    await expect(trailing).toHaveAttribute("aria-hidden", "true");
    await expect(
      root.getByRole("link", { name: /very long link label/u }),
    ).toHaveCount(1);
    await root.evaluate((el) => {
      el.style.width = "220px";
    });
    const box = await link.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThan(40);
  },
  {
    href: "https://example.com/quirk-guide",
    target: "_blank",
    icon: "★",
    children: "Quirk UI guide",
  },
);

scenario(
  "Link",
  "tears down cleanly on destroy",
  async ({ root, destroy }) => {
    await expect(root.locator("a.q-link")).toHaveCount(1);
    await destroy();
    await expect(root.locator('[data-q-component="Link"]')).toHaveCount(0);
    await destroy();
  },
  {
    href: "https://example.com/quirk-guide",
    target: "_blank",
    children: "Quirk UI guide",
  },
);
