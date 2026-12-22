# Setup studio

## Root dan pemasangan

1. Panggil `studio check` dari folder pengguna. Jika Node tiada, bantu pasang [Node.js LTS](https://nodejs.org/en/download) dengan `node:sqlite` (22.13+). Git memudahkan clone dan kemas kini. Tiada keperluan GitHub untuk menggunakan skill yang telah dipasang.
2. Jika belum ada studio dan pengguna belum menyatakan lokasi, tanya **“Folder mana nak dijadikan root studio?”** dengan **Guna folder yang dibuka** (paparkan laluan penuh) atau **Pilih folder lain**. Terima laluan mutlak Windows, macOS atau Linux. Simpan topik sementara. Jangan pilih folder pemasangan skill, akar cakera atau direktori akaun sebagai lalai. Jangan gabungkan studio berlainan.
3. Selepas pilihan jelas, panggil `studio setup --root "<root>"`. Jika menggunakan root lain, kekalkan argumen itu untuk semua perintah dan buka sesi seterusnya dalam root ini. `setup` mencipta root, folder hilang, SQLite dan mengimport profil serta semakan lama sekali. Selamat diulang. Untuk studio lama, guna projek dan suara tersimpan. Jangan pindahkan fail rata tanpa permintaan pengguna.
4. Semak `studio check`. Folder standard ialah `.buat-video/{requests,brand,characters,work,backups}`, `studio/src/videos`, `studio/public/videos` dan `output`. Selain itu ada folder output tersuai jika dipilih. Jika folder hilang ulang `setup --root`. Jika fail menghalang folder atau ada symlink, jangan timpa. Betulkan laluan.
5. Jika ujian render gagal kerana pakej, jalankan `studio runtime`. Ia bina persekitaran Python sendiri dalam `.buat-video/runtime` dan pasang keperluan daripada skill. Perlu Python 3.9+ dengan venv dan pip, `py -3` di Windows atau `python3` di macOS/Linux. Guna `BUAT_VIDEO_PYTHON` untuk interpreter terurus yang sedia lengkap dan `FFMPEG` untuk binari lain. Semak klip ujian H.264, AAC dan sari kata melalui `check`. Untuk visual khusus uji juga Blender, Skia atau alat yang dipilih. Kemampuan satu renderer tidak menjamin renderer lain.

Semua `--input FILE` menerima laluan relatif root, UTF-8. Gunakan fail berlainan bagi setiap kerja, misalnya `.buat-video/requests/<uuid>.json`. Jana ID baharu. Gunakan alat sunting fail, elakkan interpolasi teks mentah dalam shell. `--input -` membaca JSON daripada stdin. Panggil melalui argv bagi laluan dan data pengguna. Paparkan keputusan dalam bahasa biasa.

## ElevenLabs

- Cari sambungan pengguna melalui alat aktif atau alat tertangguh. Uji dengan senarai suara baca sahaja seperti `creative_list_voices` atau `voices_list_mine`. Bandingkan ID, bukan hanya nama. Jika akses terus tak tersedia, cuba `studio mcp-verify` untuk suara lalai atau `studio mcp-verify SLUG` untuk suara projek. Untuk carian gunakan `studio mcp-search --input FILE` dengan `{"search":"nama atau gaya"}`. Jambatan ini menggunakan Codex CLI dan server bernama `elevenlabs`. Ia memerlukan projek yang dipercayai dan sokongan MCP app-server. Gunakan alat hos jika CLI tidak menyokongnya.
- Jika tiada sambungan, bantu sambung [MCP ElevenLabs](https://elevenlabs.io/docs/eleven-api/resources/mcp-server). Elakkan pendua. Jika pengguna mahu, tambah dengan `codex mcp add elevenlabs --url https://api.elevenlabs.io/v1/mcp` kemudian `codex mcp login elevenlabs`. Kekalkan endpoint serantau yang telah ditetapkan. Biarkan pengguna selesaikan OAuth. Sesi baharu mungkin diperlukan. Semak semula akses. Jangan minta kunci dalam chat.
- Pilihan lain jika pengguna sudah menyediakan `ELEVENLABS_API_KEY` untuk endpoint API biasa ialah `studio api-verify` atau `studio api-verify SLUG`. Rahsia kekal dalam persekitaran proses. Jangan salin ke studio, SQLite atau repo.
- Jika ada suara tersimpan dan ID sepadan, gunakan semula. Untuk akaun baharu, cari pilihan BM (`ms`) dan paparkan 2–3 hasil sebenar, gaya dan pratonton tersedia, serta **Cari suara lain**. Bezakan ID jika nama serupa. Jangan andaikan suara tertentu ada pada setiap akaun. Tunggu pilihan. Tiada ujian audio berbayar.
- Apabila alat hos berjaya mengesahkan, rekod `studio voice-verified --input FILE` dengan objek hasil sebenar yang mengandungi `name` dan `voice_id`. Jangan rekod semakan yang belum berjaya. Untuk default, jalankan `studio settings --input FILE` dengan `{"voice":{"name":"nama sebenar","voice_id":"id_sebenar"}}`. Untuk satu video, masukkan objek itu di `start` sahaja. `studio voices` menyenaraikan sejarah penentusahan. Tarikh terdahulu sahaja bukan bukti akses sesi semasa.

## Menu setup

Papar status root, folder yang hilang, SQLite, versi Node, Git, ujian render, akses ElevenLabs berserta tarikh, suara, watak dan profil. Bezakan **Belum diset**, **Belum disahkan**, **Sedia**, **Perlu tindakan**. Akses senarai suara belum menguji penjanaan berbayar. Jangan kata semua siap jika ada halangan.

Gunakan `studio menu setup`. Tawarkan **Guna cadangan** atau ubah kategori. `studio settings` memaparkan nilai sebenar. `studio settings --input FILE` menerima medan yang berubah sahaja. Contoh tetapan yang boleh diterima sekali gus

```json
{"platform":"TikTok 9:16","language":"BM Malaysia","duration":"best","mode":"ask","width":1080,"height":1920,"fps":30,"style":"Animasi penerangan","renderer":"auto","character":null,"subtitle":"burn","music":false,"sfx":false,"output":"output"}
```

- Durasi `best` atau bilangan saat. Mod `ask`, `approval` atau `persistence`. Untuk format mendatar atau segi empat, tetapkan juga lebar dan tinggi yang sesuai. Sokong Reels, Shorts dan platform pilihan.
- `model` ialah ID model yang disokong atau null. `tone`, `style`, `renderer`, `brand`, `palette` dan `cta` membimbing penulisan dan pembinaan visual. `character` menggunakan ID watak, null untuk tiada watak. Letak fail `font` dan `watermark` dalam `.buat-video/brand/` dan simpan laluan relatif. Semak hak penggunaan bahan.
- `creditLimit` ialah had anggaran kredit per projek atau null jika tiada had ditetapkan. Semak anggaran, baki jika tersedia dan izin sebenar sebelum menjana. Jangan menambah kredit atau menukar suara secara senyap. `subtitle` menerima `burn`, `sidecar` atau `off`. Pilih `saveSrt`, `saveWav`, `saveCover` dan `saveCaption`. Jika hanya mahu fail SRT, gunakan `sidecar` dan `saveSrt:true`. `output` mesti folder khas di dalam root. Tiada nama fail bertaburan di akar output.

Bezakan **Guna kali ini** dan **Jadikan default**. Laporkan keputusan dan satu contoh arahan `$buat-video`. Jika pengguna telah memberikan topik, teruskan tanpa meminta topik semula.
