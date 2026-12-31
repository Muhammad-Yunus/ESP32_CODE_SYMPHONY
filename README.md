<div align="center">

# 🎛️ ESP32 Code Symphony

**Visual Pinout, Clock Tree, Peripheral & `sdkconfig` Configurator for ESP-IDF — inspired by STM32CubeMX.**

Configure GPIOs on real development boards, design zero-overlap silicon clock trees, tune peripherals, middleware, FreeRTOS tasks, and partition tables, then generate ready-to-compile ESP-IDF project artifacts (`CMakeLists.txt`, `sdkconfig.defaults`, `partitions.csv`, `idf_component.yml`, and C headers/sources).

<p>
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-7-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Vite-8-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite 8" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" />
  <img src="https://img.shields.io/badge/Express-4-000000?style=for-the-badge&logo=express&logoColor=white" alt="Express" />
  <img src="https://img.shields.io/badge/SQLite-Drizzle_ORM-C5F74F?style=for-the-badge&logo=sqlite&logoColor=black" alt="SQLite & Drizzle ORM" />
</p>

<p>
  <img src="https://img.shields.io/badge/ESP--IDF-v5.1%2B-E7352C?style=flat-square&logo=espressif&logoColor=white" alt="ESP-IDF v5.1+" />
  <img src="https://img.shields.io/badge/Targets-ESP32%20%7C%20S3%20%7C%20C3%20%7C%20C6%20%7C%20C5%20%7C%20P4-FFD600?style=flat-square" alt="Supported Targets" />
  <img src="https://img.shields.io/badge/Workflow-Pure_Configurator_%26_Codegen-4ADE80?style=flat-square" alt="Codegen Ready" />
  <img src="https://img.shields.io/badge/Platform-Linux_%7C_Windows-38BDF8?style=flat-square" alt="Linux & Windows" />
</p>

<p>
  <img src="public/social-banner-esp32-symphony.jpg" alt="ESP32 Code Symphony — Visual Pinout, Clock & ESP-IDF Codegen" width="100%" />
</p>

