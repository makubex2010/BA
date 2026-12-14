import { utils } from "bahamut-automation";
const { goto } = utils;

var sign_default = {
  name: "簽到",
  description: "簽到模組",
  async run({ page, shared, params, logger }) {
    if (!shared.flags.logged)
      throw new Error("使用者未登入，無法簽到");

    logger.log(`開始簽到`);
    
    await goto(page, "home");
    await page.waitForTimeout(2000);

    let status = await sign_status(page);
    let { days, finishedAd, signin } = status;
    logger.info(`已連續簽到天數: ${days}`);

    if (!signin) {
      logger.warn("今日尚未簽到 ❌");
      try {
        await page.waitForSelector("a#signin-btn", { state: 'attached', timeout: 5000 });
        await page.$eval("a#signin-btn", (el) => el.click());
        
        await page.waitForTimeout(3000);
        
        status = await sign_status(page);
        signin = status.signin;
        finishedAd = status.finishedAd;
        
        if (signin) {
          logger.success("成功簽到 ✅");
        } else {
          throw new Error("點擊後簽到狀態未更新");
        }
      } catch (err) {
        logger.error(`簽到失敗: ${err.message}`);
      }
    } else {
      logger.info("今日已簽到 ✅");
    }

    if (shared.ad_handler && signin) {
      const max_attempts = +params.double_max_attempts || 3;
      
      for (let attempts = 0; attempts < max_attempts; attempts++) {
        try {
          const currentStatus = await sign_status(page);
          if (currentStatus.finishedAd || await isDoubleRewardClaimedNotice(page)) {
            logger.info("已獲得雙倍簽到獎勵 ✅");
            finishedAd = true;
            break;
          }

          logger.log(`嘗試獲取雙倍獎勵`);
          
          await goto(page, "home");
          await page.waitForTimeout(2000);
          await page.waitForSelector("a#signin-btn", { state: 'attached' });
          await page.$eval("a#signin-btn", (el) => el.click());

          const doubleBtnSelector = "text=領取雙倍巴幣";
          await page.waitForSelector(doubleBtnSelector, { timeout: 8000 });

          const isBusy = await page.$eval("div.popup-dailybox__bottom > button", (el) => el.innerText.includes("補充中") || el.disabled).catch(() => false);
          if (isBusy) throw new Error("廣告能量補充中，請稍後再試");

          logger.log("觸發廣告播放...");
          
          await page.click(doubleBtnSelector);
          await page.waitForTimeout(1500);

          if (await isDoubleRewardClaimedNotice(page)) {
            logger.success("已成功領取雙倍獎勵 ✨");
            finishedAd = true;
            break;
          }

          const confirmBtn = await page.$("button[type=submit]");
          if (confirmBtn) {
            await confirmBtn.click();
            await page.waitForTimeout(2000);

            if (await isDoubleRewardClaimedNotice(page)) {
              logger.success("已成功領取雙倍獎勵 ✨");
              finishedAd = true;
              break;
            }
          }

          const ad_frame = await waitForAdFrame(page, 30000);

          if (!ad_frame) {
            const iframeInfo = await page.$$eval("iframe", (items) =>
              items.map((el) => ({
                src: el.getAttribute("src") || "",
                title: el.getAttribute("title") || "",
                id: el.id || ""
              }))
            ).catch(() => []);

            throw new Error(
              `等待廣告 iframe 逾時（30 秒）；目前找到 ${iframeInfo.length} 個 iframe：${JSON.stringify(iframeInfo)}。請確認廣告是否成功載入，以及是否被瀏覽器擋廣告功能攔截。`
            );
          }

          await shared.ad_handler({ ad_frame });

          await page.waitForTimeout(3000);
          const finalCheck = await sign_status(page);
          if (finalCheck.finishedAd) {
            logger.success("已成功領取雙倍獎勵 ✨");
            finishedAd = true;
            break;
          }
          
          throw new Error("廣告觀看完畢，但伺服器狀態未更新");

        } catch (err) {
          logger.error(`雙倍獎勵失敗: ${err.message}`);
          if (attempts === max_attempts - 1) break;
          await page.waitForTimeout(5000 * (attempts + 1));
        }
      }
    }

    const final = await sign_status(page);
    const result = { 
      signed: !!final.signin, 
      doubled: !!(final.finishedAd || finishedAd), 
      days: final.days 
    };

    if (shared.report) {
      shared.report.reports["簽到"] = report(result);
    }
    
    logger.log(`簽到模組執行完畢 ✨`);
    return result;
  }
};


async function isDoubleRewardClaimedNotice(page) {
  try {
    const bodyText = await page.$eval(
      "body",
      (el) => (el.innerText || el.textContent || "").replace(/\s+/g, " ")
    );

    return /今天已經得到(?:過)?雙倍巴幣獎勵/.test(bodyText) ||
      /雙倍巴幣獎勵.{0,20}(?:已領取|已獲得)/.test(bodyText);
  } catch {
    return false;
  }
}

async function waitForAdFrame(page, timeoutMs = 30000) {
  const startedAt = Date.now();
  const adUrlPattern = /doubleclick|googlesyndication|googleadservices|google\.com\/pagead|\/ads\?|adservice|adnxs|advert/i;

  while (Date.now() - startedAt < timeoutMs) {
    const iframeHandles = await page.$$("iframe").catch(() => []);

    for (const iframeHandle of iframeHandles) {
      try {
        const details = await iframeHandle.evaluate((el) => ({
          src: el.getAttribute("src") || "",
          title: el.getAttribute("title") || "",
          id: el.id || "",
          insideIns: !!el.closest("ins")
        }));

        const frame = await iframeHandle.contentFrame();
        if (!frame) continue;

        const frameUrl = frame.url() || "";
        const isAdFrame =
          adUrlPattern.test(details.src) ||
          adUrlPattern.test(frameUrl) ||
          /(^|\s)(google_ads_iframe|aswift|ad_iframe)/i.test(details.id) ||
          /advertisement|google.?ads/i.test(details.title);

        if (isAdFrame || (details.insideIns && frameUrl && frameUrl !== "about:blank")) {
          return frame;
        }
      } catch {
      }
    }

    try {
      const frames = page.frames();
      const matchedFrame = frames.find((frame) => {
        const url = frame.url() || "";
        return url !== page.url() && adUrlPattern.test(url);
      });
      if (matchedFrame) return matchedFrame;
    } catch {
    }

    await page.waitForTimeout(500);
  }

  return null;
}

async function sign_status(page) {
  try {
    return await page.evaluate(async () => {
      const r = await fetch("https://www.gamer.com.tw/ajax/signin.php", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "action=2"
      });
      const json = await r.json();
      return json.data;
    });
  } catch (e) {
    return { days: 0, finishedAd: false, signin: false };
  }
}


function report({ days, signed, doubled }) {
  return [
    `# 簽到報告`,
    `🔥 已連續簽到：**${days}** 天`,
    signed ? `✅ 今日簽到：已完成` : `❌ 今日簽到：失敗`,
    doubled ? `💰 雙倍獎勵：已領取` : `⚪ 雙倍獎勵：未領取`,
    `---`
  ].join('\n');
}

export { sign_default as default };
