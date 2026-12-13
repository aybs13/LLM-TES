// Tes perbandingan Claude vs Gemini vs ChatGPT untuk konten website UMKM
// Pemakaian:
//   node bandingkan-model.mjs          -> jalankan tes, simpan hasil ke folder hasil/
//   node bandingkan-model.mjs rekap    -> hitung rata-rata nilai setelah lembar penilaian diisi
// Butuh Node.js 18+ (tanpa library tambahan). API key diisi di file .env

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SYSTEM_PROMPT, buatPromptUser } from "./prompt.js";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const HASIL = path.join(DIR, "hasil");

// ---------- baca .env sederhana ----------
const envPath = path.join(DIR, ".env");
if (fs.existsSync(envPath)) {
  for (const baris of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = baris.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const env = (k, d = "") => process.env[k] || d;

const ULANGAN = Number(env("JUMLAH_ULANGAN", "3"));
const MAKS_TOKEN = 4000;

// Harga per 1 juta token (USD). Isi dari halaman harga resmi masing-masing.
// Biarkan 0 kalau belum tahu; kolom biaya akan dikosongkan.
const MODEL = [
  {
    nama: "Claude",
    model: env("MODEL_CLAUDE", "claude-haiku-5-5"),
    key: env("ANTHROPIC_API_KEY"),
    hargaInput: Number(env("HARGA_INPUT_CLAUDE", "0")),
    hargaOutput: Number(env("HARGA_OUTPUT_CLAUDE", "0")),
    panggil: panggilClaude,
  },
  {
    nama: "Gemini",
    model: env("MODEL_GEMINI", "gemini-flash-latest"),
    key: env("GEMINI_API_KEY"),
    hargaInput: Number(env("HARGA_INPUT_GEMINI", "0")),
    hargaOutput: Number(env("HARGA_OUTPUT_GEMINI", "0")),
    panggil: panggilGemini,
  },
  {
    nama: "ChatGPT",
    model: env("MODEL_CHATGPT", "gpt-5-mini"),
    key: env("OPENAI_API_KEY"),
    hargaInput: Number(env("HARGA_INPUT_CHATGPT", "0")),
    hargaOutput: Number(env("HARGA_OUTPUT_CHATGPT", "0")),
    panggil: panggilChatGPT,
  },
];

// ---------- pemanggil API ----------
async function postJSON(url, headers, body) {
  for (let coba = 1; coba <= 2; coba++) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return data;
    const pesan = data?.error?.message || JSON.stringify(data).slice(0, 300);
    if (coba === 1 && (res.status === 429 || res.status >= 500)) {
      await new Promise((r) => setTimeout(r, 5000));
      continue;
    }
    throw new Error(`HTTP ${res.status}: ${pesan}`);
  }
}

async function panggilClaude(m, promptUser) {
  const d = await postJSON(
    "https://api.anthropic.com/v1/messages",
    { "x-api-key": m.key, "anthropic-version": "2023-06-01" },
    {
      model: m.model,
      max_tokens: MAKS_TOKEN,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: promptUser }],
    }
  );
  return {
    teks: (d.content || []).filter((c) => c.type === "text").map((c) => c.text).join(""),
    tokenInput: d.usage?.input_tokens ?? 0,
    tokenOutput: d.usage?.output_tokens ?? 0,
  };
}

async function panggilGemini(m, promptUser) {
  const d = await postJSON(
    `https://generativelanguage.googleapis.com/v1beta/models/${m.model}:generateContent`,
    { "x-goog-api-key": m.key },
    {
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: "user", parts: [{ text: promptUser }] }],
      generationConfig: { maxOutputTokens: MAKS_TOKEN },
    }
  );
  const parts = d.candidates?.[0]?.content?.parts || [];
  const u = d.usageMetadata || {};
  return {
    teks: parts.filter((p) => !p.thought).map((p) => p.text || "").join(""),
    tokenInput: u.promptTokenCount ?? 0,
    tokenOutput: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0),
  };
}

