<p align="center">
  <img src="docs/screenshots/banner.svg" alt="NodeSyntaX — Visual Flow IDE & Industrial Automation Runtime" width="100%" />
</p>

<p align="center">
  <strong>Build industrial automation, IoT workflows, live dashboards, and AI pipelines — visually in your browser.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Node.js-22%2B-339933?logo=node.js&logoColor=white" alt="Node.js 22+" />
  <img src="https://img.shields.io/badge/TypeScript-7.x-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/Built--In%20Nodes-112-00f078?labelColor=0b1015" alt="112 Built-In Nodes" />
  <img src="https://img.shields.io/badge/License-All%20Rights%20Reserved%20%2F%20TBD-slate" alt="License" />
</p>

---

## What Is NodeSyntaX?

**NodeSyntaX** is a **Node-RED-compatible visual flow programming IDE and industrial automation runtime**.

Instead of writing hundreds of lines of glue code to connect factory PLCs, sensors, web APIs, Excel files, databases, operator dashboards, and AI models, you simply:

1. **Drag nodes** onto the canvas from the grouped left palette (all expanded by default so everything is easy to find).
2. **Wire them together** to describe how data moves and transforms.
3. **Click `DEPLOY`** to run everything live inside your Node.js backend — and watch values update instantly on your debug console and live dashboard.

It is designed to be easy for beginners to understand and powerful enough for real **IT + OT automation**.

---

## How It Works (30-Second Overview)

```text
  [ Trigger / PLC / API ]  ──►  [ Transform / Logic / AI ]  ──►  [ Dashboard / Database / Alert ]
         (Inputs)                     (Processing)                        (Outputs)
```

- **No hardware needed to test:** NodeSyntaX ships with **native industrial protocol servers AND clients** built in pure Node.js. You can spin up a local Modbus TCP, Siemens S7, SLMP/MC Protocol, Omron FINS, EtherNet/IP, CIP, CoAP, or CANbus/CANopen server inside a flow and read/write to it immediately over `localhost`.
- **Works with real Node-RED flows:** Import and export standard JSON flow files.
- **Documentation inside the app:** Every one of the **112 built-in nodes** includes built-in help, sample input/output JSON, troubleshooting tips, and an offline HTML Reference Manual.

---

## Screenshots (Actual App Captures)

All screenshots below were captured directly from the live running **NodeSyntaX** app on `http://localhost:3000`.

### 1. Flow Editor, Inline `Show Details` & Live Debug Panel
Full visual workspace with expanded node categories on the left, **Show Details** enabled on every node, live status badges and wire animations, and real-time JSON output in the **Debug** panel.

<p align="center">
  <img src="docs/screenshots/01-flow-editor.png" alt="NodeSyntaX Flow Editor with Show Details and Live Debug Output" width="100%" />
</p>

### 2. Grouped Industrial Palette (35 Built-In Nodes)
All industrial protocol families (**TCP**, **UDP**, **Modbus TCP**, **Modbus RTU**, **SLMP**, **MC Protocol**, **FINS**, **Siemens S7**, **EtherNet/IP**, **CIP**, **CoAP**, **CANbus**, **CANopen**, **OPC UA**, **EtherCAT**, **PROFINET**, **PROFIBUS**) expanded by default with full readable client & server names.

<p align="center">
  <img src="docs/screenshots/02-industrial-palette.png" alt="NodeSyntaX Grouped Industrial Node Palette and Classic Flow View" width="100%" />
</p>

### 3. Built-In Node Help (112 / 112 Docs)
Searchable in-app documentation for every built-in node — shown here open on **`modbus tcp server`** with inputs, data types, and copyable sample code.

<p align="center">
  <img src="docs/screenshots/03-node-help.png" alt="NodeSyntaX Built-In Node Help for Modbus TCP Server" width="100%" />
</p>

### 4. AI Flow Assistant
Integrated **AI Chat** panel with prompt modes (**Flows**, **Industrial / PLC**, **Scripts & Globals**, **Troubleshoot**) and one-click starter prompts.

<p align="center">
  <img src="docs/screenshots/04-ai-assistant.png" alt="NodeSyntaX AI Flow Assistant Panel" width="100%" />
</p>

### 5. Live Operator Dashboard
Real-time telemetry screen with gauge warning state (`39.6 °C`), live multi-point trend chart, alert status readout, trigger button, and toggle switch.

<p align="center">
  <img src="docs/screenshots/05-dashboard.png" alt="NodeSyntaX Live Operator Dashboard" width="100%" />
</p>

### 6. Drag-and-Drop Dashboard Layout Editor
Customize groups, column spans, widget sizing, and variable bindings visually inside **Edit Dashboard Layout**.

<p align="center">
  <img src="docs/screenshots/06-dashboard-editor.png" alt="NodeSyntaX Drag-and-Drop Dashboard Layout Editor" width="100%" />
</p>

---

## Complete Node Catalog (112 Built-In Nodes)

