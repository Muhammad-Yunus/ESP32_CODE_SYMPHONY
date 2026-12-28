#!/usr/bin/env bash
# =============================================================================
# ESP32 Code Symphony — Skrip Pengecekan & Instalasi Dependensi (Linux)
# =============================================================================
# Penggunaan:
#   chmod +x scripts/setup.sh
#   ./scripts/setup.sh
#   ./scripts/setup.sh --check-only   # hanya cek tanpa instalasi
# =============================================================================

set -uo pipefail

CHECK_ONLY=0
if [[ "${1:-}" == "--check-only" || "${1:-}" == "-c" ]]; then
  CHECK_ONLY=1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

# Warna output jika terminal mendukung
if [[ -t 1 ]]; then
  C_RESET='\033[0m'
  C_BOLD='\033[1m'
  C_GREEN='\033[0;32m'
  C_YELLOW='\033[1;33m'
  C_RED='\033[0;31m'
  C_CYAN='\033[0;36m'
  C_GRAY='\033[0;90m'
else
  C_RESET='' C_BOLD='' C_GREEN='' C_YELLOW='' C_RED='' C_CYAN='' C_GRAY=''
fi

# Ringkasan status
declare -a SUMMARY_NAMES=()
declare -a SUMMARY_STATUS=()
declare -a SUMMARY_PATHS=()

record_summary() {
  SUMMARY_NAMES+=("$1")
  SUMMARY_STATUS+=("$2")
  SUMMARY_PATHS+=("$3")
}

print_header() {
  echo ""
  echo -e "${C_CYAN}${C_BOLD}=================================================================${C_RESET}"
  echo -e "${C_CYAN}${C_BOLD}  $1${C_RESET}"
  echo -e "${C_CYAN}${C_BOLD}=================================================================${C_RESET}"
}

print_info()    { echo -e "${C_CYAN}[INFO]${C_RESET} $1"; }
print_ok()      { echo -e "${C_GREEN}[OK]${C_RESET} $1"; }
print_warn()    { echo -e "${C_YELLOW}[WARN]${C_RESET} $1"; }
print_err()     { echo -e "${C_RED}[ERROR]${C_RESET} $1"; }

# Deteksi package manager Linux
PKG_MGR=""
SUDO=""
if [[ "${EUID:-$(id -u)}" -ne 0 ]] && command -v sudo >/dev/null 2>&1; then
  SUDO="sudo"
fi

detect_pkg_mgr() {
  if command -v apt-get >/dev/null 2>&1; then
    PKG_MGR="apt"
  elif command -v dnf >/dev/null 2>&1; then
    PKG_MGR="dnf"
  elif command -v yum >/dev/null 2>&1; then
    PKG_MGR="yum"
  elif command -v pacman >/dev/null 2>&1; then
    PKG_MGR="pacman"
  elif command -v zypper >/dev/null 2>&1; then
    PKG_MGR="zypper"
  else
    PKG_MGR="unknown"
  fi
}

APT_UPDATED=0
install_system_packages() {
  local packages=("$@")
  if [[ ${#packages[@]} -eq 0 ]]; then
    return 0
  fi

  case "$PKG_MGR" in
    apt)
      if [[ $APT_UPDATED -eq 0 ]]; then
        print_info "Menjalankan 'apt-get update'..."
        $SUDO apt-get update -y || return 1
        APT_UPDATED=1
      fi
      $SUDO apt-get install -y "${packages[@]}"
      ;;
    dnf)
      $SUDO dnf install -y "${packages[@]}"
      ;;
    yum)
      $SUDO yum install -y "${packages[@]}"
      ;;
    pacman)
      $SUDO pacman -Sy --noconfirm --needed "${packages[@]}"
      ;;
    zypper)
      $SUDO zypper install -y "${packages[@]}"
      ;;
    *)
      print_err "Package manager tidak dikenali. Silakan instal manual: ${packages[*]}"
      return 1
      ;;
  esac
}

# Prompt Y/n
ask_yes_no() {
  local prompt="$1"
  local default="${2:-Y}"
  local reply=""
  local hint="[Y/n]"
  if [[ "$default" == "N" || "$default" == "n" ]]; then
    hint="[y/N]"
  fi

  while true; do
    read -r -p "$prompt $hint: " reply </dev/tty || reply="$default"
    reply="${reply:-$default}"
    case "$reply" in
      [Yy]|[Yy][Ee][Ss]|[Yy][Aa]) return 0 ;;
      [Nn]|[Nn][Oo]|[Tt]|[Tt][Ii][Dd][Aa][Kk]) return 1 ;;
      *) echo "  Masukkan Y (ya) atau n (tidak)." ;;
    esac
  done
}