[Screenshots](#-screenshots) • [Supported Targets](#-supported-targets) • [Project Structure](#-project-structure) • [Architecture](#-system-architecture) • [Tech Stack](#-tech-stack) • [How to Build](#-how-to-build) • [How to Deploy](#-how-to-deploy)

</div>

---

## ✨ Key Highlights

- **4-Step CubeMX-Style Workflow:** `Board Selector` → `Pinout & Configuration` → `Clock Configuration` → `Project Manager`.
- **3-Step New Project Wizard:** Start with **Empty Project**, **From Preset** (`Blink LED`, `Hello World`, `IoT Sensor Node`, `Wi-Fi + BLE`, `Thread / Zigbee`, `Ethernet Gateway`, `Board Demo`), or **Import Config**, with a per-board **Memory Variant (Flash / PSRAM)** picker for multi-SKU boards.
- **Boot-Loop Guardrails & Safe Defaults:** Multi-SKU boards default to safe non-PSRAM configurations (`N8`/`N4`/`4MB`), partition tables auto-fit selected Flash sizes, and silicon-specific checks prevent invalid clock/PSRAM/Flash combinations (including `ESP32-P4` rev `< v3.0` 360 MHz vs `v3.1+` 400 MHz).
- **Real DevBoard Pinout Overlay:** Interactive pan/zoom PCB canvas with 45° Manhattan-style non-overlapping traces, strapping/boot safety indicators, and pin conflict guardrails.
- **Hardware-Accurate Clock Tree:** Silicon-specific clock domains (`CPLL` / `SPLL` / `BBPLL` / `MPLL` / `APLL`, `XTAL`, `APB`, `MSPI`, `RTC`/`LP`) with dynamic divider math and zero collinear trace overlaps.
- **Full Peripheral & Middleware Exposure:** Collapsible `menuconfig`-grade categories covering System Core, Analog, Timers, Connectivity, Multimedia, Wireless, FreeRTOS, LWIP, mbedTLS, Power & Sleep, and ESP Component Registry.
- **Offline-First Codegen & Reverse Sync:** Generates downloadable `.zip` bundles or writes directly into an isolated workspace folder (`~/esp32-workspaces/<project>`). Also supports importing existing `sdkconfig` / `partitions.csv` / `idf_component.yml` projects.
- **Cross-Platform Dependency Installer:** Interactive `scripts/setup.sh` (Linux) and `scripts/setup.ps1` (Windows) that detect, confirm custom paths, install missing prerequisites, and verify results.

> **Scope Note:** ESP32 Code Symphony focuses on visual configuration and project generation — just like STM32CubeMX. Open the generated folder in **VS Code + ESP-IDF** or your local CLI to compile, flash, and monitor firmware.

---

## 📸 Screenshots

<p align="center">
  <img src="docs/pinout-view-esp32s3-devkit.png" alt="Pinout View — ESP32-S3-DevKitC-1" width="100%" />
  <br />
  <sub><b>Pinout & Configuration (ESP32-S3-DevKitC-1)</b> — Interactive PCB canvas with 45° routed traces, I2C0/ADC1 pin mapping, and live inspector.</sub>
</p>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/project-workspace.png" alt="ESP-IDF Project Workspace" width="100%" />
      <br />
      <sub><b>Project Workspace</b> — Multi-target project hub with board previews, memory summary, and reverse-sync import.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/board-selector-s3.png" alt="Board Selector — XIAO ESP32-S3" width="100%" />
      <br />
      <sub><b>Board Selector (XIAO ESP32-S3)</b> — Filter boards by MCU architecture, wireless radio, memory, and hardware features.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/board-selector-p4.png" alt="Board Selector — ESP32-P4-Function-EV-Board" width="100%" />
      <br />
      <sub><b>Board Selector (ESP32-P4-Function-EV-Board)</b> — Dual-core HP RISC-V with 32 MB HEX PSRAM and ESP-Hosted Wi-Fi 6 companion.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/pinout-view-s3.png" alt="Pinout View — XIAO ESP32-S3" width="100%" />
      <br />
      <sub><b>Pinout View (XIAO ESP32-S3)</b> — Custom user pin labels (<code>LED_OUT</code>), active highlight colors, and generated C macro preview.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/system-view-c6.png" alt="System View — ESP32-C6" width="100%" />
      <br />
      <sub><b>System View (ESP32-C6)</b> — Static DRAM/PSRAM/DMA budget alongside active wireless, timer, and middleware packs.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/clock-configuration.png" alt="Clock Configuration — ESP32-S3" width="100%" />
      <br />
      <sub><b>Clock Configuration (ESP32-S3)</b> — Interactive silicon clock tree (<code>XTAL</code>, <code>BBPLL</code>, <code>APB</code>, <code>MSPI</code>, <code>RTC</code>) with zero-overlap rails.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/project-manager-settings.png" alt="Project Manager — Project Settings" width="100%" />
      <br />
      <sub><b>Project Manager — Settings</b> — Isolated workspace metadata, Flash/PSRAM sizing, reverse-sync import, and export controls.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/memory-partitions.png" alt="Project Manager — Memory & Partitions" width="100%" />
      <br />
      <sub><b>Project Manager — Memory &amp; Partitions</b> — Visual 16 MB partition map with 4 KB / 64 KB alignment validation and DRAM breakdown.</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="docs/code-generator-viewer.png" alt="Generated ESP-IDF Artifacts Viewer" width="75%" />
      <br />
      <sub><b>Code Generator — Generated ESP-IDF Artifacts</b> — Read-only IDE-style file explorer and syntax-highlighted code viewer with preserved <code>USER CODE</code> blocks.</sub>
    </td>
  </tr>
</table>

---

## 🎯 Supported Targets

| Target Family | Core Architecture | Max CPU | Default Boards | Default Memory & Variants | Highlights |
| :--- | :--- | :---: | :--- | :--- | :--- |
| **ESP32** | Dual-Core Xtensa LX6 | 240 MHz | `ESP32-DevKitV1` | Default `4MB` / No PSRAM (`WROOM-32` `4/8/16MB`, `WROVER` `4M+4R`, `8M+8R` Quad) | Wi-Fi 4, Classic BT/BLE, APLL, EMAC, DAC |
| **ESP32-S3** | Dual-Core Xtensa LX7 | 240 MHz | `ESP32-S3-DevKitC-1`, `XIAO ESP32-S3` | DevKitC-1 default `N8` (`8MB` / No PSRAM; opts: `N16`, `N8R2` Quad, `N8R8`/`N16R8`/`N32R8V` Octal) · XIAO fixed `8MB` / `8MB` Octal | Wi-Fi 4, BLE 5.0, USB-OTG, LCD/CAM, Quad/Octal PSRAM |
| **ESP32-C3** | Single-Core RV32IMC | 160 MHz | `ESP32-C3-DevKitM-1` | Default `4MB` (`2/4/8MB`, no PSRAM support) | Wi-Fi 4, BLE 5.0, USB-Serial-JTAG |
| **ESP32-C6** | Single-Core RV32IMAC + LP Core | 160 MHz | `ESP32-C6-DevKitC-1` | Default `N4` (`4MB`; opts: `N8`, no PSRAM support) | Wi-Fi 6, BLE 5.3, IEEE 802.15.4 (Thread/Zigbee) |
| **ESP32-C5** | Single-Core RV32IMAC + LP Core | 240 MHz | `ESP32-C5-DevKitC-1` | Default `N4` (`4MB` / No PSRAM; opts: `N8R4`, `N8R8` Quad) | Dual-Band 2.4/5 GHz Wi-Fi 6, Auto XTAL (`40/48 MHz`), 802.15.4 |
| **ESP32-P4** | Dual-Core RV32IMACF HP + LP Core | 360 / 400 MHz | `ESP32-P4-Function-EV-Board`, `Waveshare ESP32-P4-NANO` | Fixed `16MB` Flash / `32MB` HEX PSRAM (SiP) | Default `360 MHz` (safe for rev `< v3.0`; `400 MHz` for rev `v3.1+`), MIPI CSI/DSI, H.264, USB 2.0 HS, ESP-Hosted |

> **Boot-Safety Tip:** For multi-SKU modules (such as `ESP32-S3-DevKitC-1` clones like `YD-ESP32-S3` `M0N8R2`), pick the matching **Memory Variant** in Step 2 of **Create New Project** (`N8R2` for 8 MB Flash + 2 MB Quad PSRAM). Using the default `N8` / `N4` non-PSRAM profile boots safely even if the physical module has no PSRAM.

---

## 📂 Project Structure

```text
.
├── docs/                           # README screenshots & visual documentation
│   ├── board-selector-p4.png
│   ├── board-selector-s3.png
│   ├── clock-configuration.png
│   ├── code-generator-viewer.png
│   ├── memory-partitions.png
│   ├── pinout-view-esp32s3-devkit.png
│   ├── pinout-view-s3.png
│   ├── project-manager-settings.png
│   ├── project-workspace.png
│   └── system-view-c6.png
├── public/
│   ├── social-banner-esp32-symphony.jpg  # Social media / README hero banner
│   └── assets/
│       └── boards/                 # Development board PCB images (JPEG)
├── scripts/                        # Interactive cross-platform setup scripts
│   ├── README.md
│   ├── setup.ps1                   # Windows PowerShell checker/installer
│   └── setup.sh                    # Linux Bash checker/installer
├── server/
│   ├── chipProfiles/               # Real per-chip JSON definitions & index
│   │   ├── esp32.json
│   │   ├── esp32s3.json
│   │   ├── esp32c3.json
│   │   ├── esp32c6.json
│   │   ├── esp32c5.json
│   │   ├── esp32p4.json
│   │   └── index.ts
│   ├── db/
│   │   ├── index.ts                # SQLite init, seeding & chip switch reconciliation
│   │   └── schema.ts               # Drizzle ORM relational schema (14 tables)
│   ├── routes/
│   │   └── api.ts                  # REST API router (projects, pins, clock, kconfig, export)
│   └── services/
│       ├── codegen.ts              # ESP-IDF project artifact generator
│       ├── idfRunner.ts            # Local ESP-IDF detection & runner helper
│       ├── kconfigSync.ts          # Bidirectional sdkconfig parser/serializer
│       ├── logger.ts               # Structured server logger
│       ├── resourceEstimator.ts    # Static DRAM / PSRAM / DMA & conflict estimator
│       └── zipBuilder.ts           # Zero-dependency ZIP bundle builder
├── shared/
│   ├── projectPresets.ts           # Starter project templates & target compatibility rules
│   └── types.ts                    # Shared TypeScript interfaces & chip target union
├── src/
│   ├── components/                 # TopBar, ModuleTabs, Modals, BottomTerminal, Kconfig UI
│   ├── lib/
│   │   ├── api.ts                  # Typed frontend API client
│   │   ├── boardPinMaps.ts         # Exact pin anchor coordinates per devboard image
│   │   ├── clockTreeModels.ts      # Per-target silicon clock topology & divider math
│   │   ├── menuconfigCatalog.ts    # Collapsible ESP-IDF menuconfig option catalog
│   │   └── pcbTraceRouter.ts       # 45° non-overlapping PCB trace routing engine
│   ├── pages/
│   │   ├── BoardSelectorPage.tsx
│   │   ├── ClockTreePage.tsx
│   │   ├── MemoryPartitionsPage.tsx
│   │   ├── PeripheralsRtosPage.tsx
│   │   ├── PinoutConfigPage.tsx
│   │   ├── PinoutPage.tsx
│   │   ├── PowerSleepPage.tsx
│   │   ├── ProjectManagerPage.tsx
│   │   └── ProjectsHomePage.tsx
│   ├── App.tsx                     # Root application shell & state orchestration
│   ├── index.css                   # Tailwind CSS v4 entry & design system tokens
│   └── main.tsx                    # React DOM entry point
├── .env.example                    # Environment variable template
├── .gitignore
├── index.html
├── metadata.json
├── package.json
├── server.ts                       # Express + WebSocket + Vite middleware entry point
├── tsconfig.json
└── vite.config.ts
```

---

## 🏗 System Architecture

ESP32 Code Symphony runs as a full-stack **React SPA + Express/WebSocket + SQLite** application. Configuration state is persisted locally in SQLite through Drizzle ORM, validated against real chip capability profiles, and compiled into ESP-IDF project artifacts on demand.

```mermaid
flowchart TB
    subgraph Client["Frontend (React 19 + Vite 8 + Tailwind v4)"]
        UI1["Board Selector"]
        UI2["Pinout & Configuration\n(pcbTraceRouter + boardPinMaps)"]
        UI3["Clock Configuration\n(clockTreeModels SVG Engine)"]
        UI4["Project Manager\n(Partitions + Codegen + Import)"]
        APIClient["Typed API Client (src/lib/api.ts)"]
        UI1 & UI2 & UI3 & UI4 --> APIClient
    end

    subgraph Server["Backend (Express 4 + WebSocket — server.ts)"]
        Router["REST API Router\n(/api/chips, /api/projects, ...)"]
        WS["WebSocket Server (/ws)\nReal-time Log Stream"]
        Profiles["Chip Profiles\n(6 JSON Silicon Definitions)"]
        Estimator["Resource & Conflict\nEstimator"]
        Codegen["Code Generator\n(CMake / sdkconfig / CSV / C)"]
        Kconfig["Reverse-Sync Parser\n(kconfigSync.ts)"]
        Zip["ZIP Builder\n(zipBuilder.ts)"]
        Idf["ESP-IDF Detector\n(idfRunner.ts)"]

        Router --> Profiles
        Router --> Estimator
        Router --> Codegen
        Router --> Kconfig
        Router --> Zip
        Router --> Idf
    end

    subgraph Storage["Local Persistence & Output"]
        SQLite[("SQLite (WAL)\nserver/db/app.sqlite\nDrizzle ORM (14 Tables)")]
        Workspace["Isolated Workspace Folder\n~/esp32-workspaces/<project>"]
        ZipOut["Downloadable .zip Bundle"]
    end

    APIClient <-->|"HTTP / JSON"| Router
    Client <-->|"WS"| WS
    Router <--> SQLite
    Codegen --> Workspace
    Zip --> ZipOut
    Kconfig <--> Workspace
```

### Core REST API Groups

| Endpoint Group | Purpose |
| :--- | :--- |
| `GET /api/chips`, `GET /api/env`, `GET /api/logs` | Chip capability metadata, local ESP-IDF/serial detection, server logs |
| `GET/POST/PATCH/DELETE /api/projects` | Project lifecycle, target switching & automatic peripheral reconciliation |
| `PUT/DELETE /api/projects/:id/pins` | GPIO mux assignments, pull/drive strength, RTC wake-up flags |
| `PUT /api/projects/:id/clock` | XTAL, CPU, APB, RTC/LP clock domain sources & flash speed/mode |
| `POST/PATCH/DELETE /api/projects/:id/{tasks,sync-objects,dma,ledc,adc}` | FreeRTOS tasks, sync objects, GDMA channels, LEDC PWM, ADC calibration |
| `POST/PATCH/DELETE /api/projects/:id/partitions` | Flash partition table editor with alignment/size validation & reset |
| `PUT /api/projects/:id/{sleep,kconfig}` & `/components` | Power & sleep profile, `CONFIG_*` overrides, ESP Component Registry entries |
| `GET /api/projects/:id/artifacts` | Live preview of generated ESP-IDF files |
| `POST /api/projects/:id/sync`, `GET /api/projects/:id/download` | Write generated project to workspace folder or download `.zip` archive |
| `POST /api/projects/:id/import` | Reverse-sync import from existing `sdkconfig` / `partitions.csv` / project files |

---

## 🧰 Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide React |
| **Visualization** | Custom SVG Schematics (Clock Tree), 45° Manhattan PCB Trace Router, HTML Canvas/DOM Pan & Zoom |
| **Backend** | Node.js (>= 20 LTS), Express 4, WebSocket (`ws`), `dotenv`, `zod`, `tsx` |
| **Database** | SQLite (`better-sqlite3`, WAL mode) + Drizzle ORM |
| **Embedded Target** | ESP-IDF v5.1+ (`CMakeLists.txt`, `sdkconfig.defaults`, `partitions.csv`, `idf_component.yml`) |
| **Automation** | Bash (`scripts/setup.sh`) & PowerShell (`scripts/setup.ps1`) |

---

## 🚀 How to Build

### 1. Check & Install Dependencies (Recommended)

Use the interactive setup script for your OS. It verifies every prerequisite, confirms locations if already installed, offers to install missing components or skip them, and re-verifies every installed tool.

**Linux (apt / dnf / yum / pacman / zypper):**
```bash
chmod +x scripts/setup.sh
./scripts/setup.sh
# Check only without installing:
./scripts/setup.sh --check-only
```

**Windows (PowerShell):**
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\setup.ps1
# Check only without installing:
powershell -ExecutionPolicy Bypass -File .\scripts\setup.ps1 -CheckOnly
```

### 2. Manual Setup

```bash
git clone <your-repo-url>
cd <repo-folder>
cp .env.example .env
npm install
```

### 3. Environment Variables

Configure optional variables in `.env` (see `.env.example`):

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3000` | HTTP & WebSocket server port |
| `NODE_ENV` | `development` | `development` (mounts Vite middleware) or `production` (serves `dist/`) |
| `ESP32_WORKSPACE_ROOT` | `~/esp32-workspaces` | Base directory for generated ESP-IDF project exports |
| `IDF_PATH` | *(optional)* | Local ESP-IDF SDK path used for version detection |

### 4. Development, Lint & Production Build

```bash
# Start full-stack dev server (Express + Vite middleware on http://localhost:3000)
npm run dev

# Type-check with TypeScript
npm run lint

# Build frontend production bundle into dist/
npm run build

# Clean build artifacts
npm run clean
```

---

## 🌐 How to Deploy

### Option A: Self-Hosted Node.js Server (Linux / Windows / VPS)

```bash
npm install
npm run build
NODE_ENV=production PORT=3000 npm start
```

On Windows PowerShell:
```powershell
$env:NODE_ENV="production"
$env:PORT="3000"
npm start
```

> Make sure the host has read/write permissions for `server/db/` (SQLite database & WAL files) and `ESP32_WORKSPACE_ROOT` (project export directory).

### Option B: Behind a Reverse Proxy (Nginx / Caddy)

Forward both standard HTTP traffic and the `/ws` WebSocket upgrade path to `http://127.0.0.1:3000`:

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}

