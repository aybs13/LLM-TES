# Tes Perbandingan Claude vs Gemini vs ChatGPT

Tes ini mengirim **data UMKM yang sama** dan **prompt yang sama** ke tiga model AI,
lalu membandingkan hasilnya dari dua sisi:

1. **Metrik otomatis** (dihitung script): waktu respons, jumlah token, biaya,
   kepatuhan format JSON, kelengkapan field, kesesuaian produk, dan indikasi
   informasi tambahan yang tidak ada di data (harga, tahun, nomor telepon).
2. **Penilaian kualitas konten** (dinilai manusia, secara buta): kesesuaian dengan
   usaha, akurasi, kualitas bahasa, daya tarik promosi, dan kelayakan pakai.

## Isi folder

| File | Fungsi |
|---|---|
| `bandingkan-model.mjs` | Script utama |
| `prompt.js` | Prompt yang dikirim ke semua model. **Ganti dengan prompt asli aplikasimu.** |
| `data-uji.json` | 3 data UMKM contoh (kopi, tenun, kuliner). Bisa diganti data responden asli. |
| `.env.contoh` | Contoh pengaturan API key, versi model, dan harga |

## Cara menjalankan

Butuh **Node.js 18 atau lebih baru**. Tidak perlu `npm install`.

1. Salin `.env.contoh` menjadi `.env`, lalu isi ketiga API key:
   - Claude: console.anthropic.com
   - Gemini: aistudio.google.com
   - ChatGPT: platform.openai.com
2. Cek nama model terbaru di dokumentasi masing-masing, lalu sesuaikan
   `MODEL_...` di `.env`. Pilih kelas yang setara (sama-sama model ringan/murah).
3. (Opsional) Isi harga per 1 juta token dari halaman harga resmi.
4. Jalankan:
   ```
   node bandingkan-model.mjs
   ```
   Default-nya 3 kasus × 3 ulangan × 3 model = **27 panggilan API**. Biayanya kecil,
   tapi pastikan tiap akun punya saldo/kuota.

## Hasil (folder `hasil/`)

| File | Isi |
|---|---|
| `metrik-otomatis.csv` | Semua metrik per model, per kasus, per ulangan |
| `untuk-dinilai/H001.txt` dst. | Hasil konten yang sudah dirapikan, **tanpa nama model** |
| `lembar-penilaian.csv` | Lembar untuk diisi nilai 1–5 |
| `kunci-model.json` | Kunci kode → model. **Jangan dibuka sebelum selesai menilai.** |
| `mentah/` | Output asli tiap model, untuk bukti/lampiran |

## Menilai kualitas konten

1. Baca tiap file di `untuk-dinilai/`. Kodenya diacak, jadi kamu tidak tahu itu hasil model mana.
2. Isi nilai 1–5 di `lembar-penilaian.csv` (bisa dibuka di Excel):

| Kriteria | Pertanyaan |
|---|---|
| Kesesuaian dengan usaha | Apakah isinya cocok dengan usaha ini? |
| Akurasi informasi | Apakah ada informasi yang dikarang/salah? (5 = tidak ada sama sekali) |
| Kualitas bahasa | Apakah Bahasa Indonesianya benar, wajar, dan mudah dipahami? |
| Daya tarik promosi | Apakah slogan dan teksnya menarik bagi calon pelanggan? |
| Layak dipakai tanpa edit | Apakah pemilik usaha bisa langsung memakainya? |

   Lebih baik lagi kalau penilainya 2–3 orang (misalnya teman atau pelaku UMKM),
   supaya hasilnya tidak bergantung pada selera satu orang.
3. Simpan file (tetap format CSV), lalu jalankan:
   ```
   node bandingkan-model.mjs rekap
   ```
   Rata-rata nilai per model tersimpan di `hasil/rekap-penilaian.csv`.

## Cara memakai hasilnya di proposal/seminar

Buat satu tabel ringkas, misalnya:

| Aspek | Claude | Gemini | ChatGPT |
|---|---|---|---|
| JSON valid langsung | …% | …% | …% |
| Produk sesuai input | …% | …% | …% |
| Rata-rata waktu respons | … dtk | … dtk | … dtk |
| Biaya per website | $… | $… | $… |
| Nilai kualitas konten (1–5) | … | … | … |

Lalu jawab penguji dengan angka: *"Saya menguji ketiga model dengan prompt dan data
yang sama, masing-masing 9 kali. Claude menghasilkan JSON valid …%, dengan nilai
kualitas konten …"*. Kalau ternyata model lain lebih unggul di aspek tertentu,
sampaikan dengan jujur dan jelaskan kenapa Claude tetap dipilih berdasarkan
pertimbangan keseluruhan.

## Catatan

- Ketiga model dipanggil tanpa mode JSON khusus, supaya yang diuji adalah
  kemampuan mengikuti instruksi dari prompt yang sama.
- Pemeriksaan "info tambahan" hanya indikasi otomatis. Tetap cek manual saat menilai akurasi.
- Jangan unggah file `.env` ke GitHub.


## Hasil Tes Awal (Desember 2026)

Tes dijalankan dengan 3 data UMKM contoh di Toraja Utara (kopi, tenun, kuliner), masing-masing diulang 3 kali per model dengan prompt yang sama. ChatGPT belum diuji.

| Aspek | Claude (claude-haiku-5-5) | Gemini (gemini-flash-latest) |
|---|---|---|
| Berhasil dipanggil | 9/9 | 9/9 |
| JSON valid langsung | 100% | 100% |
| Field lengkap | 100% | 100% |
| Nama produk sesuai input | 100% | 100% |
| Info yang dikarang (harga/tahun/nomor) | 0 | 0 |
| Rata-rata waktu respons | ±4,5 detik | ±53,6 detik |
| Rata-rata token output | ±930 | ±1.260 |

Kedua model sama-sama patuh pada format dan data input. Perbedaan terbesar ada pada kecepatan: Claude sekitar 12 kali lebih cepat dengan pengaturan bawaan masing-masing model. Penilaian kualitas konten oleh penilai manusia masih berlangsung.

## Tips Tambahan

### Merekap lembar penilaian lain

Perintah `rekap` bisa diberi nama file kalau ada beberapa lembar penilaian, misalnya satu file per penilai:

```
node bandingkan-model.mjs rekap lembar-penilaian-budi.csv
```

File harus berada di folder `hasil/`. Rekapnya tersimpan sebagai `hasil/rekap-penilaian-budi.csv`, dan tabel perbandingan langsung tampil di terminal.

### Catatan untuk ChatGPT (OpenAI)

- Model lama seperti `gpt-5-mini` sudah dihentikan. Gunakan model yang masih aktif, misalnya `gpt-6.1-terra`.
- API OpenAI memakai saldo terpisah dari langganan ChatGPT Plus. Kalau muncul error `429 ... no credits remaining`, isi saldo di platform.openai.com atau kosongkan `OPENAI_API_KEY` untuk melewati ChatGPT.