# Prompt Instal / Skip
ask_install_or_skip() {
  local label="$1"
  local reply=""
  if [[ $CHECK_ONLY -eq 1 ]]; then
    echo "  (--check-only aktif: instalasi dilewati)"
    return 1
  fi
  while true; do
    read -r -p "  '$label' belum terinstal. Mau diinstalkan atau di-skip? [I]nstal / [S]kip: " reply </dev/tty || reply="S"
    case "$reply" in
      [Ii]|[Ii][Nn][Ss][Tt][Aa][Ll]|[Ii][Nn][Ss][Tt][Aa][Ll][Ll]|[Yy]) return 0 ;;
      [Ss]|[Ss][Kk][Ii][Pp]|[Nn]) return 1 ;;
      *) echo "  Masukkan I untuk instal atau S untuk skip." ;;
    esac
  done
}

# Konfirmasi lokasi saat tool sudah ditemukan
confirm_detected_location() {
  local label="$1"
  local detected_path="$2"
  local version_info="$3"
  local check_type="${4:-exec}" # exec | dir | idf

  echo -e "  ${C_GREEN}Ditemukan${C_RESET} : ${C_BOLD}${detected_path}${C_RESET}"
  if [[ -n "$version_info" ]]; then
    echo -e "  Versi     : ${version_info}"
  fi

  if [[ $CHECK_ONLY -eq 1 ]]; then
    CONFIRMED_PATH="$detected_path"
    return 0
  fi

  if ask_yes_no "  Apakah lokasi '$label' ini sudah benar?" "Y"; then
    CONFIRMED_PATH="$detected_path"
    return 0
  fi

  while true; do
    local custom=""
    read -r -p "  Masukkan path '$label' yang benar (atau tekan Enter untuk skip): " custom </dev/tty || custom=""
    if [[ -z "$custom" ]]; then
      CONFIRMED_PATH=""
      return 2
    fi
    # Ekspansi ~
    custom="${custom/#\~/$HOME}"
    if [[ "$check_type" == "exec" && -x "$custom" && ! -d "$custom" ]]; then
      CONFIRMED_PATH="$custom"
      print_ok "Path custom valid: $custom"
      return 0
    elif [[ "$check_type" == "dir" && -d "$custom" ]]; then
      CONFIRMED_PATH="$custom"
      print_ok "Direktori custom valid: $custom"
      return 0
    elif [[ "$check_type" == "file" && -f "$custom" ]]; then
      CONFIRMED_PATH="$custom"
      print_ok "File custom valid: $custom"
      return 0
    elif [[ "$check_type" == "idf" && -f "$custom/export.sh" ]]; then
      CONFIRMED_PATH="$custom"
      print_ok "Lokasi ESP-IDF custom valid: $custom"
      return 0
    else
      print_warn "Path '$custom' tidak valid atau tidak sesuai ($check_type). Coba lagi."
    fi
  done
}

# Cari toolchain Espressif di $IDF_TOOLS_PATH / ~/.espressif / /opt/espressif (versi terbaru dulu)
find_espressif_tool() {
  local tool="$1"
  local -a roots=("${IDF_TOOLS_PATH:-}" "$HOME/.espressif" "/opt/espressif")
  local root matches=""
  for root in "${roots[@]}"; do
    [[ -n "$root" && -d "$root" ]] || continue
    case "$tool" in
      python)
        matches="$(find "$root/python_env" -maxdepth 3 -type f \( -name python3 -o -name python \) -executable 2>/dev/null | sort -Vr | head -n 1 || true)"
        ;;
      cmake)
        matches="$(find "$root/tools/cmake" -maxdepth 3 -type f -name cmake -executable 2>/dev/null | sort -Vr | head -n 1 || true)"
        ;;
      ninja)
        matches="$(find "$root/tools/ninja" -maxdepth 2 -type f -name ninja -executable 2>/dev/null | sort -Vr | head -n 1 || true)"
        ;;
    esac
    if [[ -n "$matches" ]]; then
      echo "$matches"
      return 0
    fi
  done
  return 1
}

