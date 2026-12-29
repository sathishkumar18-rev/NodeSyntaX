<p align="center">
  <img src="docs/screenshots/banner.gif" alt="NodeSyntaX — Visual Flow IDE & Industrial Automation Runtime" width="100%" />
</p>

<p align="center">
  <strong>Build industrial automation, IoT workflows, live Operations Hub dashboards, and AI pipelines — visually in your browser.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Node.js-22%2B-339933?logo=node.js&logoColor=white" alt="Node.js 22+" />
  <img src="https://img.shields.io/badge/TypeScript-7.x-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/Built--In%20Nodes-119-00f078?labelColor=0b1015" alt="119 Built-In Nodes" />
  <img src="https://img.shields.io/badge/Dashboard%20Widgets-24-3b82f6?labelColor=0b1015" alt="24 Dashboard Widgets" />
  <img src="https://img.shields.io/badge/License-All%20Rights%20Reserved%20%2F%20TBD-slate" alt="License" />
</p>

---

## What Is NodeSyntaX?

**NodeSyntaX** is a **Node-RED-compatible visual flow programming IDE and industrial automation runtime**.

Instead of writing hundreds of lines of glue code to connect factory PLCs, sensors, web APIs, Excel files, databases, live operator dashboards, and AI models, you simply:

1. **Stop the runtime** (editing is safely locked while flows are running) and drag nodes onto the canvas from the grouped left palette.
2. **Wire them together** freely with smooth dragging, auto-arrange (`Ctrl+G` / `Ctrl+H`), and arrow-key nudging.
3. **Click `DEPLOY`** to save your flows and sync dashboard widgets (without auto-starting), then click **`Run`** when you are ready to execute live on the Node.js backend.

It is built to stay intuitive for beginners while offering real **IT + OT automation** control.

---

## How It Works (30-Second Overview)

```text
  [ Trigger / PLC / API ]  ──►  [ Transform / Logic / AI ]  ──►  [ Operations Hub / DB / Alert ]
         (Inputs)                     (Processing)                         (Outputs)
```

- **Safe Deploy → Run lifecycle:** Clicking **`DEPLOY`** saves flows and updates dashboard widgets while keeping the runtime stopped. **`Run`** stays disabled whenever **`DEPLOY`** is red (undeployed changes) and unlocks immediately after deploying.
- **No hardware needed to test:** NodeSyntaX ships with **native industrial protocol servers AND clients** built in pure Node.js. Spin up a local Modbus TCP, Siemens S7, SLMP/MC Protocol, Omron FINS, EtherNet/IP, CIP, CoAP, or CANbus/CANopen server right inside a flow and test over `localhost`.
- **Operations Hub Dashboard built in:** Opens straight into the **Operations Hub** with zero layout flash — customize sections, drag & drop cards while stopped, manage **Hidden Items** (**Show** or **Delete**), and save changes cleanly on **`DEPLOY`**.
- **Works with real Node-RED flows:** Import and export standard JSON flows through a unified Import/Export dialog (`Ctrl+E`).
- **Built-in documentation:** Every node includes inline help, sample input/output JSON, troubleshooting tips, and an offline HTML Reference Manual.

---

## What's New in the Latest Update

- **119 Built-In Nodes (24 Dashboard Widgets):** Added **KPI Card**, **Donut Chart**, **Ring Progress**, **Ranked Bars**, **Alerts**, **Timeline**, and **Map** widgets alongside the original 17 controls and displays.
- **Operations Hub Default Dashboard:** Switching from Flows to **Dashboard** opens directly into **Operations Hub** with no flash of the standard layout. Edit layout is enabled only when the runtime is stopped, and pressing **`DEPLOY`** clears `Dashboard*` back to `Dashboard`.
- **Hidden Items Management:** Each entry under **Hidden** in the dashboard layout editor now includes both **Show** and **Delete** (custom elements are permanently deleted; hidden flow widgets are removed cleanly from the dashboard without touching your flow nodes).
- **Safe Deploy → Run Flow Control:** Renamed **Start** to **Run**. Deploying no longer auto-starts flows (including on server boot), and **Run** is locked while **`DEPLOY`** is red.
- **Customizable Node Styles (`Hex / Line / Card`):** Choose node style in **User Settings** — automatically synced between the left palette and flow canvas, with squared play/inject buttons on compact nodes and full untruncated status/reading text underneath.
- **Smart Auto-Arrange & Keyboard Precision:**
  - **`Show Details` auto-arrange:** Turning **Show Details** on (`Ctrl+P` or toolbar switch) automatically spaces nodes on the active tab so expanded bodies, comments, card previews, and status lines never overlap — without marking flows dirty or locking **Run**.
  - **Compact Arrange (`Ctrl+H`):** Arranges nodes tightly with uniform equal spacing (`Ctrl+G` keeps standard spacing).
  - **Freehand Drag & Arrow Nudging:** Smooth pixel-level dragging on the canvas, plus plain **Arrow keys** (`20px`) and **Shift + Arrow** (`60px`) nudging for selected nodes when stopped.
  - **Unified Export Dialog (`Ctrl+E`):** Export button, menu option, and `Ctrl+E` open the same dialog box as Import.

