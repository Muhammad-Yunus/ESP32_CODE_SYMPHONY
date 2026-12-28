# Skrip Pengecekan & Instalasi Dependensi — ESP32 Code Symphony

Skrip ini memeriksa seluruh dependensi, runtime, library sistem, serta toolchain yang dibutuhkan untuk menjalankan **ESP32 Code Symphony** (dan opsional build/flash lokal dengan **ESP-IDF**).

Untuk setiap komponen:
- Jika **sudah terinstal**, skrip menampilkan **lokasi & versi** lalu meminta konfirmasi apakah lokasinya sudah benar (dan mengizinkan input path custom jika berbeda).
- Jika **belum terinstal**, skrip menanyakan apakah ingin **diinstalkan** atau **di-skip**.
- Jika diinstalkan, skrip langsung **memverifikasi hasil instalasi** setelah selesai.

## Linux (`scripts/setup.sh`)
```bash
chmod +x scripts/setup.sh
./scripts/setup.sh
```
Mode pengecekan saja tanpa instalasi:
```bash
./scripts/setup.sh --check-only
```
Mendukung package manager: `apt`, `dnf`, `yum`, `pacman`, dan `zypper`.

## Windows (`scripts/setup.ps1`)
Jalankan di **PowerShell**:
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\setup.ps1
```
Mode pengecekan saja tanpa instalasi:
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\setup.ps1 -CheckOnly
```
Instalasi otomatis menggunakan `winget` (plus clone & `install.bat all` untuk ESP-IDF jika dipilih).

## Komponen yang Diperiksa
1. **Utilitas & Compiler:** `git`, `curl` (Linux), `g++` / `make` / `build-essential` (Linux) atau `VS C++ Build Tools` (Windows), `python3`.
2. **Runtime Web/Backend:** `Node.js (>= 20 LTS)` dan `npm`.
3. **Toolchain Embedded:** `cmake`, `ninja`, `ccache` (Linux, opsional), `dfu-util` (Linux, opsional), library sistem (`libffi`, `libssl`, `libusb`, `bison`, `flex`, `gperf` di Linux).
4. **SDK & Cross-Compiler:** `ESP-IDF` (`IDF_PATH` / lokasi standar), `idf.py`, `xtensa-esp32-elf-gcc`, `xtensa-esp32s3-elf-gcc`, `riscv32-esp-elf-gcc`.
5. **Dependensi Project:** `node_modules` (`npm install`) dan uji runtime addon native `better-sqlite3`.
6. **Konfigurasi:** `.env` (dari `.env.example` bila belum ada) dan folder workspace (`~/esp32-workspaces` / `%USERPROFILE%\esp32-workspaces`).