async function panggilChatGPT(m, promptUser) {
  const d = await postJSON(
    "https://api.openai.com/v1/chat/completions",
    { authorization: `Bearer ${m.key}` },
    {
      model: m.model,
      max_completion_tokens: MAKS_TOKEN,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: promptUser },
      ],
    }
  );
  return {
    teks: d.choices?.[0]?.message?.content || "",
    tokenInput: d.usage?.prompt_tokens ?? 0,
    tokenOutput: d.usage?.completion_tokens ?? 0,
  };
}

// ---------- pemeriksaan otomatis ----------
function parseJSON(teks) {
  try {
    return { obj: JSON.parse(teks), langsung: true };
  } catch {}
  const bersih = teks.replace(/```(?:json)?/gi, "").trim();
  const awal = bersih.indexOf("{"), akhir = bersih.lastIndexOf("}");
  if (awal >= 0 && akhir > awal) {
    try {
      return { obj: JSON.parse(bersih.slice(awal, akhir + 1)), langsung: false };
    } catch {}
  }
  return { obj: null, langsung: false };
}

function periksa(obj, usaha, promptUser) {
  const r = { fieldLengkap: false, produkSesuai: false, indikasiHalusinasi: "" };
  if (!obj) return r;
  r.fieldLengkap =
    typeof obj.profil_usaha === "string" && obj.profil_usaha.length > 0 &&
    typeof obj.slogan === "string" && obj.slogan.length > 0 &&
    Array.isArray(obj.keunggulan) && obj.keunggulan.length >= 3 &&
    Array.isArray(obj.produk) &&
    typeof obj.ajakan_bertindak === "string" && obj.ajakan_bertindak.length > 0;

  const namaOutput = (obj.produk || []).map((p) => String(p?.nama || "").trim().toLowerCase());
  r.produkSesuai =
    namaOutput.length === usaha.produk.length &&
    usaha.produk.every((p) => namaOutput.includes(p.nama.trim().toLowerCase()));

  // Indikasi informasi tambahan yang tidak ada di input (dicek manual tetap perlu)
  const semua = JSON.stringify(obj);
  const temuan = [];
  if (/\brp\.?\s?\d/i.test(semua)) temuan.push("menyebut harga");
  for (const t of semua.match(/\b(19|20)\d{2}\b/g) || [])
    if (!promptUser.includes(t)) temuan.push(`tahun ${t}`);
  if (/(\+62|\b08)\d{6,}/.test(semua.replace(/[\s-]/g, ""))) temuan.push("nomor telepon");
  r.indikasiHalusinasi = [...new Set(temuan)].join(", ");
  return r;
}

const jumlahKata = (obj) =>
  obj ? JSON.stringify(Object.values(obj)).split(/\s+/).filter(Boolean).length : 0;

// ---------- CSV (pemisah ; agar langsung rapi di Excel bahasa Indonesia) ----------
const sel = (v) => {
  const s = String(v ?? "");
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const tulisCSV = (file, baris) =>
  fs.writeFileSync(file, "﻿" + baris.map((b) => b.map(sel).join(";")).join("\r\n"), "utf8");

function bacaCSV(file) {
  const teks = fs.readFileSync(file, "utf8").replace(/^﻿/, "");
  const pemisah = teks.split(/\r?\n/)[0].includes(";") ? ";" : ",";
  const baris = [];
  let b = [], s = "", kutip = false;
  for (let i = 0; i < teks.length; i++) {
    const c = teks[i];
    if (kutip) {
      if (c === '"' && teks[i + 1] === '"') { s += '"'; i++; }
      else if (c === '"') kutip = false;
      else s += c;
    } else if (c === '"') kutip = true;
    else if (c === pemisah) { b.push(s); s = ""; }
    else if (c === "\n") { b.push(s.replace(/\r$/, "")); baris.push(b); b = []; s = ""; }
    else s += c;
  }
  if (s || b.length) { b.push(s); baris.push(b); }
  return baris.filter((x) => x.some((v) => v.trim() !== ""));
}

function teksUntukDinilai(kode, usaha, obj, teksMentah) {
  if (!obj) return `KODE: ${kode}\nUSAHA: ${usaha.nama_usaha}\n\n[OUTPUT TIDAK BISA DIBACA SEBAGAI JSON]\n\n${teksMentah}`;
  const produk = (obj.produk || []).map((p) => `- ${p.nama}: ${p.deskripsi}`).join("\n");
  const unggul = (obj.keunggulan || []).map((k) => `- ${k}`).join("\n");
  return `KODE: ${kode}
USAHA: ${usaha.nama_usaha}

SLOGAN
${obj.slogan}

PROFIL USAHA
${obj.profil_usaha}

KEUNGGULAN
${unggul}

PRODUK
${produk}

AJAKAN BERTINDAK
${obj.ajakan_bertindak}
`;
}

// ---------- jalankan tes ----------
async function jalankanTes() {
  const dataUji = JSON.parse(fs.readFileSync(path.join(DIR, "data-uji.json"), "utf8"));
  const aktif = MODEL.filter((m) => m.key);
  for (const m of MODEL) if (!m.key) console.log(`! ${m.nama} dilewati: API key belum diisi di .env`);
  if (!aktif.length) return console.log("Tidak ada API key. Isi file .env dulu (lihat .env.contoh).");

  fs.mkdirSync(path.join(HASIL, "mentah"), { recursive: true });
  fs.mkdirSync(path.join(HASIL, "untuk-dinilai"), { recursive: true });

  const metrik = [[
    "model", "versi_model", "kasus", "ulangan", "berhasil", "error", "waktu_detik",
    "token_input", "token_output", "biaya_usd", "json_valid_langsung", "json_valid_setelah_dibersihkan",
    "field_lengkap", "produk_sesuai", "indikasi_info_tambahan", "jumlah_kata",
  ]];
  const penilaian = [];
  const kunci = {};

  for (const usaha of dataUji) {
    const promptUser = buatPromptUser(usaha);
    for (let u = 1; u <= ULANGAN; u++) {
      for (const m of aktif) {
        process.stdout.write(`${usaha.id} ulangan ${u} - ${m.nama} ... `);
        const mulai = performance.now();
        let hasil, error = "";
        try {
          hasil = await m.panggil(m, promptUser);
        } catch (e) {
          error = e.message;
        }
        const detik = ((performance.now() - mulai) / 1000).toFixed(2);

        if (!hasil) {
          console.log(`GAGAL (${error})`);
          metrik.push([m.nama, m.model, usaha.id, u, "tidak", error, detik, "", "", "", "", "", "", "", "", ""]);
          continue;
        }
        const { obj, langsung } = parseJSON(hasil.teks);
        const cek = periksa(obj, usaha, promptUser);
        const biaya = m.hargaInput || m.hargaOutput
          ? ((hasil.tokenInput * m.hargaInput + hasil.tokenOutput * m.hargaOutput) / 1e6).toFixed(6)
          : "";

        fs.writeFileSync(path.join(HASIL, "mentah", `${m.nama}_${usaha.id}_u${u}.txt`), hasil.teks, "utf8");
        const barisMetrik = [
          m.nama, m.model, usaha.id, u, "ya", "", detik, hasil.tokenInput, hasil.tokenOutput, biaya,
          langsung ? "ya" : "tidak", obj ? "ya" : "tidak", cek.fieldLengkap ? "ya" : "tidak",
          cek.produkSesuai ? "ya" : "tidak", cek.indikasiHalusinasi || "-", jumlahKata(obj),
        ];
        metrik.push(barisMetrik);
        penilaian.push({ model: m.nama, ulangan: u, usaha, obj, teks: hasil.teks, barisMetrik });
        console.log(`OK ${detik} dtk`);
      }
    }
  }

  // Acak urutan supaya penilai tidak tahu hasil dari model mana (penilaian buta)
  for (let i = penilaian.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [penilaian[i], penilaian[j]] = [penilaian[j], penilaian[i]];
  }
  penilaian.forEach((p, i) => {
    p.kode = "H" + String(i + 1).padStart(3, "0");
    kunci[p.kode] = { model: p.model, kasus: p.usaha.id, ulangan: p.ulangan };
  });
  const lembar = [[
    "kode", "usaha", "kesesuaian_dengan_usaha_1-5", "akurasi_informasi_1-5",
    "kualitas_bahasa_1-5", "daya_tarik_promosi_1-5", "layak_dipakai_tanpa_edit_1-5", "catatan",
  ]];
  for (const p of penilaian) {
    fs.writeFileSync(
      path.join(HASIL, "untuk-dinilai", `${p.kode}.txt`),
      teksUntukDinilai(p.kode, p.usaha, p.obj, p.teks),
      "utf8"
    );
    lembar.push([p.kode, p.usaha.nama_usaha, "", "", "", "", "", ""]);
  }
  lembar.sort((a, b) => (a[0] === "kode" ? -1 : b[0] === "kode" ? 1 : a[0].localeCompare(b[0])));

  tulisCSV(path.join(HASIL, "metrik-otomatis.csv"), metrik);
  tulisCSV(path.join(HASIL, "lembar-penilaian.csv"), lembar);
  fs.writeFileSync(path.join(HASIL, "kunci-model.json"), JSON.stringify(kunci, null, 2), "utf8");

  ringkasMetrik(metrik);
  console.log(`
Selesai. Langkah berikutnya:
1. Buka hasil/untuk-dinilai/ dan baca tiap file (nama model disembunyikan).
2. Isi nilai 1-5 di hasil/lembar-penilaian.csv. JANGAN buka kunci-model.json dulu.
3. Jalankan: node bandingkan-model.mjs rekap`);
}

function ringkasMetrik(metrik) {
  const [kepala, ...data] = metrik;
  const k = (n) => kepala.indexOf(n);
  console.log("\n=== RINGKASAN METRIK OTOMATIS ===");
  for (const nama of [...new Set(data.map((d) => d[0]))]) {
    const b = data.filter((d) => d[0] === nama);
    const ok = b.filter((d) => d[k("berhasil")] === "ya");
    const rata = (kol) => ok.length ? (ok.reduce((s, d) => s + Number(d[k(kol)] || 0), 0) / ok.length) : 0;
    const persen = (kol) => ok.length ? Math.round((ok.filter((d) => d[k(kol)] === "ya").length / b.length) * 100) + "%" : "0%";
    console.log(`\n${nama}`);
    console.log(`  Berhasil dipanggil   : ${ok.length}/${b.length}`);
    console.log(`  Rata-rata waktu      : ${rata("waktu_detik").toFixed(2)} detik`);
    console.log(`  Rata-rata token      : ${Math.round(rata("token_input"))} input / ${Math.round(rata("token_output"))} output`);
    if (ok.some((d) => d[k("biaya_usd")])) console.log(`  Rata-rata biaya      : $${rata("biaya_usd").toFixed(6)} per website`);
    console.log(`  JSON valid langsung  : ${persen("json_valid_langsung")}`);
    console.log(`  Field lengkap        : ${persen("field_lengkap")}`);
    console.log(`  Produk sesuai input  : ${persen("produk_sesuai")}`);
    console.log(`  Ada info tambahan    : ${ok.filter((d) => d[k("indikasi_info_tambahan")] !== "-").length} dari ${ok.length} hasil`);
  }
}

// ---------- rekap nilai manual ----------
// Pemakaian: node bandingkan-model.mjs rekap [nama-file-lembar.csv]
const LABEL = {
  kesesuaian_dengan_usaha: "Kesesuaian dengan usaha",
  akurasi_informasi: "Akurasi informasi",
  kualitas_bahasa: "Kualitas bahasa",
  daya_tarik_promosi: "Daya tarik promosi",
  layak_dipakai_tanpa_edit: "Layak dipakai tanpa edit",
};
const fmt = (x) => x.toFixed(2).replace(".", ",");

function rekap(namaFile = "lembar-penilaian.csv") {
  const fileLembar = path.join(HASIL, namaFile);
  const fileKunci = path.join(HASIL, "kunci-model.json");
  if (!fs.existsSync(fileLembar) || !fs.existsSync(fileKunci))
    return console.log(`File hasil/${namaFile} atau kunci-model.json tidak ditemukan.`);

  const kunci = JSON.parse(fs.readFileSync(fileKunci, "utf8"));
  const [kepala, ...baris] = bacaCSV(fileLembar);
  const kolomNilai = kepala.map((h, i) => [h.trim(), i]).filter(([h]) => h.endsWith("_1-5"));
  const kumpul = {};
  for (const b of baris) {
    const info = kunci[b[0]?.trim()];
    if (!info) continue;
    const nilai = kolomNilai.map(([, i]) => Number(String(b[i] || "").replace(",", ".")));
    if (nilai.some((n) => !n)) continue;
    (kumpul[info.model] ||= []).push(nilai);
  }
  const model = Object.keys(kumpul);
  if (!model.length) return console.log("Lembar penilaian belum diisi lengkap.");

  const rata = {};
  for (const m of model) {
    const kol = kolomNilai.map((_, j) => kumpul[m].reduce((s, n) => s + n[j], 0) / kumpul[m].length);
    rata[m] = { kol, total: kol.reduce((a, b) => a + b, 0) / kol.length };
  }

  const judul = kolomNilai.map(([h]) => LABEL[h.replace("_1-5", "")] || h.replace("_1-5", ""));
  const lebar1 = Math.max(...judul.map((j) => j.length), "Rata-rata total".length, "Kriteria (1-5)".length) + 2;
  const lebarM = Math.max(...model.map((m) => m.length), 6) + 4;
  const garis = "-".repeat(lebar1 + lebarM * model.length);
  const baris1 = (a, nilai) => a.padEnd(lebar1) + nilai.map((v) => v.padStart(lebarM)).join("");

  const urut = [...model].sort((a, b) => rata[b].total - rata[a].total);
  const selisih = urut.length > 1 ? rata[urut[0]].total - rata[urut[1]].total : 0;
  let kesimpulan = "";
  if (urut.length > 1)
    kesimpulan = selisih < 0.2 ? "Penilaiannya sudah selesai. Hasilnya hampir seri:"
      : `Penilaiannya sudah selesai. ${urut[0]} unggul ${fmt(selisih)} poin:`;
  else kesimpulan = "Penilaiannya sudah selesai:";

  console.log("\n" + kesimpulan + "\n");
  console.log(baris1("Kriteria (1-5)", model));
  console.log(garis);
  judul.forEach((j, i) => console.log(baris1(j, model.map((m) => fmt(rata[m].kol[i])))));
  console.log(garis);
  console.log(baris1("Rata-rata total", model.map((m) => fmt(rata[m].total))));
  console.log(`\nJumlah hasil dinilai: ${model.map((m) => `${m} ${kumpul[m].length}`).join(", ")}`);

  const keluaran = [["model", "jumlah_hasil_dinilai", ...kolomNilai.map(([h]) => h.replace("_1-5", "")), "rata_rata_total"]];
  for (const m of model) keluaran.push([m, kumpul[m].length, ...rata[m].kol.map(fmt), fmt(rata[m].total)]);
  const fileRekap = "rekap-" + namaFile.replace(/^lembar-/, "");
  tulisCSV(path.join(HASIL, fileRekap), keluaran);
  console.log(`Tersimpan di hasil/${fileRekap}`);
}

if (process.argv[2] === "rekap") rekap(process.argv[3]);
else jalankanTes().catch((e) => console.error(e));