---

## Screenshots & Animated Demos

Every visual below is captured from **NodeSyntaX** (`docs/screenshots/`).

### 1. Flow Editor, Inline `Show Details` & Live Debug Panel
Firing `inject` live with animated green wires, toggling **Show Details** on every node, and streaming real JSON messages into the **Debug** panel.

<p align="center">
  <img src="docs/screenshots/01-flow-editor.gif" alt="NodeSyntaX Flow Editor Animated Demo" width="100%" />
</p>

### 2. Grouped Industrial Palette (35 Built-In Nodes)
All industrial protocol families (**TCP**, **UDP**, **Modbus TCP**, **Modbus RTU**, **SLMP**, **MC Protocol**, **FINS**, **Siemens S7**, **EtherNet/IP**, **CIP**, **CoAP**, **CANbus**, **CANopen**, **OPC UA**, **EtherCAT**, **PROFINET**, **PROFIBUS**) expanded by default with full readable client & server names.

<p align="center">
  <img src="docs/screenshots/02-industrial-palette.gif" alt="NodeSyntaX Grouped Industrial Node Palette Animated Demo" width="100%" />
</p>

### 3. Built-In Node Help
Searching **`modbus tcp server`**, opening its live documentation, and browsing inputs, data types, and copyable sample code.

<p align="center">
  <img src="docs/screenshots/03-node-help.gif" alt="NodeSyntaX Built-In Node Help Animated Demo" width="100%" />
</p>

### 4. AI Flow Assistant
Integrated **AI Chat** panel switching between **Flows**, **Industrial / PLC**, **Scripts & Globals**, and **Troubleshoot** prompt modes.

<p align="center">
  <img src="docs/screenshots/04-ai-assistant.gif" alt="NodeSyntaX AI Flow Assistant Animated Demo" width="100%" />
</p>

### 5. Live Operator Dashboard
Real-time gauges, KPIs, alert indicators, controls, and multi-point trend charts powered by live flow bindings.

<p align="center">
  <img src="docs/screenshots/05-dashboard.gif" alt="NodeSyntaX Live Operator Dashboard Animated Demo" width="100%" />
</p>

### 6. Drag-and-Drop Dashboard Layout Editor
Opening widget properties, managing **Hidden Items** (**Show** / **Delete**), and arranging sections inside **Edit Layout** (available when runtime is stopped).

<p align="center">
  <img src="docs/screenshots/06-dashboard-editor.gif" alt="NodeSyntaX Dashboard Layout Editor Animated Demo" width="100%" />
</p>

---

## Complete Node Catalog (119 Built-In Nodes)