# Helper pengecekan command generik
check_and_install_cmd() {
  local label="$1"
  local cmd="$2"
  local ver_cmd="$3"
  local install_fn="$4"
  local verify_fn="${5:-}"
  local preferred_path="${6:-}"
  CONFIRMED_PATH=""

  echo ""
  echo -e "${C_BOLD}>> Memeriksa: ${label}${C_RESET}"

  local found_path=""
  if [[ -n "$preferred_path" && -x "$preferred_path" ]]; then
    found_path="$preferred_path"
  else
    found_path="$(command -v "$cmd" 2>/dev/null || true)"
  fi

  if [[ -n "$found_path" ]]; then
    local ver=""
    if [[ -n "$preferred_path" && "$found_path" == "$preferred_path" ]]; then
      ver="$("$found_path" --version 2>&1 | head -n 1 || true)"
    else
      ver="$(eval "$ver_cmd" 2>&1 | head -n 1 || true)"
    fi
    confirm_detected_location "$label" "$found_path" "$ver" "exec"
    local rc=$?
    if [[ $rc -eq 0 ]]; then
      if [[ -n "$verify_fn" ]]; then
        eval "$verify_fn" "\"$CONFIRMED_PATH\"" || true
      fi
      record_summary "$label" "OK (Terkonfirmasi)" "$CONFIRMED_PATH"
    else
      record_summary "$label" "SKIP (Path ditolak)" "-"
    fi
    return 0
  fi

  print_warn "'$label' ($cmd) tidak ditemukan di PATH."
  if ! ask_install_or_skip "$label"; then
    record_summary "$label" "SKIP" "-"
    return 0
  fi

  print_info "Menginstal $label..."
  if ! eval "$install_fn"; then
    print_err "Gagal menginstal $label."
    record_summary "$label" "GAGAL" "-"
    return 1
  fi

  # Verifikasi hasil instalasi
  hash -r 2>/dev/null || true
  found_path="$(command -v "$cmd" 2>/dev/null || true)"
  if [[ -n "$found_path" ]]; then
    local ver_after=""
    ver_after="$(eval "$ver_cmd" 2>&1 | head -n 1 || true)"
    print_ok "Verifikasi berhasil: $label -> $found_path (${ver_after:-ok})"
    if [[ -n "$verify_fn" ]]; then
      eval "$verify_fn" "\"$found_path\"" || true
    fi
    record_summary "$label" "TERINSTAL & OK" "$found_path"
  else
    print_err "Verifikasi gagal: '$cmd' masih belum ditemukan setelah instalasi."
    record_summary "$label" "GAGAL VERIFIKASI" "-"
    return 1
  fi
}

# Mapping paket per distro
pkg_for_build_tools() {
  case "$PKG_MGR" in
    apt)    echo "build-essential g++ make pkg-config" ;;
    dnf|yum) echo "gcc gcc-c++ make pkgconfig" ;;
    pacman) echo "base-devel pkgconf" ;;
    zypper) echo "gcc gcc-c++ make pkg-config" ;;
    *)      echo "" ;;
  esac
}

pkg_for_python() {
  case "$PKG_MGR" in
    apt)    echo "python3 python3-pip python3-venv python3-setuptools" ;;
    dnf|yum) echo "python3 python3-pip" ;;
    pacman) echo "python python-pip" ;;
    zypper) echo "python3 python3-pip" ;;
    *)      echo "" ;;
  esac
}

pkg_for_idf_libs() {
  case "$PKG_MGR" in
    apt)    echo "libffi-dev libssl-dev libusb-1.0-0 dfu-util bison flex gperf wget" ;;
    dnf|yum) echo "libffi-devel openssl-devel libusb1 dfu-util bison flex gperf wget" ;;
    pacman) echo "libffi openssl libusb dfu-util bison flex gperf wget" ;;
    zypper) echo "libffi-devel libopenssl-devel libusb-1_0-0 dfu-util bison flex gperf wget" ;;
    *)      echo "" ;;
  esac
}

install_nodejs() {
  case "$PKG_MGR" in
    apt)
      install_system_packages curl ca-certificates gnupg || return 1
      print_info "Menambahkan repository NodeSource Node.js 20 LTS..."
      curl -fsSL https://deb.nodesource.com/setup_20.x | $SUDO -E bash - || return 1
      $SUDO apt-get install -y nodejs
      ;;
    dnf|yum)
      install_system_packages curl || return 1
      curl -fsSL https://rpm.nodesource.com/setup_20.x | $SUDO bash - || return 1
      $SUDO "$PKG_MGR" install -y nodejs
      ;;
    pacman)
      install_system_packages nodejs npm
      ;;
    zypper)
      install_system_packages nodejs20 npm20 || install_system_packages nodejs npm
      ;;
    *)
      print_err "Silakan instal Node.js 20 LTS secara manual (mis. via nvm atau nodejs.org)."
      return 1
      ;;
  esac
}

install_git()      { install_system_packages git; }
install_curl()     { install_system_packages curl; }
install_cmake()    { install_system_packages cmake; }
install_ninja() {
  case "$PKG_MGR" in
    apt) install_system_packages ninja-build ;;
    *)   install_system_packages ninja ;;
  esac
}
install_ccache()   { install_system_packages ccache; }
install_dfu_util() { install_system_packages dfu-util; }

install_build_tools() {
  local pkgs
  read -r -a pkgs <<< "$(pkg_for_build_tools)"
  install_system_packages "${pkgs[@]}"
}

