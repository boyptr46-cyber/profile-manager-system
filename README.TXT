PROFILE MANAGER
===============

JALANKAN (Windows / RDP)
  1. Pasang Node.js LTS dari https://nodejs.org (sekali saja).
  2. Ekstrak folder ini, lalu klik dua kali  run.bat
     - Pertama kali otomatis memasang paket + Chromium (butuh internet).
     - Aplikasi terbuka sebagai jendela sendiri (server tersembunyi, tanpa CMD).
     - Menutup jendela aplikasi otomatis mematikan server.
     - Log server: data\server.log

PINDAH KE RDP / KOMPUTER LAIN
  Di komputer lama : klik "Backup"  -> dapat file profile-manager-backup-....json
                     (berisi semua profil, proxy + password, fingerprint, cookies)
  Di RDP baru      : jalankan run.bat -> klik "Restore" -> pilih file backup tadi.

  Ingin 100% identik (termasuk localStorage, riwayat, ekstensi)?
  Salin juga folder  data\  ke folder yang sama di RDP (saat server mati).

PENTING
  - File backup berisi password proxy dan cookies login: simpan dengan aman.
  - Menutup aplikasi otomatis menyimpan cookies & menutup semua profil.
  - Tombol "Update browser" memperbarui versi User-Agent (Chrome/Edge/Brave/Opera) ke yang terbaru.