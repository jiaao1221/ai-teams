const { chromium } = require("playwright-core");
const BASE = "http://localhost:3000";
const ISSUES = [];
let si = 0;
function issue(cat, desc, detail = "") { ISSUES.push({ cat, desc, detail }); console.log(`\u274C [${cat}] ${desc}${detail ? ": " + detail : ""}`); }
function ok(desc) { console.log(`\u2705 ${desc}`); }
async function shot(page, name) { si++; await page.screenshot({ path: `/tmp/e2e-${si}-${name}.png`, fullPage: true }); }
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch({ args: ["--no-sandbox"], headless: true });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  let projectId, workflowId;

  try {
    // === 1. HOME ===
    console.log("\n=== 1. \u9996\u9875 ===");
    await page.goto(BASE);
    await page.waitForLoadState("networkidle");
    await shot(page, "home");
    if ((await page.textContent("header")).includes("AI Teams")) ok("header OK");

    // === 2. CREATE PROJECT ===
    console.log("\n=== 2. \u521B\u5EFA\u9879\u76EE ===");
    const nameInput = await page.$('input[placeholder*="\u540D\u79F0"]');
    const descInput = await page.$("textarea");
    if (nameInput) {
      await nameInput.fill("\u6D4F\u89C8\u5668E2E\u6D4B\u8BD5");
      if (descInput) await descInput.fill("\u4E00\u4E2A\u5F85\u529E\u4E8B\u9879\u5E94\u7528");
      await sleep(300);
      const createBtn = await page.$('button:has-text("\u521B\u5EFA\u9879\u76EE")');
      if (createBtn && (await createBtn.getAttribute("disabled")) === null) {
        await createBtn.click();
        await page.waitForURL(/\/project\//, { timeout: 5000 }).catch(() => {});
        await sleep(1000);
        ok("\u901A\u8FC7UI\u521B\u5EFA\u9879\u76EE");
      }
    }
    if (!page.url().includes("/project/")) {
      const res = await page.evaluate(async () => {
        const r = await fetch("/api/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "E2E Test", description: "Todo app" }) });
        return r.json();
      });
      projectId = res.id; workflowId = res.workflowId;
      await page.goto(`${BASE}/project/${projectId}`);
    } else {
      projectId = page.url().split("/project/")[1];
    }
    await page.waitForLoadState("networkidle");
    await sleep(3000); // Wait for client-side data fetch
    await shot(page, "project");

    // === 3. PAGE STRUCTURE ===
    console.log("\n=== 3. \u9875\u9762\u7ED3\u6784 ===");
    // Wait for page to finish loading (no more "Loading...")
    await page.waitForFunction(() => !document.body.textContent.includes("Loading..."), { timeout: 10000 }).catch(() => {});
    await shot(page, "project-loaded");
    const bt = await page.textContent("body");
    for (const t of ["Canvas","Chat","Artifacts","Monitor"]) { if (bt.includes(t)) ok(`${t}\u6807\u7B7E`); else issue("UI", `\u7F3A\u5C11${t}\u6807\u7B7E`); }
    for (const p of ["\u9700\u6C42\u89C4\u683C","UI \u8BBE\u8BA1","\u67B6\u6784\u8BBE\u8BA1"]) { if (bt.includes(p)) ok(`\u9636\u6BB5:${p}`); else issue("UI", `\u7F3A\u5C11\u9636\u6BB5${p}`); }
    if (await page.$('button:has-text("\u8FD0\u884C\u5DE5\u4F5C\u6D41")')) ok("\u8FD0\u884C\u6309\u94AE");

    // === 4. START ===
    console.log("\n=== 4. \u542F\u52A8\u5DE5\u4F5C\u6D41 ===");
    const runBtn = await page.$('button:has-text("\u8FD0\u884C\u5DE5\u4F5C\u6D41")');
    if (!runBtn) { issue("\u529F\u80FD", "\u65E0\u8FD0\u884C\u6309\u94AE"); throw new Error("No run button"); }
    await runBtn.click();
    await sleep(4000);
    await shot(page, "started");
    if (await page.$("input[placeholder], textarea[placeholder]")) ok("\u5207\u5230\u804A\u5929\u9875");
    else issue("\u529F\u80FD", "\u672A\u5207\u5230\u804A\u5929\u9875");
    if (await page.$('button:has-text("\u7EC8\u6B62")')) ok("\u7EC8\u6B62\u6309\u94AE");
    else issue("\u529F\u80FD", "\u7F3A\u5C11\u7EC8\u6B62\u6309\u94AE");

    // === 5. CHAT ===
    console.log("\n=== 5. \u804A\u5929 ===");
    let ci = await page.$("input[placeholder], textarea[placeholder]");
    await ci.fill("todo list app, React+Next.js, \u672C\u5730\u5B58\u50A8, \u5206\u7C7B\u3001\u4F18\u5148\u7EA7\u3001\u622A\u6B62\u65E5\u671F");
    await (await page.$('button[type="submit"], form button:not([disabled])')).click();
    console.log("  \u7B49AI\u56DE\u590D...");
    await sleep(15000);
    await shot(page, "chat1");

    ci = await page.$("input[placeholder], textarea[placeholder]");
    await ci.fill("\u81EA\u5B9A\u4E49\u5206\u7C7B\uFF0C\u4E00\u4E2A\u4EFB\u52A1\u4E00\u4E2A\u5206\u7C7B\uFF0C\u9AD8\u4E2D\u4F4E\u4F18\u5148\u7EA7\uFF0C\u4E0D\u767B\u5F55\uFF0C\u7B80\u6D01\u98CE\u683C\u3002\u4FE1\u606F\u591F\u4E86\u53EF\u4EE5\u751F\u6210\u3002");
    await (await page.$('button[type="submit"], form button:not([disabled])')).click();
    console.log("  \u7B49AI\u56DE\u590D...");
    await sleep(15000);
    await shot(page, "chat2");

    let genBtn = await page.$('button:has-text("\u751F\u6210\u8BBE\u8BA1\u6587\u6863"), button:has-text("\u751F\u6210")');
    const genBtnDisabled = genBtn ? await genBtn.getAttribute("disabled") : null;

    // If generate button is disabled, try manual ready
    if (!genBtn || genBtnDisabled !== null) {
      console.log("  \u751F\u6210\u6309\u94AE\u4E0D\u53EF\u7528\uFF0C\u5C1D\u8BD5\u624B\u52A8\u89E6\u53D1...");
      const manualLink = await page.$('button:has-text("\u5F3A\u5236\u751F\u6210")');
      if (manualLink) {
        await manualLink.click();
        await sleep(2000);
        genBtn = await page.$('button:has-text("\u751F\u6210\u8BBE\u8BA1\u6587\u6863")');
        if (genBtn && (await genBtn.getAttribute("disabled")) === null) ok("\u624B\u52A8\u89E6\u53D1\u540E\u751F\u6210\u6309\u94AE\u53EF\u7528");
      } else {
        issue("\u529F\u80FD", "\u751F\u6210\u6309\u94AE\u4E0D\u53EF\u7528\u4E14\u627E\u4E0D\u5230\u624B\u52A8\u89E6\u53D1");
      }
    } else {
      ok("\u751F\u6210\u6309\u94AE\u53EF\u7528");
    }

    // === 6. GENERATE ===
    console.log("\n=== 6. \u751F\u6210\u8BBE\u8BA1\u6587\u6863 ===");
    if (genBtn) {
      await genBtn.click();
      console.log("  \u7B49\u751F\u6210+\u95E8\u7981\u8BC4\u4F30...");
      // Poll for gate modal or status change instead of fixed sleep
      let gateAppeared = false;
      console.log("  等待门禁弹窗 (最长180秒)...");
      for (let i = 0; i < 90; i++) { // up to 180 seconds
        await sleep(2000);
        const m = await page.$('[class*="fixed"][class*="z-50"]');
        if (m) { console.log(`    门禁弹窗出现 (第${i+1}次检查)`); gateAppeared = true; break; }
        // Also check if sidebar shows waiting gate
        const wg = await page.$('div[class*="cursor-pointer"]:has-text("\u70B9\u51FB\u5BA1\u6279")');
        if (wg) { console.log(`    侧边栏显示等待门禁 (第${i+1}次检查)`); await wg.click(); await sleep(1000); gateAppeared = !!(await page.$('[class*="fixed"][class*="z-50"]')); break; }
        if ((i + 1) % 15 === 0) console.log(`    已等待 ${(i + 1) * 2} 秒...`);
      }
      await shot(page, "generated");
    }

    // === 7. GATE MODAL ===
    console.log("\n=== 7. \u95E8\u7981\u5F39\u7A97 ===");
    let modal = await page.$('[class*="fixed"][class*="z-50"]');
    if (!modal) {
      const wg = await page.$('div[class*="cursor-pointer"]:has-text("\u70B9\u51FB\u5BA1\u6279")');
      if (wg) { await wg.click(); await sleep(1000); }
      modal = await page.$('[class*="fixed"][class*="z-50"]');
    }
    if (modal) {
      ok("\u95E8\u7981\u5F39\u7A97\u6253\u5F00");
      await shot(page, "gate-modal");
      // Switch to eval tab first to check formal verification content
      const evalTabInit = await page.$('[class*="fixed"] button:has-text("\u9A8C\u8BC1\u7ED3\u679C")');
      if (evalTabInit) await evalTabInit.click();
      await sleep(500);
      const mt = await modal.textContent();
      if (mt.includes("\u2715")) ok("\u5173\u95ED\u6309\u94AE"); else issue("UI", "\u7F3A\u5C11\u5173\u95ED\u6309\u94AE");
      if (mt.includes("\u2192")) ok("\u4E2D\u6587\u95E8\u7981\u540D"); else issue("UI", "\u95E8\u7981\u540D\u975E\u4E2D\u6587");
      if (mt.includes("\u5F62\u5F0F\u5316\u9A8C\u8BC1")) ok("\u5F62\u5F0F\u5316\u9A8C\u8BC1\u5361\u7247"); else issue("\u529F\u80FD", "\u7F3A\u5C11\u5F62\u5F0F\u5316\u9A8C\u8BC1");
      if (mt.includes("\u7ED3\u6784\u9A8C\u8BC1")) ok("\u7ED3\u6784\u9A8C\u8BC1"); else issue("\u529F\u80FD", "\u7F3A\u5C11\u7ED3\u6784\u9A8C\u8BC1");
      if (mt.includes("\u8D28\u91CF\u8BC4\u5206")) ok("\u8D28\u91CF\u8BC4\u5206"); else issue("\u529F\u80FD", "\u7F3A\u5C11\u8D28\u91CF\u8BC4\u5206");
      if (mt.includes("/ 5")) ok("\u8BC4\u5206x/5\u683C\u5F0F"); else issue("\u529F\u80FD", "\u8BC4\u5206\u672A\u663E\u793Ax/5");

      // Artifact tab
      const artTab = await page.$('[class*="fixed"] button:has-text("\u4EA7\u51FA\u7269")');
      if (artTab) {
        await artTab.click(); await sleep(500);
        await shot(page, "gate-artifact");
        const h2 = await page.$('[class*="fixed"] h1, [class*="fixed"] h2');
        if (h2) ok("Markdown\u6E32\u67D3\u4E3AHTML");
        else { const raw = mt.includes("## "); if (raw) issue("\u529F\u80FD", "Markdown\u672A\u6E32\u67D3"); else ok("\u4EA7\u51FA\u7269\u5185\u5BB9\u663E\u793A"); }
      } else { issue("\u529F\u80FD", "\u7F3A\u5C11\u4EA7\u51FA\u7269\u6807\u7B7E"); }

      // Close and reopen
      console.log("\n=== 8. \u5173\u95ED/\u91CD\u5F00 ===");
      const closeBtn = await page.$('[class*="fixed"] button:has-text("\u2715")');
      if (closeBtn) {
        await closeBtn.click(); await sleep(500);
        if (!(await page.$('[class*="fixed"][class*="z-50"]'))) ok("\u5173\u95ED\u6210\u529F");
        else issue("\u529F\u80FD", "\u5173\u95ED\u65E0\u6548");
        const reo = await page.$('div[class*="cursor-pointer"]:has-text("\u70B9\u51FB\u5BA1\u6279")');
        if (reo) { await reo.click(); await sleep(1000); if (await page.$('[class*="fixed"][class*="z-50"]')) ok("\u4FA7\u8FB9\u680F\u91CD\u5F00"); else issue("\u529F\u80FD", "\u4FA7\u8FB9\u680F\u65E0\u6CD5\u91CD\u5F00"); }
      }

      // === 9. APPROVE ===
      console.log("\n=== 9. \u6279\u51C6 ===");
      modal = await page.$('[class*="fixed"][class*="z-50"]');
      if (modal) {
        const ab = await page.$('[class*="fixed"] button:has-text("\u6279\u51C6")');
        if (ab) {
          await ab.click();
          console.log("  \u7B49\u4E0B\u4E00\u9636\u6BB5 (\u6700\u957F180\u79D2)...");
          // Poll for next gate or status change
          for (let i = 0; i < 90; i++) {
            await sleep(2000);
            if ((i + 1) % 15 === 0) console.log(`    \u5DF2\u7B49\u5F85 ${(i + 1) * 2} \u79D2...`);
            const nm2 = await page.$('[class*="fixed"][class*="z-50"]');
            if (nm2) { console.log(`    \u4E0B\u4E00\u95E8\u7981\u5F39\u7A97\u51FA\u73B0 (\u7B2C${i+1}\u6B21\u68C0\u67E5)`); break; }
            const wg2 = await page.$('div[class*="cursor-pointer"]:has-text("\u70B9\u51FB\u5BA1\u6279")');
            if (wg2) { console.log(`    \u4FA7\u8FB9\u680F\u663E\u793A\u7B49\u5F85\u95E8\u7981 (\u7B2C${i+1}\u6B21\u68C0\u67E5)`); await wg2.click(); await sleep(1000); break; }
            const bt22 = await page.textContent("body");
            if (bt22.includes("\u5DF2\u5B8C\u6210") || bt22.includes("\u5DF2\u7EC8\u6B62")) { console.log("    \u5DE5\u4F5C\u6D41\u5DF2\u5B8C\u6210/\u7EC8\u6B62"); break; }
          }
          await shot(page, "approved");

          const bt2 = await page.textContent("body");
          const nm = await page.$('[class*="fixed"][class*="z-50"]');
          if (nm) {
            ok("\u4E0B\u4E00\u4E2A\u95E8\u7981\u81EA\u52A8\u5F39\u51FA");
            const mt2 = await nm.textContent();
            if (mt2.includes("UI \u8BBE\u8BA1")) ok("\u663E\u793AUI\u8BBE\u8BA1\u95E8\u7981");

            // Check iframe for UI design
            const artTab2 = await page.$('[class*="fixed"] button:has-text("\u4EA7\u51FA\u7269")');
            if (artTab2) {
              await artTab2.click(); await sleep(500);
              await shot(page, "ui-gate-artifact");
              const iframe = await page.$('[class*="fixed"] iframe');
              if (iframe) {
                ok("UI\u8BBE\u8BA1\u7528iframe\u6E32\u67D3");
                const sd = await iframe.getAttribute("srcdoc");
                if (sd && sd.length > 2000) ok(`UI\u5185\u5BB9\u5B8C\u6574(${sd.length}chars)`);
                else issue("\u529F\u80FD", `UI\u5185\u5BB9\u622A\u65AD(${sd?.length||0}chars)`);
              } else { issue("\u529F\u80FD", "UI\u4EA7\u51FA\u7269\u672Aiframe"); }
            }

            // Approve UI design gate too
            console.log("\n=== 10. \u6279\u51C6UI\u8BBE\u8BA1 ===");
            const ab2 = await page.$('[class*="fixed"] button:has-text("\u6279\u51C6")');
            if (ab2) { await ab2.click(); console.log("  \u7B49\u540E\u7EED..."); await sleep(15000); await shot(page, "approved2"); }
          } else if (bt2.includes("\u6B63\u5728\u6267\u884C")) {
            ok("\u6B63\u5728\u6267\u884C\u4E0B\u4E00\u9636\u6BB5");
          } else {
            issue("\u529F\u80FD", "\u6279\u51C6\u540E\u65E0\u53CD\u5E94");
          }
        }
      }
    } else {
      issue("\u529F\u80FD", "\u95E8\u7981\u5F39\u7A97\u672A\u51FA\u73B0");
    }

    // === 11. ARTIFACTS TAB ===
    console.log("\n=== 11. \u4EA7\u51FA\u7269\u6807\u7B7E\u9875 ===");
    // Close any modal first
    const cm = await page.$('[class*="fixed"] button:has-text("\u2715")');
    if (cm) await cm.click();
    await sleep(300);

    const at = await page.$('button:has-text("Artifacts")');
    if (at) {
      await at.click(); await sleep(1000);
      await shot(page, "artifacts");
      const abs = await page.$$('[class*="w-48"] button, [class*="inset-0"] [class*="shrink-0"] button');
      console.log(`  \u4EA7\u51FA\u7269\u6570: ${abs.length}`);
      if (abs.length > 0) {
        ok("\u4EA7\u51FA\u7269\u5217\u8868\u6709\u5185\u5BB9");
        for (let i = 0; i < abs.length; i++) {
          await abs[i].click(); await sleep(1500);
          await shot(page, `art-${i}`);
          if (await page.$('[class*="inset-0"] iframe')) ok(`\u4EA7\u51FA\u7269${i}: iframe`);
          else if (await page.$('[class*="inset-0"] [class*="prose"]')) ok(`\u4EA7\u51FA\u7269${i}: markdown`);
          else if (await page.$('[class*="inset-0"] pre')) ok(`\u4EA7\u51FA\u7269${i}: code`);
          else issue("\u529F\u80FD", `\u4EA7\u51FA\u7269${i}: \u65E0\u5185\u5BB9`);
        }
      } else { issue("\u529F\u80FD", "\u4EA7\u51FA\u7269\u5217\u8868\u7A7A"); }
    }

    // === 12. STOP ===
    console.log("\n=== 12. \u7EC8\u6B62 ===");
    const sb = await page.$('button:has-text("\u7EC8\u6B62")');
    if (sb) {
      await sb.click(); await sleep(2000); await shot(page, "stopped");
      const bt3 = await page.textContent("body");
      if (bt3.includes("\u5DF2\u7EC8\u6B62")) ok("\u663E\u793A\u5DF2\u7EC8\u6B62");
      const rb = await page.$('button:has-text("\u8FD0\u884C\u5DE5\u4F5C\u6D41")');
      if (rb && (await rb.getAttribute("disabled")) === null) ok("\u53EF\u91CD\u65B0\u8FD0\u884C");
      else issue("\u529F\u80FD", "\u7EC8\u6B62\u540E\u65E0\u6CD5\u91CD\u8FD0\u884C");
    } else { console.log("  \u65E0\u7EC8\u6B62\u6309\u94AE"); }

  } catch (err) {
    console.error(`\n\uD83D\uDCA5 \u6D4B\u8BD5\u4E2D\u65AD: ${err.message}`);
    await shot(page, "error");
  } finally {
    console.log("\n========================================");
    console.log("        E2E \u6D4B\u8BD5\u7ED3\u679C\u6C47\u603B");
    console.log("========================================\n");
    if (ISSUES.length === 0) { console.log("\uD83C\uDF89 \u672A\u53D1\u73B0\u95EE\u9898\uFF01"); }
    else {
      console.log(`\u5171 ${ISSUES.length} \u4E2A\u95EE\u9898:\n`);
      const cats = {};
      for (const i of ISSUES) { (cats[i.cat] = cats[i.cat] || []).push(i); }
      for (const [c, items] of Object.entries(cats)) {
        console.log(`\u3010${c}\u3011`);
        for (const i of items) console.log(`  \u274C ${i.desc}${i.detail ? "\n     " + i.detail : ""}`);
        console.log();
      }
    }
    console.log("\u622A\u56FE: /tmp/e2e-*.png");
    await browser.close();
  }
})();
