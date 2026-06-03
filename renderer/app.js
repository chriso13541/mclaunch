/* ── State ──────────────────────────────────────────────────────────────────── */
const state = {
  folder: null,
  jar: null,
  running: false,
  whitelist: [],
  jvmArgs: '-Xmx2048M -Xms1024M',
  pendingEulaStart: false,
};

/* ── Helpers ────────────────────────────────────────────────────────────────── */
const $ = id => document.getElementById(id);

function showScreen(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  $(`screen-${name}`).classList.add('active');
}

function showTab(name) {
  document.querySelectorAll('.nav-item[data-tab]').forEach(t => t.classList.toggle('active', t.dataset.tab === name));
  document.querySelectorAll('.pane').forEach(p => p.classList.remove('active'));
  $(`pane-${name}`).classList.add('active');
  $('save-bar').style.display = name === 'console' ? 'none' : 'flex';
}

function ramLabel(mb) {
  return mb >= 1024 ? `${(mb / 1024).toFixed(1).replace('.0', '')} GB` : `${mb} MB`;
}

function updateRamDisplay(mb) {
  $('s-ram-val').textContent = `${mb} MB`;
  $('ov-ram').textContent = ramLabel(mb);
  // Sync JVM args
  const jvm = $('s-jvmargs').value || state.jvmArgs;
  const half = Math.max(512, Math.floor(mb / 2));
  $('s-jvmargs').value = jvm
    .replace(/-Xmx\d+[MmGg]/i, `-Xmx${mb}M`)
    .replace(/-Xms\d+[MmGg]/i, `-Xms${half}M`);
}

function setServerRunning(running) {
  state.running = running;
  $('btn-start').disabled = running;
  $('btn-stop').disabled = !running;
  $('tb-dot').className = `status-dot${running ? ' online' : ''}`;
  $('tb-status').textContent = running ? 'online' : 'offline';
}

function setSaveStatus(msg) {
  const el = $('save-status');
  el.textContent = msg;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2500);
}

/* ── Load a server folder ───────────────────────────────────────────────────── */
async function loadFolder(folder) {
  const data = await window.mc.loadServer(folder);
  if (data.error) {
    alert(`Couldn't load server:\n${data.error}\n\nMake sure this folder contains a .jar server file.`);
    return;
  }

  state.folder = folder;
  state.jar = data.jar;
  state.whitelist = data.whitelist || [];
  state.jvmArgs = data.jvmArgs;

  // Overview
  const folderName = folder.split('/').pop() || folder.split('\\').pop() || folder;
  $('tb-server-name').textContent = `— ${folderName}`;
  $('ov-name').textContent = folderName;
  $('ov-addr-text').textContent = `${data.ip}:${data.port}`;
  $('ov-jar').textContent = data.jar;
  $('ov-players').textContent = data.maxPlayers;
  $('ov-ram').textContent = ramLabel(data.ramMB);

  // Check java
  checkJava();

  // Settings
  $('s-jar').value = data.jar;
  $('s-port').value = data.port;
  $('s-maxplayers').value = data.maxPlayers;
  $('s-motd').value = data.motd;
  $('s-gamemode').value = data.gamemode;
  $('s-difficulty').value = data.difficulty;
  $('s-onlinemode').checked = data.onlineMode;
  $('s-whitelist').checked = data.whitelistEnabled;
  $('s-ram').value = data.ramMB;
  $('s-ram-val').textContent = `${data.ramMB} MB`;
  $('s-jvmargs').value = data.jvmArgs;

  // Whitelist
  $('wl-enabled').checked = data.whitelistEnabled;
  renderWhitelist();

  // Load saved console
  const lines = await window.mc.getConsole();
  $('console-output').innerHTML = '';
  lines.forEach(appendConsoleLine);

  showScreen('main');
  showTab('overview');
}

async function checkJava() {
  // We can't easily exec java --version from renderer, so just note the path
  $('ov-java').textContent = 'java (system PATH)';
}