| Category | Count | What It Gives You |
| --- | :---: | --- |
| **Industrial & Fieldbus** | 35 | TCP/UDP In & Out, Modbus TCP/RTU, SLMP, MC Protocol, Omron FINS, Siemens S7, EtherNet/IP, CIP, CoAP, CANbus, CANopen, OPC UA, EtherCAT, PROFINET, PROFIBUS *(clients & servers)*, REST API |
| **Dashboard UI** | 17 | Text, Gauge, Chart, Table, Media, Notification/Toast, Button, Button Group, Switch, Slider, Numeric, Dropdown, Text Input, Date Picker, Colour Picker, Form, Template |
| **Network** | 12 | HTTP In / Response / Request, MQTT In / Out, WebSocket In / Out, Email In / Out, Webhook In / Out, IFTTT Out |
| **Common** | 10 | Inject, Debug, Complete, Catch, Status, Link In / Out / Call, Comment, Junction |
| **Function & Logic** | 10 | Function (JavaScript), PowerShell, Multi-Language Script, Switch, Change, Range, Template (Mustache), Delay, Trigger, Filter (RBE) |
| **AI & MCP** | 10 | MCP Server, MCP Tool, MCP Response, MCP Client, AI Prompt, AI Agent, AI Classifier, AI Extractor, AI Web Search, AI Embed |
| **Database** | 6 | SQLite (`node:sqlite`), MySQL, PostgreSQL, MSSQL, Oracle *(optional)*, ODBC *(optional)* |
| **Sequence** | 4 | Split, Join, Sort, Batch |
| **Parser** | 4 | JSON, CSV, YAML, XML |
| **Storage** | 4 | Read File, Write File, Excel Read, Excel Write |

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
git clone https://github.com/<your-username>/<your-repo>.git
cd <your-repo>

# 2. Install packages
npm install

# 3. Create your environment file
cp .env.example .env
# Optional: add your GEMINI_API_KEY in .env to enable AI Chat and AI nodes

# 4. Start the app (runs on http://localhost:3000)
npm run dev
```

Open **`http://localhost:3000`**, drag a few nodes onto the canvas (or try a Modbus TCP loopback pair!), and click **`DEPLOY`**.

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
│   ├── screenshots/               # Actual app PNG screenshots + hero banner
│   └── GITHUB_PROFILE_CONTENT.md  # Ready-to-copy repo description, topics & release notes
├── NodeSyntaX/                    # Runtime workspace folder (flows/context/media/optional nodes)
├── server.ts                      # Express + WebSocket + Vite entry point
├── server/
│   ├── engine.ts                  # Flow execution engine & runtime state
│   ├── ai-chat.ts                 # Embedded Gemini AI flow assistant
│   ├── industrial/
│   │   ├── palette.ts             # 35 industrial node definitions
│   │   ├── protocol-codecs.ts     # Pure Node.js binary protocol encoders/decoders
│   │   ├── servers.ts             # Native TCP/UDP industrial protocol servers
│   │   ├── fieldbus.ts            # Optional driver bridges (Serial/CAN/PROFIBUS/etc.)
│   │   ├── opcua.ts               # Optional node-opcua client/server bridge
│   │   └── runtime.ts             # Industrial node lifecycle & dispatch
│   ├── integrations/              # AI, MCP, Webhook, IFTTT handlers
│   └── persistence.ts             # Flow, context & media storage
├── src/
│   ├── components/
│   │   ├── NodeSyntaXCanvas.tsx   # Visual drag-and-drop flow editor canvas
│   │   ├── NodeSyntaXLogo.tsx     # Brand icon component
│   │   ├── PaletteSidebar.tsx     # Grouped node palette (expanded by default)
│   │   └── ...                    # Editor drawer, Dashboard, AI Chat, Logs
│   ├── data/nodeHelp.ts           # Complete built-in docs for all 112 nodes
│   ├── utils/                     # Colors, styling & offline HTML Reference Manual
│   └── App.tsx                    # Main workspace shell
├── .env.example                   # Environment variable template
└── package.json
```

---

## Before Publishing to GitHub

1. **Add runtime folders to `.gitignore`** if you don't want local flow data or optional installed node packages pushed:
   ```gitignore
   NodeSyntaX/data/
   NodeSyntaX/nodes/node_modules/
   ```
2. **Choose your license** (see below) and add a `LICENSE` file.

---

## License

Choose the license that fits your goal and add a `LICENSE` file in the repository root:

- **Commercial / Selling under your copyright:** Use **All Rights Reserved (Proprietary)** with your copyright notice (e.g., `Copyright (c) 2026 <Your Name / Company>. All rights reserved.`) and distribute either via private repository or a commercial license agreement.
- **Open source:** Use a standard open-source license such as **MIT** or **Apache-2.0**.

*(Direct runtime dependencies in `package.json` use permissive licenses such as MIT, ISC, BSD, and Apache-2.0 — review any optional drivers you bundle before commercial redistribution.)*
