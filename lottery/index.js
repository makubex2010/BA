import { NotFoundError, solve } from "recaptcha-solver";
import { Pool } from "@jacoblincool/puddle";
var lottery_default = {
  name: "\u798F\u5229\u793E",
  description: "\u798F\u5229\u793E\u62BD\u734E",
  async run({ page, shared, params, logger }) {
    if (!shared.flags.logged)
      throw new Error("\u4F7F\u7528\u8005\u672A\u767B\u5165\uFF0C\u7121\u6CD5\u62BD\u734E");
    if (!shared.ad_handler)
      throw new Error("\u9700\u4F7F\u7528 ad_handler \u6A21\u7D44");
    logger.log(`\u958B\u59CB\u57F7\u884C`);
    let lottery = 0;
    logger.log("\u6B63\u5728\u5C0B\u627E\u62BD\u62BD\u6A02");
    const draws = await getList(page, logger);
    logger.log(`\u627E\u5230 ${draws.length} \u500B\u62BD\u62BD\u6A02`);
    const unfinished = {};
    draws.forEach(({ name, link }, i) => {
      logger.log(`${i + 1}: ${name}`);
      unfinished[name] = link;
    });
    const PARRALLEL = +params.max_parallel || 1;
    const MAX_ATTEMPTS = +params.max_attempts || +shared.max_attempts || 20;
    const CHANGING_RETRY = +params.changing_retry || +shared.changing_retry || 3;
    const context = page.context();
    const pool = new Pool(PARRALLEL);
    for (let i = 0; i < draws.length; i++) {
      pool.push(async () => {
        const idx = i;
        const { link, name } = draws[idx];
        const task_page = await context.newPage();
        let unavailableAd = false;
        let adServerFinished = false;
        let adServerStatusSeen = false;
        const recaptcha = { process: false };
        task_page.on("response", async (response) => {
          const responseUrl = response.url();

          try {
            if (responseUrl.includes("/ajax/check_ad.php")) {
              adServerStatusSeen = true;
              const raw = (await response.text()).replace(/^\\)\\]}'\\s*/, "");
              const payload = JSON.parse(raw);
              const scanFinished = (value, depth = 0) => {
                if (!value || typeof value !== "object" || depth > 6) return false;
                if (value.finished === 1 || value.finished === "1" || value.finished === true) return true;
                return Object.values(value).some((item) => scanFinished(item, depth + 1));
              };
              adServerFinished = scanFinished(payload);
              logger.info(`check_ad.php 伺服器狀態：${adServerFinished ? "已確認完成" : "尚未確認完成"}`);
            } else if (responseUrl.includes("recaptcha/api2/userverify")) {
              const text = (await response.text()).replace(/^\)\]}'\s*/, "");
              const data = JSON.parse(text);
              recaptcha.process = Array.isArray(data) && data[2] === 0;
            } else if (responseUrl.includes("recaptcha/api2/reload")) {
              const text = (await response.text()).replace(/^\)\]}'\s*/, "");
              const data = JSON.parse(text);
              recaptcha.process = Array.isArray(data) && data[5] !== "nocaptcha";
            }
          } catch (err) {
            logger.warn(`reCAPTCHA 回應解析失敗（HTTP ${response.status()}）：${err.message}`);
          }
        });
        for (let attempts = 1; attempts <= MAX_ATTEMPTS; attempts++) {
          try {
            await task_page.goto(link, {
              waitUntil: "domcontentloaded",
              timeout: 30000
            });
            await task_page.waitForSelector("h1", { timeout: 15000 });
            await task_page.waitForTimeout(100);
            if (await task_page.$(".btn-base.c-accent-o.is-disable")) {
              logger.log(`${name} \u7684\u5EE3\u544A\u514D\u8CBB\u6B21\u6578\u5DF2\u7528\u5B8C \x1B[92m\u2714\x1B[m`);
              delete unfinished[name];
              break;
            }
            logger.log(`[${idx + 1} / ${draws.length}] (${attempts}) ${name}`);
            for (let retried = 1; retried <= CHANGING_RETRY; retried++) {
              await Promise.all([
                task_page.waitForResponse(/ajax\/check_ad.php/, { timeout: 5e3 }).catch(() => {
                }),
                task_page.click("text=\u770B\u5EE3\u544A\u514D\u8CBB\u514C\u63DB").catch(() => {
                }),
                task_page.waitForSelector(".fuli-ad__qrcode", {
                  timeout: 5e3
                }).catch(() => {
                })
              ]);
              const chargingText = await task_page.$eval(
                ".dialogify .dialogify__body p",
                (elm) => elm.innerText
              ).catch(() => {
              }) || "";
              if (chargingText.includes("\u5EE3\u544A\u80FD\u91CF\u88DC\u5145\u4E2D")) {
                logger.info(`\u5EE3\u544A\u80FD\u91CF\u88DC\u5145\u4E2D\uFF0C\u91CD\u8A66 (${retried}/${CHANGING_RETRY})`);
                await task_page.click("button:has-text('\u95DC\u9589')");
                continue;
              }
              break;
            }
            if (await task_page.$eval(
              ".dialogify",
              (elm) => elm.textContent.includes("\u52C7\u8005\u554F\u7B54\u8003\u9A57")
            ).catch(() => {
            })) {
              logger.info(`\u9700\u8981\u56DE\u7B54\u554F\u984C\uFF0C\u6B63\u5728\u56DE\u7B54\u554F\u984C`);
              await task_page.$$eval(
                "#dialogify_1 .dialogify__body a",
                (options) => {
                  options.forEach(
                    (option) => {
                      if (option.dataset.option == option.dataset.answer)
                        option.click();
                    }
                  );
                }
              );
              await task_page.waitForSelector("#btn-buy");
              await task_page.waitForTimeout(100);
              await task_page.click("#btn-buy");
            }
            await Promise.all([
              task_page.waitForSelector(".dialogify .dialogify__body p", { timeout: 5e3 }).catch(() => {
              }),
              task_page.waitForSelector("button:has-text('\u78BA\u5B9A')", { timeout: 5e3 }).catch(() => {
              })
            ]);
            const ad_status = await task_page.$eval(
              ".dialogify .dialogify__body p",
              (elm) => elm.innerText
            ).catch(() => {
            }) || "";
            if (ad_status.includes("目前無廣告可播")) {
              await task_page.waitForTimeout(500);
              if (adServerStatusSeen && adServerFinished) {
                logger.info("目前無廣告可播，但 check_ad.php 已確認伺服器端完成；依伺服器狀態繼續");
              } else {
                unavailableAd = true;
                logger.warn(`${name}：目前無廣告可播，且 check_ad.php 未確認完成；保留未完成狀態，不呼叫 finish_ad.php`);
                break;
              }
            }
            let ad_frame;
            let adRequired = false;
            let adCompleted = false;
            if (ad_status.includes("\u5EE3\u544A\u80FD\u91CF\u88DC\u5145\u4E2D")) {
              logger.error("\u5EE3\u544A\u80FD\u91CF\u88DC\u5145\u4E2D");
              await task_page.reload().catch((...args) => logger.error(...args));
              continue;
            } else if (ad_status.includes("\u89C0\u770B\u5EE3\u544A")) {
              adRequired = true;
              logger.log(`\u6B63\u5728\u89C0\u770B\u5EE3\u544A`);
              await task_page.click('button:has-text("\u78BA\u5B9A")');
              const ad_iframe = await task_page.$("ins iframe").catch(() => null);
              ad_frame = ad_iframe ? await ad_iframe.contentFrame().catch(() => null) : null;
              adCompleted = await shared.ad_handler({ ad_frame, page: task_page, timeout: 180 });
              if (adCompleted !== true) {
                await task_page.waitForTimeout(1200);
                if (adServerStatusSeen && adServerFinished) {
                  adCompleted = true;
                  logger.warn("廣告處理器未收到前端完成通知，但 check_ad.php 已由伺服器確認完成；依伺服器狀態繼續");
                } else {
                  throw new Error("廣告未回報完成，且 check_ad.php 未確認伺服器端完成；停止兌換");
                }
              }
              await task_page.waitForTimeout(1000);
            } else if (ad_status) {
              logger.log(ad_status);
            }
            const final_url = task_page.url();
            if (!adRequired && final_url.includes("/buyD.php") && final_url.includes("ad=1")) {
              logger.info("網站未要求播放廣告，且已自行導向兌換結算頁，依網站提供的資格繼續");
            }
            if (adRequired && !adCompleted) {
              throw new Error("廣告尚未確認完成，禁止進入結帳");
            }
            if (final_url.includes("/buyD.php") && final_url.includes("ad=1")) {
              logger.log(`\u6B63\u5728\u78BA\u8A8D\u7D50\u7B97\u9801\u9762`);
              await checkInfo(task_page, logger).catch(
                (...args) => logger.error(...args)
              );
              await confirm(task_page, logger, recaptcha).catch(
                (...args) => logger.error(...args)
              );
              if (await task_page.$(".card > .section > p") && await task_page.$eval(
                ".card > .section > p",
                (elm) => elm.innerText.includes("\u6210\u529F")
              )) {
                logger.success(`\u5DF2\u5B8C\u6210\u4E00\u6B21\u62BD\u62BD\u6A02\uFF1A${name} \x1B[92m\u2714\x1B[m`);
                lottery++;
              } else {
                logger.error("\u767C\u751F\u932F\u8AA4\uFF0C\u91CD\u8A66\u4E2D \x1B[91m\u2718\x1B[m");
              }
            } else {
              logger.warn(final_url);
              logger.error("\u672A\u9032\u5165\u7D50\u7B97\u9801\u9762\uFF0C\u91CD\u8A66\u4E2D \x1B[91m\u2718\x1B[m");
            }
          } catch (err) {
            const message = err && err.message ? err.message : String(err);
            logger.error(`抽獎任務失敗（${name}，第 ${attempts}/${MAX_ATTEMPTS} 次）：${message.slice(0, 500)}`);
          }
        }
        if (unavailableAd) {
          logger.info(`${name} 已保留為未完成項目，等待網站恢復廣告或提供正式免廣告資格`);
        }
        await task_page.close();
      });
    }
    await pool.go();
    await page.waitForTimeout(2e3);
    logger.log(`\u57F7\u884C\u5B8C\u7562 \u2728`);
    if (shared.report) {
      shared.report.reports["\u798F\u5229\u793E\u62BD\u734E"] = report({ lottery, unfinished });
    }
    return { lottery, unfinished };
  }
};
async function getList(page, logger) {
  let draws;
  await page.context().addCookies([{ name: "ckFuli_18UP", value: "1", domain: "fuli.gamer.com.tw", path: "/" }]);
  let attempts = 3;
  while (attempts-- > 0) {
    draws = [];
    try {
      await page.goto("https://fuli.gamer.com.tw/shop.php?page=1");
      let items = await page.$$("a.items-card");
      for (let i = items.length - 1; i >= 0; i--) {
        let is_draw = await items[i].evaluate(
          (elm) => elm.innerHTML.includes("\u62BD\u62BD\u6A02")
        );
        if (is_draw) {
          draws.push({
            name: await items[i].evaluate(
              (node) => node.querySelector(".items-title").innerHTML
            ),
            link: await items[i].evaluate((elm) => elm.href)
          });
        }
      }
      while (await page.$eval(
        "a.pagenow",
        (elm) => elm.nextSibling ? true : false
      )) {
        await page.goto(
          "https://fuli.gamer.com.tw/shop.php?page=" + await page.$eval(
            "a.pagenow",
            (elm) => elm.nextSibling.innerText
          )
        );
        let items2 = await page.$$("a.items-card");
        for (let i = items2.length - 1; i >= 0; i--) {
          let is_draw = await items2[i].evaluate(
            (node) => node.innerHTML.includes("\u62BD\u62BD\u6A02")
          );
          if (is_draw) {
            draws.push({
              name: await items2[i].evaluate(
                (node) => node.querySelector(".items-title").innerHTML
              ),
              link: await items2[i].evaluate((elm) => elm.href)
            });
          }
        }
      }
      break;
    } catch (err) {
      logger.error(err);
    }
  }
  return draws;
}
async function checkInfo(page, logger) {
  const selectors = {
    name: "#name",
    tel: "#tel",
    city: "[name=city]",
    country: "[name=country]",
    address: "#address"
  };

  await page.waitForSelector("#buyD", { state: "attached", timeout: 15000 });

  // Some ad-ticket lottery checkouts intentionally have no shipping fields.
  // Only validate recipient details when this checkout actually renders them.
  const fieldState = await page.evaluate((map) => {
    const entries = Object.entries(map).map(([key, selector]) => ({
      key,
      selector,
      exists: !!document.querySelector(selector)
    }));
    return {
      url: location.href,
      anyRecipientField: entries.some((entry) => entry.exists),
      allRecipientFields: entries.every((entry) => entry.exists),
      entries
    };
  }, selectors);

  if (!fieldState.anyRecipientField) {
    logger.info("此兌換頁不需要收件地址資料（未提供收件欄位），略過收件資料檢查");
    return;
  }

  try {
    await page.waitForFunction((map) => {
      return Object.values(map).every((selector) => {
        const element = document.querySelector(selector);
        return !!(element && "value" in element);
      });
    }, selectors, { timeout: 15000 });
  } catch (err) {
    const diagnostic = await page.evaluate((map) => ({
      url: location.href,
      title: document.title,
      fields: Object.entries(map).map(([key, selector]) => ({
        key,
        selector,
        exists: !!document.querySelector(selector)
      })),
      body: (document.body?.innerText || "").slice(0, 1200)
    }), selectors).catch(() => ({ url: page.url() }));
    logger.error("結算頁收件欄位不完整：" + JSON.stringify(diagnostic));
    throw new Error("此商品有收件欄位但未能完整載入，已停止兌換以避免資料錯誤；" + page.url());
  }

  const values = await page.evaluate((map) => {
    const result = {};
    for (const [key, selector] of Object.entries(map)) {
      const element = document.querySelector(selector);
      result[key] = element && "value" in element
        ? String(element.value || "").trim()
        : "";
    }
    return result;
  }, selectors);

  const labels = {
    name: "收件人姓名",
    tel: "收件人電話",
    city: "城市",
    country: "區域",
    address: "地址"
  };
  const missing = Object.keys(labels).filter((key) => !values[key]);
  if (missing.length) {
    logger.error("收件資料不完整：" + missing.map((key) => labels[key]).join("、") +
      "；欄位值：" + JSON.stringify(values));
    throw new Error("警告：收件人資料不全");
  }

  logger.info("收件資料檢查完成");
}
async function confirm(page, logger, recaptcha) {
  try {
    await page.waitForSelector("input[name='agreeConfirm']", { state: "attached" });
    if (await (await page.$("input[name='agreeConfirm']")).getAttribute("checked") === null) {
      await page.click("text=\u6211\u5DF2\u95B1\u8B80\u6CE8\u610F\u4E8B\u9805\uFF0C\u4E26\u78BA\u8A8D\u514C\u63DB\u6B64\u5546\u54C1");
    }
    await page.waitForTimeout(100);
    await page.waitForSelector("a:has-text('\u78BA\u8A8D\u514C\u63DB')");
    await page.click("a:has-text('\u78BA\u8A8D\u514C\u63DB')");
    const next_navigation = page.waitForNavigation().catch(() => {
    });
    await page.waitForSelector("button:has-text('\u78BA\u5B9A')");
    await page.click("button:has-text('\u78BA\u5B9A')");
    await page.waitForTimeout(300);
    if (recaptcha.process === true) {
      const recaptcha_frame_width = await page.$eval(
        "iframe[src^='https://www.google.com/recaptcha/api2/bframe']",
        (elm) => getComputedStyle(elm).width
      );
      if (recaptcha_frame_width !== "100%") {
        logger.log("\u9700\u8981\u8655\u7406 reCAPTCHA");
        try {
          await timeout_promise(solve(page, { delay: 64 }), 3e4);
        } catch (err) {
          if (err instanceof NotFoundError) {
            logger.error("reCAPTCHA [Try it later]");
          }
          throw err;
        }
        logger.log("reCAPTCHA \u81EA\u52D5\u8655\u7406\u5B8C\u6210");
      }
    }
    await next_navigation;
  } catch (err) {
    logger.error(page.url());
    logger.error(err);
  }
}
function report({ lottery, unfinished }) {
  let body = "# \u798F\u5229\u793E\u62BD\u62BD\u6A02 \n\n";
  if (lottery) {
    body += `\u2728\u2728\u2728 \u7372\u5F97 **${lottery}** \u500B\u62BD\u734E\u6A5F\u6703\uFF0C\u50F9\u503C **${(lottery * 500).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")}** \u5DF4\u5E63 \u2728\u2728\u2728
`;
  }
  if (Object.keys(unfinished).length === 0) {
    body += "\u{1F7E2} \u6240\u6709\u62BD\u734E\u7686\u5DF2\u5B8C\u6210\n";
  }
  Object.keys(unfinished).forEach((key) => {
    if (unfinished[key] === void 0)
      return;
    body += `\u274C \u672A\u80FD\u81EA\u52D5\u5B8C\u6210\u6240\u6709 ***[${key}](${unfinished[key]})*** \u7684\u62BD\u734E
`;
  });
  body += "\n";
  return body;
}
function timeout_promise(promise, delay) {
  return new Promise((resolve, reject) => {
    setTimeout(() => reject("Timed Out"), delay);
    promise.then(resolve).catch(reject);
  });
}
export {
  lottery_default as default
};
