const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const os = require('os');
const net = require('net');

let mainWindow;
let serverProcess = null;
let serverFolder = null;
let consoleLines = [];

// ─── Window ──────────────────────────────────────────────────────────────────

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1000,
    height: 800,
    minWidth: 1000,
    minHeight: 800,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    backgroundColor: '#1a1c20',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    icon: path.join(__dirname, 'assets', 'icon.png'),
    show: false,
  });

  mainWindow.loadFile('renderer/index.html');

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('closed', () => {
    if (serverProcess) {
      serverProcess.kill();
    }
  });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (serverProcess) serverProcess.kill();
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

// ─── Helpers ─────────────────────────────────────────────────────────────────

function getLocalIP() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return '127.0.0.1';
}

async function getPublicIP() {
  try {
    const res = await fetch('https://api.ipify.org?format=json');
    const data = await res.json();
    return data.ip || getLocalIP();
  } catch {
    return getLocalIP();
  }
}

function parseServerProperties(folder) {
  const propsPath = path.join(folder, 'server.properties');
  const props = {};
  if (!fs.existsSync(propsPath)) return props;
  const lines = fs.readFileSync(propsPath, 'utf8').split('\n');
  for (const line of lines) {
    if (line.startsWith('#') || !line.includes('=')) continue;
    const [key, ...rest] = line.split('=');
    props[key.trim()] = rest.join('=').trim();
  }
  return props;
}

function writeServerProperties(folder, updates) {
  const propsPath = path.join(folder, 'server.properties');
  if (!fs.existsSync(propsPath)) return false;

  let content = fs.readFileSync(propsPath, 'utf8');
  for (const [key, value] of Object.entries(updates)) {
    const regex = new RegExp(`^(${key}=).*`, 'm');
    if (regex.test(content)) {
      content = content.replace(regex, `$1${value}`);
    } else {
      content += `\n${key}=${value}`;
    }
  }
  fs.writeFileSync(propsPath, content, 'utf8');
  return true;
}

function getWhitelist(folder) {
  const wlPath = path.join(folder, 'whitelist.json');
  if (!fs.existsSync(wlPath)) return [];
  try {
    return JSON.parse(fs.readFileSync(wlPath, 'utf8'));
  } catch { return []; }
}

function writeWhitelist(folder, list) {
  fs.writeFileSync(path.join(folder, 'whitelist.json'), JSON.stringify(list, null, 2));
}

function findServerJar(folder) {
  const files = fs.readdirSync(folder);
  // Exact name priority first (server.jar is the recommended rename for any server)
  const exactPriority = ['server.jar', 'minecraft_server.jar', 'spigot.jar', 'paper.jar', 'fabric-server-launch.jar', 'purpur.jar', 'forge.jar'];
  for (const name of exactPriority) {
    if (files.includes(name)) return name;
  }
  // Match versioned jars by known prefixes, e.g. paper-1.21.4-196.jar
  const prefixPriority = ['paper-', 'spigot-', 'purpur-', 'forge-', 'fabric-', 'minecraft_server.'];
  for (const prefix of prefixPriority) {
    const match = files.find(f => f.startsWith(prefix) && f.endsWith('.jar'));
    if (match) return match;
  }
  // Fall back to any .jar that doesn't look like a library
  return files.find(f => f.endsWith('.jar') && !f.includes('log') && !f.includes('lib') && !f.includes('bundler'));
}

function getJavaPath() {
  // Try to find Java in common locations on macOS/Linux/Windows
  if (process.platform === 'win32') {
    const winPaths = [
      'C:\\Program Files\\Java\\jre*\\bin\\java.exe',
      'C:\\Program Files\\Eclipse Adoptium\\jdk*\\bin\\java.exe',
    ];
    // Just return java and rely on PATH
    return 'java';
  }
  // macOS: try /usr/bin/java which triggers JDK install prompt, also homebrew
  const candidates = [
    '/usr/bin/java',
    '/usr/local/bin/java',
    '/opt/homebrew/opt/openjdk/bin/java',
    '/opt/homebrew/opt/openjdk@21/bin/java',
    '/opt/homebrew/opt/openjdk@17/bin/java',
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return 'java';
}

function parseMemoryFromJvm(jvmArgs) {
  const xmx = (jvmArgs || '').match(/-Xmx(\d+)([MmGg])/);
  if (!xmx) return 2048;
  const val = parseInt(xmx[1]);
  const unit = xmx[2].toLowerCase();
  return unit === 'g' ? val * 1024 : val;
}

function readJvmArgs(folder) {
  const jvmPath = path.join(folder, 'jvm_args.txt');
  if (fs.existsSync(jvmPath)) return fs.readFileSync(jvmPath, 'utf8').trim();
  return '-Xmx2048M -Xms1024M';
}

function writeJvmArgs(folder, args) {
  fs.writeFileSync(path.join(folder, 'jvm_args.txt'), args);
}

// ─── IPC Handlers ────────────────────────────────────────────────────────────

ipcMain.handle('pick-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory'],
    title: 'Select your Minecraft server folder',
  });
  if (result.canceled || !result.filePaths.length) return null;
  return result.filePaths[0];
});