install_python() {
  local pkgs
  read -r -a pkgs <<< "$(pkg_for_python)"
  install_system_packages "${pkgs[@]}"
}

install_idf_libs() {
  local pkgs
  read -r -a pkgs <<< "$(pkg_for_idf_libs)"
  install_system_packages "${pkgs[@]}"
}

verify_node_version() {
  local node_bin="$1"
  local major
  major="$("$node_bin" -p "process.versions.node.split('.')[0]" 2>/dev/null || echo 0)"
  if [[ "$major" -lt 20 ]]; then
    print_warn "Node.js versi $major terdeteksi. Disarankan minimal Node.js v20 LTS untuk Vite 8 & better-sqlite3."
  else
    print_ok "Versi Node.js memenuhi syarat (v${major})."
  fi
}

# Baca versi ESP-IDF dari tools/cmake/version.cmake
read_idf_version() {
  local dir="$1"
  local vf="$dir/tools/cmake/version.cmake"
  if [[ -f "$vf" ]]; then
    local maj min pat
    maj="$(grep -E 'set\(IDF_VERSION_MAJOR' "$vf" | grep -oE '[0-9]+' | head -n1 || true)"
    min="$(grep -E 'set\(IDF_VERSION_MINOR' "$vf" | grep -oE '[0-9]+' | head -n1 || true)"
    pat="$(grep -E 'set\(IDF_VERSION_PATCH' "$vf" | grep -oE '[0-9]+' | head -n1 || true)"
    if [[ -n "$maj" && -n "$min" ]]; then
      echo "v${maj}.${min}.${pat:-0}"
      return 0
    fi
  fi
  echo "tidak diketahui"
}

verify_esp_idf_path() {
  local idf_dir="$1"
  local ver
  ver="$(read_idf_version "$idf_dir")"
  print_info "Memverifikasi ketersediaan toolchain Xtensa/RISC-V di '$idf_dir' ($ver) via export.sh..."
  local tc_out
  tc_out="$(bash -c 'source "$1" >/dev/null 2>&1 && {
    command -v idf.py || true
    command -v xtensa-esp32-elf-gcc || true
    command -v xtensa-esp32s3-elf-gcc || true
    command -v riscv32-esp-elf-gcc || true
  }' _ "$idf_dir/export.sh" 2>/dev/null || true)"
  if [[ -n "$tc_out" ]]; then
    while IFS= read -r line; do
      [[ -n "$line" ]] && print_ok "  Toolchain: $line"
    done <<< "$tc_out"
    record_summary "ESP-IDF SDK" "OK (Terkonfirmasi)" "$idf_dir ($ver)"
  else
    print_warn "ESP-IDF ditemukan ($ver), tetapi toolchain belum diinstal di dalamnya."
    if ask_install_or_skip "ESP-IDF Tools ($idf_dir/install.sh all)"; then
      if "$idf_dir/install.sh" all; then
        print_ok "Instalasi ESP-IDF tools selesai. Memverifikasi ulang..."
        bash -c 'source "$1" >/dev/null 2>&1 && idf.py --version' _ "$idf_dir/export.sh" && \
          record_summary "ESP-IDF SDK" "TERINSTAL & OK" "$idf_dir ($ver)" || \
          record_summary "ESP-IDF SDK" "GAGAL VERIFIKASI" "$idf_dir"
      else
        record_summary "ESP-IDF SDK" "GAGAL" "$idf_dir"
      fi
    else
      record_summary "ESP-IDF SDK" "OK (Tools di-skip)" "$idf_dir ($ver)"
    fi
  fi
}

ask_esp_idf_action() {
  if [[ $CHECK_ONLY -eq 1 ]]; then
    echo "  (--check-only aktif: instalasi dilewati)"
    IDF_ACTION="skip"
    return 0
  fi
  local reply=""
  while true; do
    read -r -p "  'ESP-IDF SDK' belum terdeteksi. Pilih aksi: [I]nstal baru / [P]ath custom / [S]kip: " reply </dev/tty || reply="S"
    case "$reply" in
      [Ii]|[Ii][Nn][Ss][Tt][Aa][Ll]|[Ii][Nn][Ss][Tt][Aa][Ll][Ll]) IDF_ACTION="install"; return 0 ;;
      [Pp]|[Pp][Aa][Tt][Hh]|[Cc][Uu][Ss][Tt][Oo][Mm]|[Ll][Oo][Kk][Aa][Ss][Ii]) IDF_ACTION="path"; return 0 ;;
      [Ss]|[Ss][Kk][Ii][Pp]|[Nn]) IDF_ACTION="skip"; return 0 ;;
      *) echo "  Masukkan I (instal), P (input path yang sudah ada), atau S (skip)." ;;
    esac
  done
}

