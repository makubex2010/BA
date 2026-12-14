let _logger;

const ad_handler_default = {
  name: "Google AD 處理程式",
  description: "處理 Google 影片廣告及網頁覆蓋式廣告；不點擊 OPEN 或廣告內容",
  async run({ page, logger }) {
    _logger = logger;
    await page.exposeFunction("ad_handler", ad_handler);
    return ad_handler;
  }
};

async function ad_handler({ ad_frame, timeout = 60 } = {}) {
  _logger?.log("Google AD 處理程式: Start");

  try {
    if (!ad_frame) {
      return;
    }

    await ad_frame.waitForTimeout(800);

    await clickIfPresent(ad_frame, ".rewardDialogueWrapper:not([style*=none]) .rewardResumebutton");
    await clickIfPresent(ad_frame, ".rewardResumebutton:visible");

    const frames = await getFrames(ad_frame);
    const deadline = Date.now() + Math.max(5, Number(timeout) || 60) * 1000;
    let closed = false;

    while (Date.now() < deadline) {
      if (await clickIfPresent(ad_frame, ".videoAdUiSkipContainer.html5-stop-propagation > button")) {
        closed = true;
        break;
      }
      if (await waitThenClickIfPresent(ad_frame, "div#close_button_icon", 30_000)) {
        closed = true;
        break;
      }
      if (await waitThenClickIfPresent(ad_frame, "#google-rewarded-video > img:nth-child(4)", 30_000)) {
        closed = true;
        break;
      }

      for (const frame of frames) {
        if (await waitThenClickTopRightClose(frame, 30_000)) {
          closed = true;
          break;
        }
      }
      if (closed) break;

      await ad_frame.waitForTimeout(500);
    }

    if (closed) {
      await ad_frame.waitForTimeout(700);
    }
  } catch (err) {
    _logger?.error("Google AD 處理錯誤: " + (err?.stack || String(err)));
  } finally {
    _logger?.log("Google AD 處理程式: Finished");
  }
}

async function getFrames(adFrame) {
  try {
    // Playwright Frame.page() returns the owning Page.
    if (typeof adFrame.page === "function") {
      const page = adFrame.page();
      if (page && typeof page.frames === "function" && !page.isClosed()) return page.frames();
    }
  } catch (err) {
  }
  try {
    if (typeof adFrame.frames === "function") return adFrame.frames();
  } catch {}
  return [adFrame];
}

async function clickIfPresent(frame, selector) {
  try {
    const locator = frame.locator(selector).first();
    if (await locator.count() && await locator.isVisible()) {
      await locator.click({ timeout: 1200 });
      return true;
    }
  } catch {}
  return false;
}

async function waitThenClickIfPresent(frame, selector, delayMs = 30_000) {
  try {
    const locator = frame.locator(selector).first();
    if (!(await locator.count()) || !(await locator.isVisible())) return false;

    await frame.waitForTimeout(delayMs);

    if (!(await locator.count()) || !(await locator.isVisible())) {
      return false;
    }
    await locator.click({ timeout: 1500 });
    return true;
  } catch (err) {
    return false;
  }
}

async function waitThenClickTopRightClose(frame, delayMs = 30_000) {
  const candidate = await findVisibleTopRightClose(frame);
  if (!candidate) return false;

  try {
    await frame.waitForTimeout(delayMs);
    const current = await findVisibleTopRightClose(frame);
    if (!current) {
      return false;
    }
    await current.locator.click({ timeout: 1500 });
    return true;
  } catch (err) {
    return false;
  }
}

async function findVisibleTopRightClose(frame) {
  const selectors = [
    'button, [role="button"], a, [aria-label], [title]',
    'text="關閉"',
    'text="Close"',
    'text="Dismiss"'
  ];

  for (const selector of selectors) {
    try {
      const locator = frame.locator(selector);
      const count = Math.min(await locator.count(), 100);
      for (let i = 0; i < count; i++) {
        const item = locator.nth(i);
        if (!(await item.isVisible().catch(() => false))) continue;
        const info = await item.evaluate((el) => {
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          const text = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
          return {
            text,
            aria: el.getAttribute("aria-label") || "",
            title: el.getAttribute("title") || "",
            id: el.id || "",
            cls: typeof el.className === "string" ? el.className : "",
            x: rect.x, y: rect.y, right: rect.right, bottom: rect.bottom,
            width: rect.width, height: rect.height,
            viewportWidth: window.innerWidth,
            viewportHeight: window.innerHeight,
            display: style.display,
            visibility: style.visibility,
            pointerEvents: style.pointerEvents
          };
        });

        const label = `${info.text} ${info.aria} ${info.title} ${info.id} ${info.cls}`;
        const isClose = /(關閉|close|dismiss|×|✕|✖)/i.test(label);
        const inTopRight = info.width > 0 && info.height > 0 &&
          info.right >= info.viewportWidth * 0.68 &&
          info.y <= info.viewportHeight * 0.42 &&
          info.bottom > 0;
        if (!isClose || !inTopRight || info.pointerEvents === "none") continue;

        return { locator: item, info };
      }
    } catch {}
  }
  return null;
}

export { ad_handler_default as default };
