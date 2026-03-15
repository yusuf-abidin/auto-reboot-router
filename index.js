const puppeteer = require("puppeteer");

// ── Konfigurasi Router ────────────────────────────────────────
const ROUTERS = [
  {
    name:     "Router 1 (TP-Link WR840N)",
    ip:       "http://192.168.0.1",
    username: null,     
    password: "admin123",
    type:     "tplink_wr840n",
  },
  {
    name:     "Router 2 (TP-Link WR840N)",
    ip:       "http://192.168.100.1",
    username: "admin",   
    password: "admin",
    type:     "tplink_wr840n",
  },
];
// ─────────────────────────────────────────────────────────────

// ── Fungsi login (username opsional) ─────────────────────────
async function doLogin(page, router) {
  await page.goto(router.ip, { waitUntil: "domcontentloaded" });

  // Isi username jika diperlukan
  if (router.username) {
    await page.waitForSelector("#userName", { visible: true });
    await page.evaluate((username) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      const field  = document.querySelector("#userName");
      setter.call(field, username);
      field.dispatchEvent(new Event("input",  { bubbles: true }));
      field.dispatchEvent(new Event("change", { bubbles: true }));
    }, router.username);
  }

  // Isi password
  await page.waitForSelector("#pcPassword", { visible: true });
  await page.evaluate((pwd) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    const field  = document.querySelector("#pcPassword");
    setter.call(field, pwd);
    field.dispatchEvent(new Event("input",  { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
  }, router.password);

  await page.click("#loginBtn");
  await page.waitForNavigation({ waitUntil: "domcontentloaded" }).catch(() => {});
}

// Tunggu frame berdasarkan kondisi
function waitForFrame(page, predicate, timeout = 5_000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const check = () => {
      const f = page.frames().find(predicate);
      if (f) return resolve(f);
      if (Date.now() - start > timeout) return reject(new Error("Frame timeout"));
      setTimeout(check, 200);
    };
    check();
  });
}

// ── Fungsi reboot untuk TP-Link dengan frameset (WR840N style) ──
async function rebootTPLink(page, router) {
  const log = (msg) => console.log(`   [${router.name}] ${msg}`);

  // 1. Login
  await doLogin(page, router);
  log("✅  Login berhasil");

  // 2. Tunggu frame menu & main siap
  const [menuFrame, mainFrame] = await Promise.all([
    waitForFrame(page, f => f.name() === "bottomLeftFrame"),
    waitForFrame(page, f => f.url().includes("mainFrame.htm")),
  ]);
  log("✅  Frame siap");

  // 3. Klik System Tools → Reboot
  await menuFrame.waitForSelector("#menu_tools", { visible: true });
  await menuFrame.click("#menu_tools");
  await menuFrame.waitForSelector("#menu_restart", { visible: true });
  await menuFrame.click("#menu_restart");
  log("✅  Menu Reboot diklik");

  // 4. Tunggu halaman reboot & klik tombol
  await mainFrame.waitForNavigation({ waitUntil: "domcontentloaded" }).catch(() => {});
  await mainFrame.waitForSelector("input[value='Reboot']", { visible: true });

  page.once("dialog", async (dialog) => {
    await dialog.accept();
    log("✅  Dialog dikonfirmasi");
  });

  await mainFrame.click("input[value='Reboot']");
  log("🔁  Reboot berhasil dikirim!");
}

// ── Fungsi reboot generik (fallback jika struktur berbeda) ──────
async function rebootGeneric(page, router) {
  const log = (msg) => console.log(`   [${router.name}] ${msg}`);

  await doLogin(page, router);
  log("✅  Login berhasil");

  // Cari tombol reboot di semua frame
  await new Promise(r => setTimeout(r, 2000));
  for (const frame of page.frames()) {
    const found = await frame.evaluate(() => {
      const btns = [...document.querySelectorAll("input[type='button'], input[type='submit'], button")];
      return btns.some(b => (b.value || b.textContent || "").toLowerCase().includes("reboot"));
    }).catch(() => false);
    if (found) {
      page.once("dialog", async d => { await d.accept(); log("✅  Dialog dikonfirmasi"); });
      await frame.evaluate(() => {
        const btns = [...document.querySelectorAll("input[type='button'], input[type='submit'], button")];
        btns.find(b => (b.value || b.textContent || "").toLowerCase().includes("reboot"))?.click();
      });
      log("🔁  Reboot berhasil dikirim!");
      return;
    }
  }
  throw new Error("Tombol reboot tidak ditemukan");
}

// ── Main: jalankan berurutan ──────────────────────────────────
(async () => {
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/chromium',
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  for (const router of ROUTERS) {
    console.log(`\n🌐  Memproses: ${router.name} (${router.ip})`);
    const page = await browser.newPage();
    page.setDefaultTimeout(15_000);

    try {
      if (router.type === "tplink_wr840n") {
        await rebootTPLink(page, router);
      } else {
        await rebootGeneric(page, router);
      }

      console.log(`   ⏳  Menunggu 3 detik sebelum router berikutnya...`);
      await new Promise(r => setTimeout(r, 3000));

    } catch (err) {
      console.error(`   ❌  Gagal: ${err.message}`);
      console.log(`   🔄  Mencoba dengan metode generik...`);

      try {
        await rebootGeneric(page, router);
      } catch (err2) {
        console.error(`   ❌  Fallback juga gagal: ${err2.message}`);
        await page.screenshot({ path: `debug-${router.ip.replace(/[^0-9]/g, "")}.png` }).catch(() => {});
        console.log(`   📸  Screenshot disimpan untuk debug`);
      }
    } finally {
      await page.close();
    }
  }

  console.log("\n✅  Semua router selesai diproses!");
  await browser.close();
})();