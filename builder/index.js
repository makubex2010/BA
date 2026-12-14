import { utils } from "bahamut-automation";
const { template } = utils;
var builder_default = {
  name: "\u81EA\u52D5\u56DE\u6587",
  description: "\u81EA\u52D5\u56DE\u6587\u6A21\u7D44\uFF0C\u84CB\u6A13\uFF1F",
  async run({ page, shared, params, logger }) {
    if (!shared.flags.logged) {
      throw new Error("\u4F7F\u7528\u8005\u672A\u767B\u5165\uFF0C\u7121\u6CD5\u81EA\u52D5\u56DE\u6587\u84CB\u6A13");
    }
    const builder = params.posts;
    if (builder == null) {
      if (shared.report) {
        shared.report.reports["\u81EA\u52D5\u56DE\u6587\u84CB\u6A13"] = `# \u81EA\u52D5\u56DE\u6587\u84CB\u6A13 

\u274C \u672A\u57F7\u884C\u81EA\u52D5\u56DE\u6587 \u6C92\u6709\u6307\u5B9A\u7684\u6587\u7AE0`;
      }
      return { success: false };
    }
    for (let i = 0; i < builder.length; i++) {
      try {
        const { bsn, snA, content } = builder[i];
        logger.log(`\u6B63\u5617\u8A66\u5728 https://forum.gamer.com.tw/C.php?bsn=${bsn}&snA=${snA} \u56DE\u6587`);
        await page.goto(
          `https://forum.gamer.com.tw/post1.php?bsn=${bsn}&snA=${snA}&type=2`
        );
        await page.waitForTimeout(2e3);
        if (await page.$("dialog")) {
          await page.click("dialog button");
        }
        await page.waitForTimeout(300);
        await page.evaluate(() => {
          if (onTipsClick)
            onTipsClick();
        });
        await page.waitForTimeout(300);
        await page.evaluate(() => {
          if (document.querySelector("#source").style.display === "none") {
            bahaRte.toolbar.alternateView(true);
          }
        });
        await page.waitForTimeout(300);
        await page.$eval("#source", (elm) => {
          elm.value = "";
        });
        await page.type("#source", template(content), { delay: 11 });
        await page.waitForTimeout(300);
        await page.evaluate(() => {
          Forum.Post.post();
        });
        await page.waitForTimeout(300);
        await page.click("form[method=dialog] button[type=submit]");
        await page.waitForTimeout(5e3);
        logger.success(`\u5DF2\u5728 https://forum.gamer.com.tw/C.php?bsn=${bsn}&snA=${snA} \u56DE\u6587`);
        if (i + 1 < builder.length) {
          logger.log(`\u7B49\u5F85\u767C\u6587\u51B7\u537B 1 \u5206\u9418`);
          await page.waitForTimeout(60 * 1e3);
        }
      } catch (err) {
        logger.error(err);
      }
    }
    if (shared.report) {
      shared.report.reports["\u81EA\u52D5\u56DE\u6587\u84CB\u6A13"] = `# \u81EA\u52D5\u56DE\u6587\u84CB\u6A13 

\u{1F7E2} \u5DF2\u5B8C\u6210`;
    }
    return { success: true };
  }
};
export {
  builder_default as default
};