/* ── Start / Stop ───────────────────────────────────────────────────────────── */
async function startServer() {
  if (!state.folder || !state.jar) return;

  const eulaOk = await window.mc.checkEula(state.folder);
  if (!eulaOk) {
    state.pendingEulaStart = true;
    $('modal-eula').classList.add('show');
    return;
  }

  const jvmArgs = $('s-jvmargs').value || state.jvmArgs;
  const jar = $('s-jar').value || state.jar;
  const result = await window.mc.startServer({
    folder: state.folder,
    jar,
    jvmArgs,
  });

  if (!result.ok) {
    alert(result.error || 'Failed to start server.');
    return;
  }

  setServerRunning(true);
  showTab('console');
  appendSysLine('Starting server…');
}

async function stopServer() {
  await window.mc.stopServer();
  appendSysLine('Sending stop command…');
}

/* ── Save settings ──────────────────────────────────────────────────────────── */
async function saveSettings() {
  const settings = {
    port: $('s-port').value,
    maxPlayers: $('s-maxplayers').value,
    motd: $('s-motd').value,
    difficulty: $('s-difficulty').value,
    gamemode: $('s-gamemode').value,
    onlineMode: $('s-onlinemode').checked,
    whitelistEnabled: $('s-whitelist').checked || $('wl-enabled').checked,
    whitelist: state.whitelist,
    jvmArgs: $('s-jvmargs').value || state.jvmArgs,
  };

  await window.mc.saveSettings(settings);

  // Update overview
  const ip = await window.mc.getIP();
  $('ov-addr-text').textContent = `${ip}:${settings.port}`;
  $('ov-players').textContent = settings.maxPlayers;
  $('ov-ram').textContent = ramLabel(parseInt($('s-ram').value));

  setSaveStatus('✓ Saved');
}

/* ── Whitelist ──────────────────────────────────────────────────────────────── */
function renderWhitelist() {
  const list = $('whitelist-list');
  $('wl-count').textContent = `${state.whitelist.length} player${state.whitelist.length !== 1 ? 's' : ''}`;

  if (state.whitelist.length === 0) {
    list.innerHTML = '<div class="wl-empty">No players whitelisted yet.</div>';
    return;
  }

  list.innerHTML = state.whitelist.map((p, i) => `
    <div class="wl-entry">
      <img class="avatar"
        src="https://mc-heads.net/avatar/${encodeURIComponent(p.name || p.uuid || 'steve')}/28"
        onerror="this.src=''" alt="" />
      <div>
        <div class="name">${escHtml(p.name || '—')}</div>
        <div class="uuid">${escHtml(p.uuid || '')}</div>
      </div>
      <button class="wl-remove" data-i="${i}" title="Remove">×</button>
    </div>
  `).join('');

  list.querySelectorAll('.wl-remove').forEach(btn => {
    btn.addEventListener('click', () => {
      state.whitelist.splice(parseInt(btn.dataset.i), 1);
      renderWhitelist();
    });
  });
}

function addToWhitelist(raw) {
  const val = raw.trim();
  if (!val) return;

  // Looks like a UUID
  const isUUID = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i.test(val);
  const entry = isUUID ? { uuid: val, name: '' } : { name: val, uuid: '' };

  const exists = state.whitelist.some(p =>
    (entry.name && p.name?.toLowerCase() === entry.name.toLowerCase()) ||
    (entry.uuid && p.uuid === entry.uuid)
  );
  if (exists) {
    $('wl-input').style.borderColor = 'var(--red)';
    setTimeout(() => $('wl-input').style.borderColor = '', 1000);
    return;
  }

  state.whitelist.push(entry);
  $('wl-input').value = '';
  renderWhitelist();
}

