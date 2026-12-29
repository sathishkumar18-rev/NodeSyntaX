# GitHub Profile & Repository Setup Kit — NodeSyntaX

Ready-to-copy content tailored for **[sathishkumar18-rev/NodeSyntaX](https://github.com/sathishkumar18-rev/NodeSyntaX)** reflecting the latest updated app.

---

## 1. Repository Details (GitHub → Settings / About)

- **Repository Name:** `NodeSyntaX`
- **Short Description (About box — max 350 chars):**
  > Visual flow IDE & industrial automation runtime (Node-RED compatible). 119 built-in nodes, native PLC client/server pairs (Modbus, S7, SLMP, MC, FINS, EIP, CoAP, CAN), Operations Hub dashboard (24 widgets), Deploy→Run control, SQL, MCP & AI.
- **Website (optional):** Your hosted demo URL or product landing page
- **Topics (tags):**
  `nodejs` `typescript` `react` `industrial-automation` `iot` `scada` `plc` `modbus` `siemens-s7` `opc-ua` `flow-based-programming` `visual-programming` `node-red` `dashboard` `ai` `mcp`

---

## 2. GitHub Profile README Snippet (for `sathishkumar18-rev/sathishkumar18-rev`)

Paste this into your GitHub profile `README.md` to showcase **NodeSyntaX**:

```markdown
### Featured Project: [NodeSyntaX](https://github.com/sathishkumar18-rev/NodeSyntaX)

![NodeSyntaX Banner](https://raw.githubusercontent.com/sathishkumar18-rev/NodeSyntaX/main/docs/screenshots/banner.gif)

A browser-based **visual flow IDE & industrial automation runtime** with **119 built-in nodes**, **24 Operations Hub dashboard widgets**, native **PLC client & server loopback testing** (Modbus TCP/RTU, Siemens S7, SLMP, MC Protocol, Omron FINS, EtherNet/IP, CIP, CoAP, CANbus/CANopen), SQL databases, MCP, and Gemini AI.

- Zero hardware needed to test industrial protocols locally
- Safe **Deploy → Run** lifecycle with stopped-runtime flow & dashboard layout editing
- **Hex / Line / Card** node styles synced across palette and canvas, smart `Show Details` auto-arrange, `Ctrl+H` compact arrange & arrow-key nudging
- Instant **Operations Hub** dashboard with **Show / Delete** control for hidden items
- Import/export standard Node-RED-compatible JSON flows via a unified dialog
```

---

## 3. Pinned Repository Description (short card text)

> Visual flow IDE & industrial automation runtime — 119 nodes, 24 Operations Hub widgets, native PLC clients/servers, Deploy→Run control, SQL, MCP & AI.

---

## 4. Updated Release Notes (`v1.1.0`)

```markdown
## NodeSyntaX v1.1.0 — Operations Hub & Workflow Polish

### Dashboard & Operations Hub
- **24 Dashboard UI Widgets** — added KPI Card, Donut Chart, Ring Progress, Ranked Bars, Alerts, Timeline, and Map
- **Instant Operations Hub** — opens directly into Operations Hub with no flash of the standard layout (preloaded during startup)
- **Edit Layout Lock** — layout editing & drag-and-drop are enabled only when runtime is stopped; pressing **Deploy** saves changes and clears `Dashboard*` → `Dashboard`
- **Hidden Items Control** — added **Delete** alongside **Show** under **Hidden** (deletes custom elements permanently; removes hidden flow widgets from the dashboard without touching flow nodes)

### Editor & Visuals
- **Hex / Line / Card Node Styles** — moved selector to User Settings and synced across both the left palette and canvas
- **Freehand Canvas & Crisp Readouts** — smooth pixel-level dragging, squared play/inject buttons on compact nodes, and untruncated full text status/reading readouts with rectangle indicators
- **Auto-Arrange on Show Details** — turning **Show Details** on (`Ctrl+P` or toolbar switch) automatically spaces nodes cleanly so expanded bodies, comments, card previews, and status lines never overlap
- **Compact Arrange & Nudging** — added `Ctrl+H` (**Auto arrange compact** with equal spacing) alongside `Ctrl+G`, plus plain **Arrow keys** (`20px`) and **Shift+Arrow** (`60px`) nudging
- **Unified Export Dialog** — Export button, menu option, and `Ctrl+E` now open the same dialog box as Import

### Runtime Control
- **Safe Deploy → Run Lifecycle** — renamed **Start** to **Run**; deploying keeps the runtime stopped until **Run** is pressed, and **Run** stays disabled while **Deploy** is red
```

---

## 5. Pre-Push Checklist

- [x] **Real animated GIFs ready** in `docs/screenshots/` (`banner.gif` and `01-flow-editor.gif` through `06-dashboard-editor.gif`, plus `banner.png`).
- [ ] **Protect local runtime files** — ensure `.gitignore` contains:
  ```gitignore
  NodeSyntaX/data/
  NodeSyntaX/nodes/node_modules/
  ```
- [ ] **Verify `.env` is NOT committed** — only `.env.example` should be in Git.
- [ ] **Add your `LICENSE` file** — choose **Proprietary / All Rights Reserved** (`Copyright (c) 2026 sathishkumar18-rev. All rights reserved.`) or **MIT / Apache-2.0**.
- [ ] **Optional after export:** Re-capture fresh GIFs of the new Operations Hub, `Hex/Line/Card` styles, and `Deploy → Run` toolbar if you want the animations to show the latest UI updates.
