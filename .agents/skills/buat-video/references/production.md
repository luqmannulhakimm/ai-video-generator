# Produksi hingga MP4

Kau mengarang cerita, mencari fakta, membina animasi sebenar dan menyemak kualiti. Skrip studio mengurus revisi, masa, fail, kredit dan eksport. Jangan berhenti selepas menyediakan skrip renderer. Jalankan produksi yang diminta dan semak hasil sebenar.

## 1. Mulakan sekali

Ikut [setup](setup.md) untuk root, status dan suara. Selepas topik dan mod diketahui, tulis permintaan unik ke `.buat-video/requests/<uuid>.json` dan jalankan `studio start --input FILE`. Jangan gunakan satu fail request bersama. Contoh

```json
{"topic":"Kenapa jalan nampak basah bila panas?","mode":"approval","duration":"best","seconds":35,"angle":"Ikut cahaya dari langit hingga mata pemandu."}
```

`mode` ialah `approval` atau `persistence`. Untuk Auto beri `duration:"best"` serta `seconds` bulat positif. Untuk tempoh sendiri beri `duration:"custom"` dan `seconds` atau gunakan nombor saat terus. Nilai default diwarisi. Jika sumber sudah mempunyai sari kata kekal, gunakan `subtitle:"sidecar"` supaya teks tidak bertindih. Untuk satu video, tambah hanya medan yang berubah seperti `voice`, `character` atau `platform`. Jangan ubah default. Projek mendapat snapshot tetapan, watak dan memori. Guna slug yang dipulangkan untuk semua perintah.

`SRC` bermaksud `studio/src/videos/SLUG`. `MEDIA` bermaksud `studio/public/videos/SLUG`. `FILE` bermaksud laluan relatif root dengan pemisah /, termasuk di Windows. Gunakan alat penulisan fail UTF-8. `studio status SLUG` menunjukkan peringkat terkini. Simpan kod animasi khusus di `SRC/render/` dan fail kerja di MEDIA.

## 2. Skrip dan storyboard

1. `draft-script` — Tulis `SRC/brief.md` merangkumi sasaran, sudut, platform, bahasa, suara, durasi, watak dan keputusan visual. Padankan dakwaan dengan sumber yang sah serta tarikh. Nyatakan andaian fiksyen. Tulis hanya narasi penuh di `SRC/script.md`. Gunakan bahasa semula jadi, pembuka kuat, satu idea pada satu masa dan penutup jelas. Semak kecukupan masa dan jeda.
2. `review-script` — Ambil REV daripada status. Dalam Approval, tunjuk skrip penuh, suara, durasi dan pautan brief. Tanya **“Luluskan skrip atau nak ubah?”** dan tunggu. Selepas persetujuan versi ini sahaja, `studio approve-script SLUG REV`. Dalam Persistence, semak sendiri fakta, kesesuaian bahasa, masa dan aliran, baiki, semak revisi dan jalankan `studio auto-script SLUG REV` tanpa tanya.
3. `build-board` — Cipta `SRC/scenes.json` mengikut aksi. Setiap babak ada `ms` integer positif, `vo` (kosong untuk jeda), `visual` dan `camera`. Jumlah ms tepat dengan sasaran. Gabungan narasi sepadan dengan skrip termasuk tanda baca. Tetapkan subjek, pose, perubahan aksi, peralihan, komposisi, pencahayaan dan gerakan kamera. Contoh satu elemen

```json
{"ms":3200,"vo":"Nampak air tu?","visual":"Pantulan langit berkilau di atas jalan. Kereta makin dekat.","camera":"Jejak rendah di belakang tayar."}
```

4. Jalankan `studio board SLUG`. Jika `storyboard.md` telah disunting pengguna, arkibkan salinan dan selaraskan perubahan ke `scenes.json` sebelum bina semula. `review-board` — Approval memaparkan jadual penuh masa, narasi, visual dan kamera dengan pautan fail. Tanya **“Luluskan dan hasilkan video atau ubah babak?”** dan tunggu. Selepas diluluskan, `studio approve-board SLUG REV`. Persistence semak kesinambungan dan masa kemudian `studio auto-board SLUG REV`. Gunakan revisi storyboard yang baru disemak.
5. Setiap pindaan skrip atau brief mengulang semakan skrip. Pindaan visual sahaja mengulang storyboard. Jika versi berubah, jangan luluskan semakan lama. Arahan `approved` menandakan storyboard lengkap. Terus ke `studio status SLUG` dan produksi kecuali skop tamat di sini.