location /ws {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
}
```

### Option C: Process Manager (PM2 / systemd)

```bash
pm2 start "NODE_ENV=production PORT=3000 npm start" --name esp32-code-symphony
pm2 save
```

### Using Generated Projects Locally

After exporting a `.zip` or syncing to `ESP32_WORKSPACE_ROOT`:

```bash
cd ~/esp32-workspaces/<your_project>
. $IDF_PATH/export.sh
idf.py set-target <esp32|esp32s3|esp32c3|esp32c6|esp32c5|esp32p4>
idf.py build flash monitor
```

---

## 🧹 Git Hygiene Note

The following runtime/local paths are excluded via `.gitignore`:
- `public/assets/aistudio/` — temporary uploaded chat attachments.
- `server/db/*.sqlite`, `*.sqlite-shm`, `*.sqlite-wal`, `*.sqlite-journal` — local SQLite runtime database and WAL sidecar files. On a fresh clone, the server automatically creates and initializes `server/db/app.sqlite` on first startup (board profiles live in `server/chipProfiles/*.json`, so no pre-seeded DB file is required).

If any of these were previously committed to your remote Git repository, untrack them without deleting local files:

```bash
git rm -r --cached public/assets/aistudio
git rm --cached server/db/app.sqlite server/db/app.sqlite-shm server/db/app.sqlite-wal
git commit -m "chore: stop tracking local attachments and runtime sqlite database"
git push
```

---

<div align="center">
  Built for embedded engineers who love visual clarity and clean ESP-IDF projects.
</div>
