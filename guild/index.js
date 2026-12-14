var guild_default = {
  name: "公會簽到",
  description: "自動偵測並簽到所有已加入的公會",
  async run({ page, shared, params, logger }) {
    if (!shared.flags.logged)
      throw new Error("使用者未登入，無法進行公會簽到");

    try {
      await page.goto("https://home.gamer.com.tw/joinGuild.php", { 
      waitUntil: 'load', 
      timeout: 30000
});

      await page.evaluate(async () => {
        await new Promise((resolve) => {
          let totalHeight = 0;
          let distance = 100;
          let timer = setInterval(() => {
            let scrollHeight = document.body.scrollHeight;
            window.scrollBy(0, distance);
            totalHeight += distance;
            if (totalHeight >= scrollHeight) {
              clearInterval(timer);
              resolve();
            }
          }, 100);
        });
      });

      await page.waitForTimeout(1500);

      const guilds = await page.evaluate(() => {
        const links = Array.from(document.querySelectorAll('a[href*="guild.php?gsn="]'));
        const guildUrls = links
          .map(a => a.href)
          .filter(href => href.includes('guild.php?gsn='));
        return [...new Set(guildUrls)];
      });

      if (guilds.length === 0) {
        logger.error("偵測不到公會連結。請檢查是否真的有加入公會，或頁面結構已改。");
      } else {
        logger.log(`成功偵測到 ${guilds.length} 個公會`);

        for (let _guild of guilds) {
          try {
            await page.goto(_guild, { waitUntil: 'domcontentloaded' });
            await page.waitForTimeout(1500); 

            const result = await page.evaluate(() => {
              let info = { name: "未知公會", success: false };
              
              const titleEl = document.querySelector(".main-container_header_info h1") || 
                              document.querySelector(".guild_name");
              if (titleEl) info.name = titleEl.innerText.trim();

              if (typeof guild !== 'undefined' && typeof guild.sign === 'function') {
                guild.sign();
                info.success = true;
              }
              return info;
            });

            if (result.success) {
              logger.log(`✅ 已執行簽到：${result.name}`);
            } else {
              logger.error(`❌ 無法簽到：${result.name} (可能是網頁結構改變或已簽到)`);
            }
            
            await page.waitForTimeout(1000); 
          } catch (err) {
            logger.error(`處理單一公會時出錯: ${err.message}`);
          }
        }
      }
    } catch (err) {
      logger.error(`腳本執行異常: ${err.message}`);
    }

    if (shared.report) {
      shared.report.reports["公會簽到"] = report();
    }
    return { report };
  }
};

function report() {
  return `# 公會簽到報告\n\n🟢 簽到已完成\n\n`;
}

export { guild_default as default };