@echo off
REM ============================================================
REM  Profile Manager - klik dua kali run.bat
REM  Server jalan TERSEMBUNYI (tanpa jendela CMD), aplikasi terbuka
REM  otomatis sebagai jendela sendiri. Tutup aplikasi = server mati.
REM ============================================================
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [!] Node.js belum terpasang.
  echo     Unduh versi LTS di https://nodejs.org lalu jalankan file ini lagi.
  start "" https://nodejs.org
  pause
  exit /b 1
)

if not exist node_modules (
  title Profile Manager - instalasi pertama
  echo Memasang paket npm ^(sekali saja^)...
  call npm install
  if errorlevel 1 goto :err
)

REM Dijalankan setiap kali; cepat bila Chromium sudah terpasang
call npx playwright install chromium
if errorlevel 1 goto :err

if not exist data mkdir data
REM Jalankan server tersembunyi lalu tutup jendela ini
wscript //nologo "%~dp0hidden.vbs"
exit /b 0

:err
echo.
echo [!] Terjadi error. Periksa koneksi internet lalu coba lagi.
pause
exit /b 1