ipcMain.handle('pick-jar', async (_, folder) => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    title: 'Select the server .jar file',
    defaultPath: folder || undefined,
    filters: [{ name: 'JAR files', extensions: ['jar'] }],
  });
  if (result.canceled || !result.filePaths.length) return null;
  // Return just the filename (must be inside the server folder)
  const picked = result.filePaths[0];
  const basename = path.basename(picked);
  const pickedDir = path.dirname(picked);
  if (folder && pickedDir !== folder) return { error: 'Please pick a .jar file inside your server folder.' };
  return basename;
});

ipcMain.handle('load-server', async (_, folder) => {
  serverFolder = folder;
  const jar = findServerJar(folder);
  if (!jar) return { error: 'No .jar file found in this folder.' };

  const props = parseServerProperties(folder);
  const whitelist = getWhitelist(folder);
  const jvmArgs = readJvmArgs(folder);
  const ip = await getPublicIP();

  return {
    folder,
    jar,
    ip,
    port: props['server-port'] || '25565',
    maxPlayers: props['max-players'] || '20',
    motd: props['motd'] || 'A Minecraft Server',
    whitelist,
    whitelistEnabled: props['white-list'] === 'true',
    jvmArgs,
    ramMB: parseMemoryFromJvm(jvmArgs),
    difficulty: props['difficulty'] || 'normal',
    gamemode: props['gamemode'] || 'survival',
    onlineMode: props['online-mode'] !== 'false',
  };
});

ipcMain.handle('save-settings', async (_, settings) => {
  if (!serverFolder) return { ok: false };

  const propsUpdates = {
    'server-port': settings.port,
    'max-players': settings.maxPlayers,
    'motd': settings.motd,
    'white-list': settings.whitelistEnabled ? 'true' : 'false',
    'difficulty': settings.difficulty,
    'gamemode': settings.gamemode,
    'online-mode': settings.onlineMode ? 'true' : 'false',
  };
  writeServerProperties(serverFolder, propsUpdates);
  writeWhitelist(serverFolder, settings.whitelist);
  writeJvmArgs(serverFolder, settings.jvmArgs);
  return { ok: true };
});

ipcMain.handle('start-server', async (_, { folder, jar, jvmArgs }) => {
  if (serverProcess) return { ok: false, error: 'Server already running.' };

  serverFolder = folder;
  consoleLines = [];

  const java = getJavaPath();
  const extraArgs = jvmArgs.split(/\s+/).filter(Boolean);
  const args = [...extraArgs, '-jar', jar, '--nogui'];

  serverProcess = spawn(java, args, {
    cwd: folder,
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const push = (line, type) => {
    const entry = { line, type, ts: Date.now() };
    consoleLines.push(entry);
    if (consoleLines.length > 500) consoleLines.shift();
    mainWindow?.webContents.send('console-line', entry);
  };

  serverProcess.stdout.on('data', d => {
    d.toString().split('\n').filter(Boolean).forEach(l => push(l, 'out'));
  });
  serverProcess.stderr.on('data', d => {
    d.toString().split('\n').filter(Boolean).forEach(l => push(l, 'err'));
  });
  serverProcess.on('close', code => {
    push(`Server process exited (code ${code})`, 'sys');
    serverProcess = null;
    mainWindow?.webContents.send('server-stopped');
  });
  serverProcess.on('error', err => {
    push(`Failed to start: ${err.message}`, 'sys');
    serverProcess = null;
    mainWindow?.webContents.send('server-stopped');
  });

  return { ok: true };
});

ipcMain.handle('stop-server', async () => {
  if (!serverProcess) return { ok: false };
  serverProcess.stdin.write('stop\n');
  setTimeout(() => { if (serverProcess) serverProcess.kill(); }, 8000);
  return { ok: true };
});

ipcMain.handle('send-command', async (_, cmd) => {
  if (!serverProcess) return { ok: false };
  serverProcess.stdin.write(cmd + '\n');
  return { ok: true };
});

ipcMain.handle('get-console', async () => consoleLines);

ipcMain.handle('get-ip', async () => getPublicIP());

ipcMain.handle('accept-eula', async (_, folder) => {
  fs.writeFileSync(path.join(folder, 'eula.txt'), '#By setting eula to true you agree to the Minecraft EULA\neula=true\n');
  return { ok: true };
});

ipcMain.handle('check-eula', async (_, folder) => {
  const eulaPath = path.join(folder, 'eula.txt');
  if (!fs.existsSync(eulaPath)) return false;
  const content = fs.readFileSync(eulaPath, 'utf8');
  return content.includes('eula=true');
});

ipcMain.handle('open-folder', async (_, folder) => {
  shell.openPath(folder);
});