| Category | Count | What It Gives You |
| --- | :---: | --- |
| **Industrial & Fieldbus** | 35 | TCP/UDP In & Out, Modbus TCP/RTU, SLMP, MC Protocol, Omron FINS, Siemens S7, EtherNet/IP, CIP, CoAP, CANbus, CANopen, OPC UA, EtherCAT, PROFINET, PROFIBUS *(clients & servers)*, REST API |
| **Dashboard UI** | 24 | Text, Gauge, Chart, Table, Media, Notification/Toast, Button, Button Group, Switch, Slider, Numeric, Dropdown, Text Input, Date Picker, Colour Picker, Form, Template, **KPI Card**, **Donut Chart**, **Ring Progress**, **Ranked Bars**, **Alerts**, **Timeline**, **Map** |
| **Network** | 12 | HTTP In / Response / Request, MQTT In / Out, WebSocket In / Out, Email In / Out, Webhook In / Out, IFTTT Out |
| **Common** | 10 | Inject, Debug, Complete, Catch, Status, Link In / Out / Call, Comment, Junction |
| **Function & Logic** | 10 | Function (JavaScript), PowerShell, Multi-Language Script, Switch, Change, Range, Template (Mustache), Delay, Trigger, Filter (RBE) |
| **AI & MCP** | 10 | MCP Server, MCP Tool, MCP Response, MCP Client, AI Prompt, AI Agent, AI Classifier, AI Extractor, AI Web Search, AI Embed |
| **Database** | 6 | SQLite (`node:sqlite`), MySQL, PostgreSQL, MSSQL, Oracle *(optional)*, ODBC *(optional)* |
| **Sequence** | 4 | Split, Join, Sort, Batch |
| **Parser** | 4 | JSON, CSV, YAML, XML |
| **Storage** | 4 | Read File, Write File, Excel Read, Excel Write |

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl + G` | Auto-arrange selected nodes neatly (standard spacing) |
| `Ctrl + Shift + G` | Auto-arrange entire active tab neatly |
| `Ctrl + H` | Auto-arrange compactly with equal spacing *(also in flow menu)* |
| `Arrow keys` | Nudge selected nodes by one step (`20px`) when stopped |
| `Shift + Arrow` | Nudge selected nodes by `60px` when stopped |
| `Ctrl + P` | Toggle **Show Details** (auto-arranges to avoid overlap when enabled) |
| `Ctrl + E` | Open the Export dialog |
| `Ctrl + Z` / `Ctrl + Y` | Undo / Redo |
| `Ctrl + A` / `C` / `X` / `V` / `J` | Select all, Copy, Cut, Paste, Duplicate |
| `Delete / Backspace` | Delete selected nodes or wire |

---

## Industrial Protocol Support Matrix

| Protocol | Client | Server | Transport / Typical Port | Extra Package Needed? |
| --- | :---: | :---: | --- | --- |
| **Modbus TCP** | Yes | Yes (FC01–FC16) | TCP (`502` or `5020`) | Built-in |
| **Modbus RTU** | Yes | Yes (CRC-16) | RTU-over-TCP (`5021`) / RS-485 | Built-in (TCP) · `serialport` (RS-485) |
| **SLMP / MC Protocol** | Yes | Yes (3E Binary & ASCII) | TCP (`5007` / `5000`) | Built-in |
| **Omron FINS** | Yes | Yes (UDP & TCP handshake) | UDP/TCP (`9600`) | Built-in |
| **Siemens S7** | Yes | Yes (TPKT + COTP + S7) | ISO-on-TCP (`102` or `1102`) | Built-in |
| **EtherNet/IP & CIP** | Yes | Yes (Tag & Explicit Attr) | TCP (`44818`) | Built-in |
| **CoAP (RFC 7252)** | Yes | Yes (GET/POST/PUT/DELETE) | UDP (`5683`) | Built-in |
| **CANbus / CANopen** | Yes | Yes (SLCAN + SDO OD) | TCP SLCAN / SocketCAN | Built-in (SLCAN) · `socketcan` (Linux) |
| **PROFINET** | Yes | UDP listener | UDP (`34964`) | Built-in (UDP) · `node-profinet` |
| **OPC UA** | Yes | Yes | TCP (`4840`) | `node-opcua` |
| **PROFIBUS DP** | Yes | Yes | RS-485 Serial | `profibus` / `serialport` |
| **EtherCAT** | Yes | Stub | Raw Ethernet | `node-ethercat` / `soem` |

> **Tip for Linux & macOS users:** Ports below `1024` (like `102` and `502`) need administrator privileges. Use unprivileged ports such as **`1102`** or **`5020`** for local testing.

---

## Quick Start (Run Locally in 2 Minutes)

### Requirements
- **Node.js 22 or newer** (needed for built-in `node:sqlite`)
- **npm**

### Steps

```bash
# 1. Clone the repository
git clone https://github.com/sathishkumar18-rev/NodeSyntaX.git
cd NodeSyntaX

# 2. Install packages
npm install

# 3. Create your environment file
cp .env.example .env
# Optional: add your GEMINI_API_KEY in .env to enable AI Chat and AI nodes

# 4. Start the app (runs on http://localhost:3000)
npm run dev
```

Open **`http://localhost:3000`**, arrange your flow, click **`DEPLOY`** (runtime stays stopped until you're ready), and then click **`Run`**.

### Useful Commands

| Command | What It Does |
| --- | --- |
| `npm run dev` | Starts the full-stack Express + WebSocket + Vite dev server (`tsx server.ts`) |
| `npm run build` | Builds the production frontend bundle (`vite build`) |
| `npm run start` | Runs the production server (`node server.ts`) |
| `npm run lint` | Runs TypeScript type checking (`tsc --noEmit`) |
| `npm run clean` | Removes build output files |

---

## Environment Variables

Copy `.env.example` to `.env` (never commit `.env` to GitHub):

| Variable | Needed For | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | AI features (optional) | Enables the AI Flow Assistant and 6 Gemini AI nodes |
| `APP_URL` | Reverse proxy (optional) | Public base URL when hosted behind a proxy or domain |
| `IFTTT_WEBHOOK_KEY` | `ifttt out` (optional) | Default Maker Webhooks key |
| `PORT` | Custom port (optional) | Overrides the default HTTP port `3000` |

---

## Live Endpoint Prefixes

