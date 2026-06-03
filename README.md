# ⬡ MCLaunch

A friendly Minecraft Java server manager for non-technical users. Point it at your server folder and get a clean GUI to start/stop the server, manage the whitelist, tweak settings, and monitor the console — no terminal required.

---

## Features

- **Drag & drop** or browse to your server folder
- **Start / Stop** the server with one click
- **IP + port** displayed front and center, click to copy
- **RAM slider** — set memory without touching JVM args
- **Whitelist editor** — add/remove players by username or UUID
- **Settings panel** — port, MOTD, gamemode, difficulty, online mode
- **Live console** with command input
- **EULA prompt** — handles the eula.txt acceptance for first-time setups
- macOS, Windows, and Linux compatible (Electron)

---

## Prerequisites

- [Node.js](https://nodejs.org/) 18 or newer
- [Java](https://adoptium.net/) 17 or 21 (required to run the Minecraft server itself)

---

## Setup

```bash
# 1. Clone or download this folder
cd mclaunch

# 2. Install dependencies
npm install

# 3. Run
npm start
```

---

## Usage

1. Launch MCLaunch (`npm start`)
2. Click **Browse** (or drag your server folder into the window)
3. The **Overview** tab shows your local IP and port — share this with players on the same network
4. Hit **Start** — if it's a first-time setup, MCLaunch will prompt you to accept the Minecraft EULA
5. Use the **Settings** tab to change RAM, port, gamemode, etc. — click **Save** after making changes
6. Use the **Whitelist** tab to add/remove players
7. The **Console** tab shows all server output and lets you run commands (e.g. `op username`, `time set day`)

> **Tip:** After changing settings, restart the server for changes to take effect.

---

## Building a distributable (optional)

To package MCLaunch as a standalone `.app` (macOS) or `.exe` (Windows):

```bash
npm install --save-dev electron-builder

# Add to package.json scripts:
# "build": "electron-builder"

npm run build
```

---

## File layout

```
mclaunch/
├── main.js          # Electron main process (server lifecycle, file I/O)
├── preload.js       # Secure IPC bridge
├── renderer/
│   ├── index.html   # UI
│   └── app.js       # UI logic
├── package.json
└── README.md
```

---

## Notes

- Settings are saved to `server.properties` and `whitelist.json` inside your server folder — exactly where Minecraft expects them.
- JVM args are saved to `jvm_args.txt` in the server folder so they persist between sessions.
- The RAM slider updates `-Xmx` and sets `-Xms` to half that value automatically.
- Player avatars in the whitelist are fetched from `mc-heads.net` — they won't load without an internet connection, but the whitelist still works fine.