function escHtml(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

/* ── Console ────────────────────────────────────────────────────────────────── */
function appendConsoleLine({ line, type, ts }) {
  const out = $('console-output');
  const div = document.createElement('div');
  const time = ts ? new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
  div.innerHTML = `<span class="line-ts">${time}</span><span class="line-${type}">${escHtml(line)}</span>`;
  out.appendChild(div);
  out.scrollTop = out.scrollHeight;
}

function appendSysLine(msg) {
  appendConsoleLine({ line: msg, type: 'sys', ts: Date.now() });
}

/* ── Drag & Drop ────────────────────────────────────────────────────────────── */
function setupDrop() {
  const zone = $('drop-zone');

  zone.addEventListener('dragover', e => {
    e.preventDefault();
    zone.classList.add('drag-over');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
  zone.addEventListener('drop', async e => {
    e.preventDefault();
    zone.classList.remove('drag-over');
    const items = [...e.dataTransfer.items];
    for (const item of items) {
      if (item.kind === 'file') {
        const file = item.getAsFile();
        if (file && file.path) {
          // On Electron, file.path gives the OS path
          let folder = file.path;
          // If they dropped a file instead of folder, get the directory
          if (!folder.endsWith('/') && folder.includes('.')) {
            folder = folder.substring(0, folder.lastIndexOf('/') || folder.lastIndexOf('\\'));
          }
          await loadFolder(folder);
          return;
        }
      }
    }
  });

  $('btn-browse').addEventListener('click', async () => {
    const folder = await window.mc.pickFolder();
    if (folder) await loadFolder(folder);
  });
}

/* ── Event wiring ───────────────────────────────────────────────────────────── */
function wireEvents() {
  // Nav
  document.querySelectorAll('.nav-item[data-tab]').forEach(t => {
    t.addEventListener('click', () => showTab(t.dataset.tab));
  });

  // Jar picker
  $('btn-pick-jar').addEventListener('click', async () => {
    const result = await window.mc.pickJar(state.folder);
    if (!result) return;
    if (result.error) { alert(result.error); return; }
    state.jar = result;
    $('s-jar').value = result;
    $('ov-jar').textContent = result;
  });

  // Start / Stop
  $('btn-start').addEventListener('click', startServer);
  $('btn-stop').addEventListener('click', stopServer);

  // Open folder
  $('btn-open-folder').addEventListener('click', () => {
    if (state.folder) window.mc.openFolder(state.folder);
  });

  // Change folder
  $('btn-change-folder').addEventListener('click', () => showScreen('drop'));

  // Save
  $('btn-save').addEventListener('click', saveSettings);

  // RAM slider
  $('s-ram').addEventListener('input', e => {
    updateRamDisplay(parseInt(e.target.value));
  });

  // Sync whitelist toggle between settings & whitelist pane
  $('s-whitelist').addEventListener('change', e => $('wl-enabled').checked = e.target.checked);
  $('wl-enabled').addEventListener('change', e => $('s-whitelist').checked = e.target.checked);

  // Copy address
  $('ov-addr').addEventListener('click', () => {
    navigator.clipboard.writeText($('ov-addr-text').textContent);
    const orig = $('ov-addr-text').textContent;
    $('ov-addr-text').textContent = 'Copied!';
    setTimeout(() => $('ov-addr-text').textContent = orig, 1200);
  });

  // Whitelist add
  $('btn-wl-add').addEventListener('click', () => addToWhitelist($('wl-input').value));
  $('wl-input').addEventListener('keydown', e => {
    if (e.key === 'Enter') addToWhitelist($('wl-input').value);
  });

  // Console send
  $('console-send').addEventListener('click', sendCommand);
  $('console-cmd').addEventListener('keydown', e => {
    if (e.key === 'Enter') sendCommand();
  });

  // EULA modal
  $('eula-accept').addEventListener('click', async () => {
    await window.mc.acceptEula(state.folder);
    $('modal-eula').classList.remove('show');
    if (state.pendingEulaStart) {
      state.pendingEulaStart = false;
      startServer();
    }
  });
  $('eula-cancel').addEventListener('click', () => {
    $('modal-eula').classList.remove('show');
    state.pendingEulaStart = false;
  });

  // IPC listeners
  window.mc.onConsoleLine(appendConsoleLine);
  window.mc.onServerStopped(() => {
    setServerRunning(false);
  });
}

function sendCommand() {
  const cmd = $('console-cmd').value.trim();
  if (!cmd || !state.running) return;
  window.mc.sendCommand(cmd);
  appendSysLine(`> ${cmd}`);
  $('console-cmd').value = '';
}

/* ── Init ───────────────────────────────────────────────────────────────────── */
setupDrop();
wireEvents();
showScreen('drop');
