#!/usr/bin/env node

const { execSync, spawn } = require("child_process");
const path = require("path");

// ── Konfigurasi ───────────────────────────────────────────────
const PING_TARGET    = "8.8.8.8";       // target ping
const PING_INTERVAL  = 30_000;          // cek setiap 30 detik
const PING_TIMEOUT   = 5;               // timeout ping (detik)
const MAX_RETRY      = 2;               // maksimal percobaan restart router
const COOLDOWN_MS    = 4 * 60 * 60_000; // 4 jam dalam ms
const SCRIPT_PATH    = path.join(__dirname, "index.js"); // path ke index.js
// ─────────────────────────────────────────────────────────────

let isCooldown   = false;
let retryCount   = 0;
let isRestarting = false;

function log(msg) {
  const time = new Date().toLocaleString("id-ID", { timeZone: "Asia/Jakarta" });
  console.log(`[${time}] ${msg}`);
}

function ping() {
  try {
    // Jalankan ping dan ambil output
    const output = execSync(`ping -c 1 -W ${PING_TIMEOUT} ${PING_TARGET}`).toString();
    // Cari waktu respons (ms) dari output
    const match = output.match(/time=([0-9.]+) ?ms/);
    if (match) {
      return parseFloat(match[1]);
    }
    return true; // fallback jika tidak ketemu ms
  } catch {
    return null;
  }
}

function runRouterRestart() {
  return new Promise((resolve) => {
    log(`🔄  Menjalankan index.js (percobaan ${retryCount + 1}/${MAX_RETRY})...`);
    const proc = spawn("node", [SCRIPT_PATH], { stdio: "inherit" });

    proc.on("close", (code) => {
      if (code === 0) {
        log("✅  index.js selesai dengan sukses");
        resolve(true);
      } else {
        log(`⚠️   index.js selesai dengan exit code ${code}`);
        resolve(false);
      }
    });

    proc.on("error", (err) => {
      log(`❌  Gagal menjalankan index.js: ${err.message}`);
      resolve(false);
    });
  });
}

async function handlePingFail() {
  if (isRestarting || isCooldown) return;
  isRestarting = true;
  retryCount   = 0;

  log("❌  Ping gagal! Memulai proses restart router...");

  while (retryCount < MAX_RETRY) {
    await runRouterRestart();
    retryCount++;

    // Tunggu 60 detik lalu cek apakah internet sudah pulih
    log("⏳  Menunggu 60 detik untuk cek koneksi...");
    await new Promise(r => setTimeout(r, 60_000));

    if (ping()) {
      log("✅  Internet pulih setelah restart router!");
      isRestarting = false;
      retryCount   = 0;
      return;
    }

    log(`❌  Internet masih mati setelah percobaan ${retryCount}/${MAX_RETRY}`);
  }

  // Sudah 2x gagal → masuk cooldown 4 jam
  log(`🚫  Sudah ${MAX_RETRY}x percobaan, internet masih mati.`);
  log(`⏳  Cooldown 4 jam dimulai. Akan mencoba lagi setelah 4 jam...`);

  isCooldown   = true;
  isRestarting = false;

  setTimeout(() => {
    log("🔁  Cooldown selesai. Monitoring ping dilanjutkan...");
    isCooldown = false;
    retryCount = 0;
  }, COOLDOWN_MS);
}

// ── Loop utama ────────────────────────────────────────────────
async function monitor() {
  log("🚀  Monitor ping dimulai...");
  log(`   Target : ${PING_TARGET}`);
  log(`   Interval: ${PING_INTERVAL / 1000} detik`);
  log(`   Max retry: ${MAX_RETRY}x, cooldown: 4 jam`);

  while (true) {
    if (!isCooldown && !isRestarting) {
      const ms = ping();
      if (ms !== null && ms !== false) {
        if (typeof ms === "number") {
          log(`✅  Ping OK (${ms} ms)`);
        } else {
          log(`✅  Ping OK`);
        }
      } else {
        await handlePingFail();
      }
    }

    await new Promise(r => setTimeout(r, PING_INTERVAL));
  }
}

monitor();