## 3. Narasi

`ready-to-produce` — Baca `studio project SLUG`, skrip dan brief. Pastikan renderer serta aset boleh digunakan. Jika pengguna menyediakan rakaman sedia ada, semak suara dan skrip, kemudian terus ke **Lampirkan audio** tanpa memanggil penyedia. Untuk rakaman tempatan tanpa ID penyedia, gunakan nama yang diberikan dan ID projek tempatan unik bermula dengan `local_` semasa start dan attach. Jangan hantar ID itu ke ElevenLabs. Sebelum langkah berbayar, sahkan ID suara semasa melalui [setup](setup.md). Gunakan ID dan model projek. Jangan menggantikan suara atau anggap harga berdasarkan panjang teks sahaja. Hormati izin, anggaran penyedia dan had per video, termasuk jika pengguna memilih Persistence.

Pilih satu laluan mengikut akses. Laluan yang berlainan berkongsi rekod perbelanjaan. Jangan menghantar cubaan berbayar kedua hanya kerana panggilan pertama lambat.

- **ElevenLabs MCP dalam chat** — Cari `creative_generate_speech`, harga dengan `estimate_only:true` jika tersedia. Semak kos dan apa-apa keperluan pengesahan penyedia. Untuk permintaan sebenar yang dibenarkan, jalankan `studio voice-begin SLUG --credits N` dahulu menggunakan anggaran. Kemudian hantar teks tepat dan ID suara sekali sahaja melalui MCP. Simpan ID flow dan session di MEDIA. Semak `creative_get_flow_run_status` mengikut selang yang diberi. Ambil audio siap melalui hasil yang tersedia dan dibenarkan oleh pembekal. Jangan dedahkan pautan bertandatangan dalam jawapan. Simpan rakaman asal dan lampirkan seperti di bawah.
- **Jambatan Codex CLI** — Jika alat tidak kelihatan dalam chat tetapi disambungkan ke Codex, `studio mcp-verify SLUG`, `studio mcp-estimate SLUG`, kemudian `studio mcp-speak SLUG --credits N` selepas mengesahkan syarat yang sama. Arahan ini sendiri menanda permintaan pending. Guna `studio mcp-status SLUG` hingga siap atau gagal. Jika respons hanya menyediakan rujukan, guna ID dengan alat hos yang dibenarkan untuk mengambil audio. Simpan hasil ke MEDIA kemudian lampirkan sekali.
- **API dengan kunci persekitaran pilihan pengguna** — `studio api-verify SLUG` kemudian `studio tts SLUG --credits N` menggunakan [API berserta masa sebutan](https://elevenlabs.io/docs/api-reference/text-to-speech/convert-with-timestamps). Arahan tts merekodkan permintaan, menyimpan audio serta penjajaran dan melampirkannya. Jangan panggil voice-begin dahulu. Jika kos tidak diketahui, buang `--credits N` hanya jika tiada had dan izin memang meliputi penggunaan itu. Jika penyedia menyatakan pengesahan diperlukan, tunggu persetujuan untuk kos tersebut. Mod Persistence hanya melangkau kelulusan kreatif.
- **Lampirkan audio** — `studio attach SLUG --file MEDIA/take.mp3 --input FILE`. Kandungan FILE ialah `{"voice":{"name":"nama sebenar","voice_id":"id_sebenar"}}`. Untuk rakaman yang memang sedia ada dan sesuai dengan skrip, tambah `"existing":true`. Jika ada, beri `--alignment MEDIA/alignment.json` dengan medan `characters`, `character_start_times_seconds`, `character_end_times_seconds`. Jangan label rakaman baharu sebagai existing.

`recording-pending` — Semak resit dan sejarah dahulu. Jangan jana semula. Jika aliran berjaya, dapatkan dan lampirkan hasilnya. Jika fail respons API telah disimpan, tts boleh menyambung dari salinan itu. Hanya selepas memastikan tiada caj dan tiada hasil, gunakan `studio voice-clear SLUG ID --confirmed` dengan ID pending untuk membuka satu percubaan baharu. Jika caj kabur, kekalkan rekod, beritahu satu halangan dan simpan kemajuan. Untuk `repair-audio` pulihkan rakaman asal yang sepadan dengan checksum.

## 4. Animasi setiap babak

1. `prepare-media` — `studio prepare SLUG` melaras tempo dalam julat munasabah, menyediakan WAV narasi, sari kata dan `MEDIA/production/shots.json` dengan bilangan bingkai setiap babak. Jika tempo terlalu jauh, jangan potong perkataan. Semak suntingan jeda dan skrip. Semak sebutan dan masa sebenar. Jika tiada masa perkataan, anggaran ikut storyboard perlu diperiksa dengan audio. Jangan tukar teks yang diluluskan.
2. `render-scenes` — Muat `studio status SLUG`. Bina hanya klip `todo`. Sediakan aset asli, watak dan persekitaran mengikut brief. Bina adegan berlapis dengan gerakan subjek, pose, reaksi, pencahayaan, kedalaman, kamera dan fizik yang sesuai. Gunakan Blender untuk geometri kompleks, Skia atau Python untuk animasi 2D, Swift/Metal jika tersedia atau renderer lain mengikut projek. Elak persembahan slaid, regangan imej atau penanda sementara. Jaga rupa watak merentas babak, arah pandang, skala dan ruang sari kata. Periksa renderer menggunakan satu bingkai dahulu.
3. Untuk animasi 2D, tulis modul Python projek yang mengimport `animate` dari `<folder skill>/scripts/animator.py` melalui sys.path. Fungsi `draw(shot, seconds, progress, width, height)` perlu melukis setiap bingkai sebagai PIL.Image mengikut animasi khusus cerita. Jalankan `animate(plan_path, nombor_babak, draw)` menggunakan interpreter runtime. Ia menulis `MEDIA/production/source-N.mp4`. Untuk Blender atau renderer lain, ikut saiz, fps dan bilangan bingkai dalam plan yang sama. Jangan jalankan skrip yang tak disemak.
4. Untuk setiap klip siap, terus jalankan `studio scene SLUG N --file MEDIA/production/source-N.mp4` atau beri fail sumber lain dalam root. N bermula dari 1. Semak visual sebelum menanda babak selesai. Jika rakaman atau babak berubah, semak semula status dan hasilkan semula yang terjejas. Jangan tunggu semua babak siap sebelum simpan kemajuan.
5. Sediakan `MEDIA/music.wav` dan `MEDIA/sfx.wav` sepanjang video jika dipilih. Gunakan bahan yang dibenarkan. Jika kulit dipilih, reka tajuk pendek dan komposisi khas di `MEDIA/cover.png` bersaiz video. Tanpa kulit tersuai, renderer mengekstrak bingkai. Tulis `SRC/caption.md` berasingan apabila diminta, pastikan sumber, CTA dan gaya sesuai. Jika tiada, renderer menggunakan tajuk, skrip dan CTA. Jenama, logo dan gaya ikut tetapan.

## 5. Eksport

- `ready-to-render` — `studio render SLUG` menggabungkan klip, narasi, muzik, sari kata dan fail sampingan di staging. Ia menyahkod semua bingkai, menyemak resolusi, masa, audio dan bingkai hitam. Jika gagal, betulkan sumber yang terlibat dan ulang langkah itu.
- `inspect` — Semak fail `qa.review` dengan alat paparan imej, dengar audio dan sahkan padanan sari kata dengan narasi, susun atur, warna dan kesinambungan watak. Periksa juga pembuka, penutup dan kulit. Tiada semakan pengguna tambahan diperlukan. Jika kurang baik, baiki dan render semula. Gunakan `studio publish SLUG REVIEW_ID` dengan ID keluaran render yang diperiksa. Jika `publishing` selepas gangguan, baca ID daripada `.buat-video/work/SLUG-REV/review.json` dan ulang publish yang sama.
- `exported` — `studio verify-output SLUG` dan sahkan pautan fail sebenar. Utamakan MP4 dan pautan folder. Persistence tidak perlu menghantar dokumen kerja. `repair-export` — semak checksum, pulihkan fail asal atau pilih versi baharu. Jangan menimpa keluaran lama.
- Satu video satu folder, `output/<Tajuk>/`. Bagi tajuk berulang gunakan folder versi yang diberikan oleh studio. Jangan tulis terus ke akar output. Tiada muat naik sosial. Tutup sesi menyimpan checkpoint untuk sambungan seterusnya, tanpa kerja latar automatik.
