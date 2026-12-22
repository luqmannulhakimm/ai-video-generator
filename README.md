# AI Video Generator

Skill Codex untuk menghasilkan video daripada satu topik. Pilih idea dalam chat, bina skrip dan animasi, kemudian dapatkan MP4 dengan narasi dan sari kata. Setiap video mempunyai folder sendiri. Tetapan, watak dan kemajuan disimpan secara tempatan dalam SQLite.

## Mula dalam tiga langkah

**1. Pasang keperluan.** Gunakan Codex dengan sokongan skill, [Git](https://git-scm.com/downloads), [Node.js LTS](https://nodejs.org/en/download) 22.13+ dengan `node:sqlite` dan [Python](https://www.python.org/downloads/) 3.9+ dengan pip dan venv. Pada Windows pastikan `py -3` boleh digunakan. Untuk macOS dan Linux gunakan `python3`.

**2. Clone dan pasang.** Perintah yang sama boleh digunakan dalam PowerShell dan Terminal.

```sh
git clone https://github.com/luqmannulhakimm/ai-video-generator.git
cd ai-video-generator
node install.mjs
```

Pemasang menyalin skill ke `$CODEX_HOME/skills/buat-video` atau `~/.codex/skills/buat-video`. Jika hanya mahu guna dalam clone, buka folder repo dalam Codex. Skill projek sudah ada dalam `.agents/skills/buat-video/`.

**3. Buka sesi Codex baharu** dalam folder pilihan untuk studio dan taip `$buat-video setup`. Pilih root studio, semak alatan dan tentukan suara. Jika folder belum ada, beri laluan yang dikehendaki kepada Codex. Setup mencipta folder yang hilang dan boleh diulang. Gunakan root ini untuk membuka semula studio.

Untuk memasang sambil mencipta root kosong, gantikan langkah `node install.mjs` dengan `node install.mjs --root "../Studio Video"`. Untuk naik taraf kemudian, gunakan `git pull --ff-only` dan `node install.mjs --update`. Naik taraf menyimpan salinan pemasangan lama. Pilih `--dest` jika mahu menetapkan direktori pemasangan khusus.

## Guna dalam chat

Taip **AI Video Generator** atau **`$buat-video`**. Jika pemilih interaktif tiada, balas dengan nombor atau teks biasa.

| Menu | Apa yang boleh dibuat |
| --- | --- |
| 1. Buat video | Masukkan tajuk sendiri, pilih idea tersimpan atau cari topik termasuk trend Malaysia. |
| 2. Sambung projek | Semak revisi dan sambung daripada langkah atau babak yang masih diperlukan. |
| 3. Watak | Cipta watak, simpan aset dan versi atau pilih watak default. |
| 4. Setup | Urus root, suara, kredit, bahasa, platform, tempoh, gaya dan hasil eksport. |
| 5. Memori | Lihat, ubah, lupakan atau eksport pilihan dan idea. |
| 6. Sejarah & output | Semak projek, buka MP4 atau buat versi baharu. |

**Approval** memberi dua tempat untuk menyemak kerja. Luluskan skrip, kemudian storyboard. Produksi diteruskan hingga MP4.

**Persistence** membolehkan Codex menyemak sendiri dan terus menghasilkan MP4. Ia masih mematuhi ketersediaan alat, had kredit dan izin penggunaan. Kedua-dua mod menyimpan kemajuan. Buka semula sesi untuk menyambung selepas gangguan.

Contoh permintaan dalam chat

```text
$buat-video cari topik sains harian di Malaysia
$buat-video Kenapa jalan nampak basah bila panas? 30 saat, Approval
$buat-video 45 saat tentang gerhana, terus siap
$buat-video sambung projek gerhana
$buat-video cipta watak baharu untuk siri sains
```

## Narasi dan render

- Pilih suara daripada akaun [ElevenLabs MCP](https://elevenlabs.io/docs/eleven-api/resources/mcp-server) sendiri. Carian suara semasa setup menggunakan akses baca sahaja. Penjanaan suara boleh menggunakan kredit. Pilihan lain ialah [API dengan masa sebutan](https://elevenlabs.io/docs/api-reference/text-to-speech/convert-with-timestamps) melalui pemboleh ubah persekitaran `ELEVENLABS_API_KEY` yang telah disediakan pengguna. Jangan masukkan kunci dalam chat atau fail projek.
- Rakaman sendiri yang sepadan dengan skrip juga boleh digunakan secara offline. Berikan kepada Codex semasa membuat video. Tiada keperluan akaun ElevenLabs untuk rakaman yang sudah tersedia.
- Setup boleh menyediakan FFmpeg melalui imageio-ffmpeg dan Pillow dalam persekitaran Python khusus untuk root itu. Apabila menggunakan persekitaran sedia ada, tetapkan `BUAT_VIDEO_PYTHON` ke interpreter yang mempunyai pakej tersebut. Binari FFmpeg alternatif boleh dipilih melalui `FFMPEG`.
- Codex mengarang skrip dan menghasilkan kod serta aset animasi mengikut babak. Renderer 2D menggunakan Pillow. Projek 3D mungkin memerlukan Blender atau alat tambahan pada mesin pengguna. Perintah studio mengurus semakan, penyelarasan audio, klip, eksport dan ujian fail. Carian trend semasa memerlukan akses carian web.
- [Panduan setup](.agents/skills/buat-video/references/setup.md) · [Cari topik](.agents/skills/buat-video/references/ideas.md) · [Watak dan memori](.agents/skills/buat-video/references/memory.md) · [Produksi](.agents/skills/buat-video/references/production.md)

## Folder studio

```text
Studio Video/
├── .buat-video/
│   ├── studio.sqlite
│   ├── characters/
│   ├── brand/
│   ├── backups/
│   └── work/
├── studio/
│   ├── src/videos/<slug>/
│   └── public/videos/<slug>/
└── output/
    └── Tajuk video/
        ├── Tajuk video.mp4
        ├── Tajuk video.srt
        ├── Narator - Tajuk video.wav
        ├── Tajuk video - Kulit.png
        └── Tajuk video - Kapsyen.md
```

Hasil sampingan boleh dimatikan. Tajuk berulang dapat folder versi seperti `Tajuk video (v2)/`. Fail sumber dan semakan kekal dalam studio. Sandarkan keseluruhan root jika mahu memindahkan studio ke komputer lain.

Pemasang hanya memasukkan kod dan panduan. Tiada akaun, suara, sejarah atau contoh video pengguna dibekalkan. Gunakan root data berasingan daripada repo untuk memudahkan sandaran. Jika root di dalam projek Git lain, pastikan folder data itu dikecualikan daripada Git juga.

## Ujian untuk penyumbang

```sh
node --test tests/studio.test.mjs
```

Untuk ujian video penuh, sediakan runtime melalui setup. Jika runtime berada di root lain, tetapkan `BUAT_VIDEO_PYTHON` kepada laluan mutlak interpreter itu.

```sh
STUDIO_MEDIA_TESTS=1 node --test tests/studio.test.mjs
```

Dalam PowerShell

```powershell
$env:STUDIO_MEDIA_TESTS = '1'
node --test tests/studio.test.mjs
```

Ujian menggunakan folder sementara, suara ujian sintetik dan animasi asal ringkas. Tiada panggilan berbayar. Semak juga [arahan skill](.agents/skills/buat-video/SKILL.md) jika mahu mengubah aliran chat.