find_esp_idf_installations() {
  local -a roots=("${IDF_PATH:-}" "$HOME/esp" "$HOME/.espressif" "${IDF_TOOLS_PATH:-}" "/opt/esp-idf" "/opt/esp" "/opt/espressif")
  local root
  local -A seen=()
  for root in "${roots[@]}"; do
    [[ -n "$root" && -d "$root" ]] || continue
    if [[ -f "$root/export.sh" ]]; then
      local norm="${root%/}"
      if [[ -z "${seen[$norm]:-}" ]]; then
        seen["$norm"]=1
        echo "$norm"
      fi
      continue
    fi
    while IFS= read -r export_file; do
      [[ -n "$export_file" ]] || continue
      local dir="${export_file%/export.sh}"
      if [[ -z "${seen[$dir]:-}" ]]; then
        seen["$dir"]=1
        echo "$dir"
      fi
    done < <(find "$root" -maxdepth 4 \
      \( -name .git -o -name components -o -name examples -o -name docs -o -name tools -o -name python_env -o -name node_modules -o -name dist -o -name managed_components -o -name test_apps -o -name build \) -prune \
      -o -type f -name export.sh -print 2>/dev/null || true)
  done
}

check_and_install_esp_idf() {
  echo ""
  echo -e "${C_BOLD}>> Memeriksa: ESP-IDF SDK & Embedded Toolchains${C_RESET}"

  local -a idf_matches=()
  while IFS= read -r p; do
    [[ -n "$p" ]] && idf_matches+=("$p")
  done < <(find_esp_idf_installations | sort -Vr)

  if [[ ${#idf_matches[@]} -eq 1 ]]; then
    local candidate="${idf_matches[0]}"
    local ver
    ver="$(read_idf_version "$candidate")"
    confirm_detected_location "ESP-IDF SDK" "$candidate" "$ver" "idf"
    local rc=$?
    if [[ $rc -eq 0 ]]; then
      verify_esp_idf_path "$CONFIRMED_PATH"
    else
      record_summary "ESP-IDF SDK" "SKIP (Path ditolak)" "-"
    fi
    return 0
  fi

  if [[ ${#idf_matches[@]} -gt 1 ]]; then
    echo -e "  ${C_GREEN}Ditemukan ${#idf_matches[@]} instalasi ESP-IDF:${C_RESET}"
    for i in "${!idf_matches[@]}"; do
      local v
      v="$(read_idf_version "${idf_matches[$i]}")"
      echo "    [$((i + 1))] ${idf_matches[$i]} ($v)"
    done
    if [[ $CHECK_ONLY -eq 1 ]]; then
      verify_esp_idf_path "${idf_matches[0]}"
      return 0
    fi
    local pick=""
    while true; do
      read -r -p "  Pilih nomor [1-${#idf_matches[@]}], [P]ath custom, atau [S]kip (default 1): " pick </dev/tty || pick="1"
      pick="${pick:-1}"
      case "$pick" in
        [Ss]|[Ss][Kk][Ii][Pp])
          record_summary "ESP-IDF SDK" "SKIP" "-"
          return 0
          ;;
        [Pp]|[Pp][Aa][Tt][Hh]|[Cc][Uu][Ss][Tt][Oo][Mm])
          while true; do
            local custom=""
            read -r -p "  Masukkan lokasi folder ESP-IDF yang berisi export.sh (atau Enter untuk skip): " custom </dev/tty || custom=""
            if [[ -z "$custom" ]]; then
              record_summary "ESP-IDF SDK" "SKIP" "-"
              return 0
            fi
            custom="${custom/#\~/$HOME}"
            if [[ -f "$custom/export.sh" ]]; then
              print_ok "Lokasi ESP-IDF custom valid: $custom"
              verify_esp_idf_path "$custom"
              return 0
            fi
            print_warn "File 'export.sh' tidak ditemukan di '$custom'."
          done
          ;;
        *)
          if [[ "$pick" =~ ^[0-9]+$ ]] && (( pick >= 1 && pick <= ${#idf_matches[@]} )); then
            verify_esp_idf_path "${idf_matches[$((pick - 1))]}"
            return 0
          fi
          print_warn "Pilihan tidak valid."
          ;;
      esac
    done
  fi

  print_warn "ESP-IDF SDK tidak ditemukan di IDF_PATH, ~/esp, ~/.espressif, /opt/espressif, maupun /opt/esp."
  echo -e "  ${C_GRAY}Catatan: Aplikasi web & code generator berjalan tanpa ESP-IDF, tapi build/flash lokal memerlukannya.${C_RESET}"

  IDF_ACTION="skip"
  ask_esp_idf_action
  if [[ "$IDF_ACTION" == "skip" ]]; then
    record_summary "ESP-IDF SDK" "SKIP" "-"
    return 0
  fi
  if [[ "$IDF_ACTION" == "path" ]]; then
    while true; do
      local custom=""
      read -r -p "  Masukkan lokasi folder ESP-IDF yang berisi export.sh (atau Enter untuk skip): " custom </dev/tty || custom=""
      if [[ -z "$custom" ]]; then
        record_summary "ESP-IDF SDK" "SKIP" "-"
        return 0
      fi
      custom="${custom/#\~/$HOME}"
      if [[ -f "$custom/export.sh" ]]; then
        print_ok "Lokasi ESP-IDF custom valid: $custom"
        verify_esp_idf_path "$custom"
        return 0
      else
        print_warn "File 'export.sh' tidak ditemukan di '$custom'. Pastikan path mengarah ke root folder esp-idf."
      fi
    done
  fi

  if ! command -v git >/dev/null 2>&1 || ! command -v python3 >/dev/null 2>&1; then
    print_err "Git dan Python 3 wajib tersedia sebelum menginstal ESP-IDF."
    record_summary "ESP-IDF SDK" "GAGAL (Git/Python belum ada)" "-"
    return 1
  fi

  local default_dir="$HOME/esp/esp-idf"
  local default_ver="v5.3.2"
  local target_dir=""
  local target_ver=""
  read -r -p "  Lokasi instalasi ESP-IDF [$default_dir]: " target_dir </dev/tty || target_dir=""
  target_dir="${target_dir:-$default_dir}"
  target_dir="${target_dir/#\~/$HOME}"

  read -r -p "  Branch/tag ESP-IDF [$default_ver]: " target_ver </dev/tty || target_ver=""
  target_ver="${target_ver:-$default_ver}"

  mkdir -p "$(dirname "$target_dir")"
  print_info "Mengkloning espressif/esp-idf ($target_ver) ke $target_dir ..."
  if ! git clone -b "$target_ver" --recursive https://github.com/espressif/esp-idf.git "$target_dir"; then
    print_err "Gagal clone ESP-IDF."
    record_summary "ESP-IDF SDK" "GAGAL" "-"
    return 1
  fi

  print_info "Menjalankan $target_dir/install.sh all (mungkin memakan waktu beberapa menit)..."
  if ! "$target_dir/install.sh" all; then
    print_err "Gagal menjalankan install.sh ESP-IDF."
    record_summary "ESP-IDF SDK" "GAGAL" "$target_dir"
    return 1
  fi

  # Verifikasi hasil instalasi
  local idf_ver_out
  idf_ver_out="$(bash -c 'source "$1" >/dev/null 2>&1 && idf.py --version' _ "$target_dir/export.sh" 2>&1 || true)"
  if [[ "$idf_ver_out" == *"ESP-IDF"* ]]; then
    print_ok "Verifikasi ESP-IDF berhasil: $idf_ver_out"
    print_info "Tambahkan baris berikut ke ~/.bashrc atau ~/.zshrc agar otomatis aktif:"
    echo "    export IDF_PATH=\"$target_dir\""
    echo "    alias get_idf='. \"\$IDF_PATH/export.sh\"'"
    record_summary "ESP-IDF SDK" "TERINSTAL & OK" "$target_dir"
  else
    print_err "Verifikasi ESP-IDF gagal: $idf_ver_out"
    record_summary "ESP-IDF SDK" "GAGAL VERIFIKASI" "$target_dir"
    return 1
  fi
}

check_and_install_npm_deps() {
  echo ""
  echo -e "${C_BOLD}>> Memeriksa: Dependensi Node.js Project (node_modules & better-sqlite3)${C_RESET}"

  if [[ ! -f "$PROJECT_ROOT/package.json" ]]; then
    print_err "package.json tidak ditemukan di $PROJECT_ROOT"
    record_summary "Project node_modules" "GAGAL" "$PROJECT_ROOT"
    return 1
  fi

  if ! command -v npm >/dev/null 2>&1; then
    print_warn "npm tidak ditemukan; lewati instalasi dependensi project."
    record_summary "Project node_modules" "SKIP (npm belum ada)" "-"
    return 0
  fi

  if [[ -d "$PROJECT_ROOT/node_modules" && -d "$PROJECT_ROOT/node_modules/better-sqlite3" ]]; then
    confirm_detected_location "node_modules" "$PROJECT_ROOT/node_modules" "Project root: $PROJECT_ROOT" "dir"
    if [[ $? -eq 0 ]]; then
      print_info "Memverifikasi native addon better-sqlite3..."
      if (cd "$PROJECT_ROOT" && node --input-type=module -e "import Database from 'better-sqlite3'; const db = new Database(':memory:'); db.close();" >/dev/null 2>&1); then
        print_ok "better-sqlite3 berjalan normal."
        record_summary "Project node_modules" "OK (Terkonfirmasi)" "$PROJECT_ROOT/node_modules"
        return 0
      else
        print_warn "better-sqlite3 gagal dimuat (kemungkinan ABI mismatch atau belum ter-compile)."
      fi
    else
      record_summary "Project node_modules" "SKIP (Path ditolak)" "-"
      return 0
    fi
  fi

  if ! ask_install_or_skip "Project node_modules (npm install)"; then
    record_summary "Project node_modules" "SKIP" "-"
    return 0
  fi

  print_info "Menjalankan 'npm install' di $PROJECT_ROOT ..."
  if (cd "$PROJECT_ROOT" && npm install); then
    print_info "Memverifikasi better-sqlite3..."
    if (cd "$PROJECT_ROOT" && node --input-type=module -e "import Database from 'better-sqlite3'; const db = new Database(':memory:'); db.close();" >/dev/null 2>&1); then
      print_ok "Verifikasi berhasil: node_modules & better-sqlite3 siap digunakan."
      record_summary "Project node_modules" "TERINSTAL & OK" "$PROJECT_ROOT/node_modules"
    else
      print_err "npm install selesai tetapi better-sqlite3 gagal dimuat. Pastikan gcc/g++/make/python3 terinstal lalu jalankan 'npm rebuild better-sqlite3'."
      record_summary "Project node_modules" "GAGAL VERIFIKASI" "$PROJECT_ROOT/node_modules"
      return 1
    fi
  else
    print_err "Gagal menjalankan npm install."
    record_summary "Project node_modules" "GAGAL" "$PROJECT_ROOT"
    return 1
  fi
}

check_and_setup_env_workspace() {
  echo ""
  echo -e "${C_BOLD}>> Memeriksa: File .env & Folder Workspace${C_RESET}"

  local env_file="$PROJECT_ROOT/.env"
  if [[ -f "$env_file" ]]; then
    confirm_detected_location "File .env" "$env_file" "Sudah ada" "file"
    if [[ $? -eq 0 ]]; then
      record_summary "File .env" "OK (Terkonfirmasi)" "$CONFIRMED_PATH"
    else
      record_summary "File .env" "SKIP (Path ditolak)" "-"
    fi
  elif [[ -f "$PROJECT_ROOT/.env.example" ]]; then
    print_warn "File .env belum ditemukan."
    if [[ $CHECK_ONLY -eq 0 ]] && ask_yes_no "  Buat .env dari .env.example (tanpa menimpa API key)?" "Y"; then
      cp "$PROJECT_ROOT/.env.example" "$env_file"
      print_ok "File .env dibuat di $env_file (silakan isi nilai yang diperlukan)."
      record_summary "File .env" "DIBUAT" "$env_file"
    else
      record_summary "File .env" "SKIP" "-"
    fi
  fi

  local ws_dir="${ESP32_WORKSPACE_ROOT:-$HOME/esp32-workspaces}"
  if [[ -d "$ws_dir" ]]; then
    confirm_detected_location "Workspace ESP32" "$ws_dir" "Direktori project output" "dir"
    if [[ $? -eq 0 ]]; then
      record_summary "Workspace ESP32" "OK (Terkonfirmasi)" "$CONFIRMED_PATH"
    else
      record_summary "Workspace ESP32" "SKIP" "-"
    fi
  else
    print_warn "Direktori workspace '$ws_dir' belum ada."
    if ask_install_or_skip "Buat folder workspace ($ws_dir)"; then
      mkdir -p "$ws_dir" && print_ok "Folder workspace dibuat: $ws_dir" && \
        record_summary "Workspace ESP32" "DIBUAT & OK" "$ws_dir" || \
        record_summary "Workspace ESP32" "GAGAL" "$ws_dir"
    else
      record_summary "Workspace ESP32" "SKIP" "-"
    fi
  fi
}

check_linux_system_libs() {
  echo ""
  echo -e "${C_BOLD}>> Memeriksa: Library Sistem untuk ESP-IDF & USB (libusb / libffi / libssl)${C_RESET}"
  local found=0
  if command -v pkg-config >/dev/null 2>&1; then
    if pkg-config --exists libffi openssl libusb-1.0 2>/dev/null; then
      found=1
    fi
  elif [[ -f /usr/include/ffi.h || -f /usr/include/x86_64-linux-gnu/ffi.h ]] && [[ -f /usr/include/openssl/ssl.h ]]; then
    found=1
  fi

  if [[ $found -eq 1 ]]; then
    local pkg_loc
    pkg_loc="$(command -v pkg-config 2>/dev/null || echo '/usr/include')"
    confirm_detected_location "Library Sistem ESP-IDF" "$pkg_loc" "libffi, openssl, libusb terdeteksi" "dir"
    if [[ $? -eq 0 ]]; then
      record_summary "Library Sistem ESP-IDF" "OK (Terkonfirmasi)" "$CONFIRMED_PATH"
    else
      record_summary "Library Sistem ESP-IDF" "SKIP" "-"
    fi
    return 0
  fi

  print_warn "Beberapa library pengembangan (libffi/libssl/libusb/bison/flex/gperf) belum terdeteksi lengkap."
  if ! ask_install_or_skip "Library Sistem ESP-IDF"; then
    record_summary "Library Sistem ESP-IDF" "SKIP" "-"
    return 0
  fi

  if install_idf_libs; then
    print_ok "Instalasi library sistem selesai."
    record_summary "Library Sistem ESP-IDF" "TERINSTAL & OK" "system libs"
  else
    print_err "Gagal menginstal library sistem."
    record_summary "Library Sistem ESP-IDF" "GAGAL" "-"
  fi
}

# =============================================================================
# MAIN
# =============================================================================
detect_pkg_mgr
print_header "ESP32 Code Symphony — Setup & Dependency Checker (Linux)"
echo -e "Project Root    : ${C_BOLD}${PROJECT_ROOT}${C_RESET}"
echo -e "Package Manager : ${C_BOLD}${PKG_MGR}${C_RESET}"
echo -e "Mode            : ${C_BOLD}$([[ $CHECK_ONLY -eq 1 ]] && echo 'CHECK ONLY' || echo 'INTERAKTIF')${C_RESET}"

# 1. Utilitas dasar & Build Tools (utamakan toolchain Espressif di ~/.espressif / /opt/espressif)
ESP_PY="$(find_espressif_tool python || true)"
ESP_CMAKE="$(find_espressif_tool cmake || true)"
ESP_NINJA="$(find_espressif_tool ninja || true)"

check_and_install_cmd "Git" "git" "git --version" "install_git"
check_and_install_cmd "cURL" "curl" "curl --version" "install_curl"
check_and_install_cmd "C/C++ Compiler (g++ / build-essential)" "g++" "g++ --version" "install_build_tools"
check_and_install_cmd "Make" "make" "make --version" "install_build_tools"
check_and_install_cmd "Python 3" "python3" "python3 --version" "install_python" "" "$ESP_PY"

# 2. Runtime Node.js & npm
check_and_install_cmd "Node.js (>= 20 LTS)" "node" "node --version" "install_nodejs" "verify_node_version"
check_and_install_cmd "npm" "npm" "npm --version" "install_nodejs"

# 3. Toolchain Build Embedded (ESP-IDF Prerequisites)
check_and_install_cmd "CMake" "cmake" "cmake --version" "install_cmake" "" "$ESP_CMAKE"
check_and_install_cmd "Ninja Build" "ninja" "ninja --version" "install_ninja" "" "$ESP_NINJA"
check_and_install_cmd "ccache (Opsional)" "ccache" "ccache --version" "install_ccache"
check_and_install_cmd "dfu-util (Opsional)" "dfu-util" "dfu-util --version" "install_dfu_util"
check_linux_system_libs

# 4. ESP-IDF SDK & Xtensa/RISC-V Toolchains
check_and_install_esp_idf

# 5. Project Dependencies (npm install & better-sqlite3)
check_and_install_npm_deps

# 6. Environment & Workspace Folder
check_and_setup_env_workspace

# Ringkasan akhir
print_header "RINGKASAN HASIL PENGECEKAN & INSTALASI"
printf "%-38s | %-20s | %s\n" "Komponen" "Status" "Lokasi"
printf "%-38s-+-%-20s-+-%s\n" "--------------------------------------" "--------------------" "------------------------------"
for i in "${!SUMMARY_NAMES[@]}"; do
  printf "%-38s | %-20s | %s\n" "${SUMMARY_NAMES[$i]}" "${SUMMARY_STATUS[$i]}" "${SUMMARY_PATHS[$i]}"
done

echo ""
echo -e "${C_BOLD}Langkah berikutnya untuk menjalankan aplikasi:${C_RESET}"
echo "  cd \"$PROJECT_ROOT\""
echo "  npm run dev      # mode development (http://localhost:3000)"
echo "  npm run build    # build production"
echo "  npm start        # jalankan server production"
echo ""
echo -e "${C_GRAY}Tips serial port Linux: jika akses /dev/ttyUSB0 atau /dev/ttyACM0 ditolak,${C_RESET}"
echo -e "${C_GRAY}tambahkan user ke grup dialout: sudo usermod -aG dialout \$USER (lalu login ulang).${C_RESET}"
echo ""