| Feature | URL Pattern |
| --- | --- |
| HTTP In nodes | `http://localhost:3000/http/<path>` |
| Webhook In nodes | `http://localhost:3000/webhook/<path>` |
| MCP Server nodes | `http://localhost:3000/mcp/<path>` |
| WebSocket flow nodes | `ws://localhost:3000/ws/flow/<path>` |
| Uploaded Media Library | `http://localhost:3000/api/media/<filename>` |

---

## Installing Optional Hardware / DB Drivers

Over 100 nodes work right away after `npm install`. If you need real fieldbus hardware, OPC UA, Oracle, or ODBC drivers, install them inside `NodeSyntaX/nodes/`:

```bash
cd NodeSyntaX/nodes

# OPC UA client & server
npm install node-opcua

# RS-485 serial (Modbus RTU serial & PROFIBUS)
npm install serialport

# Linux SocketCAN (CANbus & CANopen)
npm install socketcan

# Fieldbus drivers
npm install profibus node-profinet node-ethercat

# Oracle & ODBC databases
npm install oracledb odbc
```

*(Note: `script`, `powershell`, and C# `ui_template` modes use host runtimes like Python, Bash, gcc/g++, PowerShell, or the .NET SDK already available on your system `PATH`.)*

---

## Project Structure

```text
.
├── docs/
│   ├── screenshots/               # Animated GIFs + banner PNG
│   └── GITHUB_PROFILE_CONTENT.md  # Ready-to-copy repo description, profile snippet & release notes
├── NodeSyntaX/                    # Runtime workspace folder (flows/context/media/optional nodes)
├── server.ts                      # Express + WebSocket + Vite entry point
├── server/
│   ├── engine.ts                  # Flow execution engine (Deploy stays stopped until Run)
│   ├── ai-chat.ts                 # Embedded Gemini AI flow assistant
│   ├── industrial/
│   │   ├── palette.ts             # 35 industrial node definitions
│   │   ├── protocol-codecs.ts     # Pure Node.js binary protocol encoders/decoders
│   │   ├── servers.ts             # Native TCP/UDP industrial protocol servers
│   │   ├── fieldbus.ts            # Optional driver bridges (Serial/CAN/PROFIBUS/etc.)
│   │   ├── opcua.ts               # Optional node-opcua client/server bridge
│   │   └── runtime.ts             # Industrial node lifecycle & dispatch
│   ├── integrations/              # AI, MCP, Webhook, IFTTT handlers
│   └── persistence.ts             # Flow, dashboard layout, context & media storage
├── src/
│   ├── components/
│   │   ├── NodeSyntaXCanvas.tsx   # Freehand drag-and-drop canvas & Hex/Line/Card styles
│   │   ├── CompactNodeBody.tsx    # Compact node styling synced with palette
│   │   ├── DashboardView.tsx      # Operations Hub live operator dashboard
│   │   ├── DashboardEditorView.tsx# Layout editor & Hidden Items (Show / Delete)
│   │   ├── PaletteSidebar.tsx     # Grouped node palette (synced with Hex/Line/Card)
│   │   └── ...                    # Editor drawer, Export/Import modal, AI Chat, Logs
│   ├── data/
│   │   ├── nodeHelp.ts            # Complete built-in node documentation
│   │   └── shortcuts.ts           # Keyboard shortcuts overlay data
│   ├── utils/
│   │   ├── autoArrange.ts         # Normal (Ctrl+G), compact (Ctrl+H) & Show Details layout
│   │   ├── dashboardLayout.ts     # Operations Hub layout builder & resolution
│   │   └── ...                    # Colors, card helpers & offline HTML Reference Manual
│   └── App.tsx                    # Main workspace shell (Deploy → Run lifecycle)
├── .env.example                   # Environment variable template
└── package.json
```

---

## Before Publishing to GitHub

1. **Protect local runtime files** — ensure these lines are in `.gitignore`:
   ```gitignore
   NodeSyntaX/data/
   NodeSyntaX/nodes/node_modules/
   ```
2. **Never commit `.env`** — only `.env.example` should be pushed.
3. **Add a `LICENSE` file** that matches your distribution goal.

---

## License

Choose the license that fits your goal and add a `LICENSE` file in the repository root:

- **Commercial / Selling under your copyright:** Use **All Rights Reserved (Proprietary)** with your copyright notice (e.g., `Copyright (c) 2026 sathishkumar18-rev. All rights reserved.`).
- **Open source:** Use a standard open-source license such as **MIT** or **Apache-2.0**.

*(Direct runtime dependencies in `package.json` use permissive licenses such as MIT, ISC, BSD, and Apache-2.0 — review any optional drivers you bundle before commercial redistribution.)*
