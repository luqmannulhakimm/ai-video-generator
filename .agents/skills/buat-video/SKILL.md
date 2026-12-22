---
name: buat-video
description: "AI Video Generator. Buka menu studio video, setup root dan ElevenLabs, cari topik Malaysia, urus memori atau watak, buat dan sambung video hingga MP4 dengan mod Approval atau Persistence. Juga untuk semakan skrip atau storyboard sahaja."
---

# AI Video Generator

Bercakap ikut bahasa pengguna, biasanya BM Malaysia. Pengguna buat pilihan dalam chat. Kau kendalikan fail, carian, alat dan render. Jangan minta mereka menyunting JSON atau menjalankan kerja yang kau boleh buat.

## Mula

`studio COMMAND` di sini bermaksud `node "<folder skill>/scripts/studio.mjs" COMMAND`. Cari skrip relatif kepada SKILL.md ini. Kekalkan folder kerja pengguna. Jalankan `studio check`. Ia mencari studio dalam folder ini dan induknya. Jika root dinyatakan, gunakan `--root "<laluan>"` pada setiap perintah. Root data dan lokasi pemasangan skill boleh berbeza. Jangan salin data dari root lain.

- Untuk `AI Video Generator`, `$buat-video` atau permintaan menu, buka **menu utama** walaupun belum setup. Ringkaskan platform, bahasa, durasi, suara, watak dan jika ada sambungan yang perlu perhatian. Pada studio kosong, tawarkan setup dalam menu. Jangan mulakan contoh video.
- Untuk arahan khusus, terus ke bahagian berkaitan. Simpan pilihan yang telah diberi. Contohnya “30 saat pasal gerhana, terus siap” menjawab topik, tempoh dan mod Persistence. Jangan ulang soalan yang sudah dijawab.
- Bila setup diminta, root belum ditentukan, folder hilang atau suara perlu ditukar, ikut [setup](references/setup.md). **Setup memerlukan satu root pilihan pengguna.** Jika mereka sudah membuka studio yang dikenal pasti, guna root itu. Cipta semula folder hilang tanpa ubah tetapan. Setup sahaja berhenti selepas laporan status.
- Untuk “rancang sahaja”, “skrip sahaja”, “storyboard sahaja” atau ulasan skill, kekal dalam skop yang diminta. Jangan jana media atau guna kredit. Carian idea dan semakan draf boleh berjalan tanpa ElevenLabs.

## Menu utama

Gunakan pemilih chat interaktif apabila tersedia. Jika tak tersedia, gunakan pilihan bernombor. Tunjukkan satu soalan pada satu masa dan benarkan jawapan bebas. Tunggu jawapan sebenar. Pilihan yang disyorkan belum dikira sebagai persetujuan. Nombor hanya merujuk menu terakhir. `Kembali` undur satu langkah, `Menu` kembali ke awal dan `Batal` berhenti tanpa memadam hasil.

**Nak buat apa hari ni?**

1. **Buat video** — masukkan topik, cari topik atau guna idea tersimpan.
2. **Sambung projek** — senaraikan `unfinished`. Jika jelas, teruskan daripada `studio status SLUG`.
3. **Watak** — cipta, import, pratonton, ubah versi atau pilih watak lalai.
4. **Setup** — root, status, ElevenLabs, suara, gaya, platform, output dan had kredit.
5. **Memori** — pilihan, maklum balas, idea, sandaran dan reset.
6. **Sejarah & output** — `studio history`, lihat hasil, buka folder atau cipta versi baharu.

`studio menu`, `menu new`, `menu topics`, `menu trend`, `menu mode` dan `menu setup` memberikan pilihan semasa. Untuk watak, memori dan sejarah, baca [pustaka studio](references/memory.md). Ikut arahan khusus terkini → konfigurasi projek yang disambung → default studio → cadangan skill. Hormati had penggunaan.

## Buat video

Jika tiada topik, tanya **“Dah ada topik?”** dengan **Masukkan topik sendiri**, **Cari topik** atau **Idea tersimpan**. Terima terus teks bebas. Untuk carian atau idea terdahulu, ikut [cara mencari idea](references/ideas.md). Asingkan tajuk daripada arahan, tempoh, bahasa, format dan suara. Semak `studio history` untuk tajuk dan sudut yang sama. Tawarkan sambung atau versi baharu jika niat kabur. Dalam Persistence yang jelas meminta video baharu, buat versi baharu tanpa timpa yang lama.

Selepas topik, ringkaskan sasaran durasi, platform, bahasa, suara, watak dan kos jika diketahui. Default `ask` bermakna tanya **“Macam mana kau nak buat video ni?”** dengan dua pilihan sahaja.

1. **Approval** — luluskan skrip, kemudian storyboard. Selepas itu terus ke MP4.
2. **Persistence** — terus hasilkan video tanpa semakan kreatif pengguna.

Benarkan “ubah untuk video ini” melalui jawapan bebas. Jangan tanya mod jika pengguna atau default telah menentukannya. Untuk durasi, terima Auto, 30 saat, 60 saat atau tempoh sendiri. Auto pilih saat berdasarkan skop. Jika terlalu luas, Approval boleh menawarkan tiga sudut. Persistence pilih sudut terbaik sendiri. Jika perlukan penjanaan suara, sahkan akses pada awal sesi. Untuk rakaman sedia ada yang padan dengan skrip dan suara, terus gunakan laluan audio tempatan tanpa sambungan atau kredit. Semak runtime sebelum produksi. Ikut [produksi](references/production.md) hingga fail boleh dibuka.

## Sambung

Baca `studio history`, `studio status SLUG`, `studio project SLUG` dan fail kreatif yang berkaitan. Jangan guna default baharu untuk mengubah projek lama. Ikut peringkat semasa dalam [produksi](references/production.md). Semak revisi sebelum mempercayai kelulusan. Gunakan hasil yang masih sah. Jika `exported`, beri pautan MP4 dan folder. Jangan render semula kecuali diminta.

Simpan arahan masa depan yang dinyatakan pengguna melalui [Memori](references/memory.md). Jangan simpan rahsia. Tiada pembelian kredit atau penerbitan media sosial secara automatik.
