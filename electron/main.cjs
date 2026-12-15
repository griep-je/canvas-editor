const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');

const APP_ROOT = path.resolve(__dirname, '..');
const TEXT_EXTENSIONS = new Set([
  '.html', '.htm', '.css', '.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.vue', '.svelte', '.astro',
  '.json', '.md', '.svg', '.xml', '.yml', '.yaml', '.txt', '.scss', '.sass', '.less', '.php', '.prisma',
  '.graphql', '.gql', '.sql', '.py', '.rs', '.go', '.java', '.kt', '.swift', '.sh', '.bat', '.toml'
]);
const SKIP_DIRECTORIES = new Set(['.git', 'node_modules', '.next', 'dist', 'build', 'coverage', 'out', '.cache', '.turbo']);
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_PROJECT_BYTES = 35 * 1024 * 1024;
const MAX_PROJECT_FILES = 4000;

let mainWindow;
let activeProjectRoot = null;

function insideRoot(root, target) {
  const relative = path.relative(root, target);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

function resolveProjectPath(relativePath) {
  if (!activeProjectRoot || typeof relativePath !== 'string' || relativePath.includes('\0')) {
    throw new Error('Open eerst een projectmap.');
  }
  const portablePath = relativePath.replace(/\\/g, '/');
  const parts = portablePath.split('/');
  if (!portablePath || portablePath.startsWith('/') || /^[a-zA-Z]:/.test(portablePath) || parts.some((part) => !part || part === '.' || part === '..')) {
    throw new Error('Ongeldig projectpad.');
  }
  if (parts.some((part) => SKIP_DIRECTORIES.has(part))) throw new Error('Opslaan in uitgesloten projectmappen is uitgeschakeld.');
  const target = path.resolve(activeProjectRoot, ...parts);
  if (!insideRoot(activeProjectRoot, target)) throw new Error('Dit pad valt buiten de gekozen projectmap.');
  if (!TEXT_EXTENSIONS.has(path.extname(target).toLowerCase())) throw new Error('Dit bestandstype wordt niet ondersteund.');
  return target;
}

async function assertNoSymlinks(target) {
  let current = target;
  const segments = [];
  while (insideRoot(activeProjectRoot, current) && current !== activeProjectRoot) {
    segments.push(current);
    current = path.dirname(current);
  }
  for (const segment of segments.reverse()) {
    try {
      const info = await fs.lstat(segment);
      if (info.isSymbolicLink()) throw new Error('Opslaan via symbolische links is uitgeschakeld.');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
}

async function readProject(root) {
  const files = [];
  let totalBytes = 0;
  async function walk(directory, relative = '') {
    const entries = await fs.readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      if (files.length >= MAX_PROJECT_FILES || totalBytes >= MAX_PROJECT_BYTES) break;
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (!SKIP_DIRECTORIES.has(entry.name)) await walk(path.join(directory, entry.name), relative ? `${relative}/${entry.name}` : entry.name);
        continue;
      }
      if (!entry.isFile() || !TEXT_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) continue;
      const absolute = path.join(directory, entry.name);
      const stat = await fs.stat(absolute);
      if (stat.size > MAX_FILE_BYTES || totalBytes + stat.size > MAX_PROJECT_BYTES) continue;
      const contents = await fs.readFile(absolute, 'utf8');
      const filePath = relative ? `${relative}/${entry.name}` : entry.name;
      files.push({ path: filePath, contents, dirty: false });
      totalBytes += stat.size;
    }
  }
  await walk(root);
  return files;
}

async function writeProjectFile(relativePath, contents) {
  if (typeof contents !== 'string' || Buffer.byteLength(contents, 'utf8') > MAX_FILE_BYTES) {
    throw new Error('Bestand is te groot om op te slaan.');
  }
  const target = resolveProjectPath(relativePath);
  await assertNoSymlinks(target);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await assertNoSymlinks(target);
  await fs.writeFile(target, contents, 'utf8');
  return { path: relativePath };
}

ipcMain.handle('project:open', async () => {
  const result = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory'] });
  if (result.canceled || !result.filePaths[0]) return { cancelled: true };
  activeProjectRoot = path.resolve(result.filePaths[0]);
  try {
    const files = await readProject(activeProjectRoot);
    return { cancelled: false, projectName: path.basename(activeProjectRoot), files };
  } catch (error) {
    activeProjectRoot = null;
    return { error: error.message || 'Projectmap openen is mislukt.' };
  }
});

ipcMain.handle('project:save-file', async (_event, { relativePath, contents }) => writeProjectFile(relativePath, contents));
ipcMain.handle('project:save-all', async (_event, { files }) => {
  if (!Array.isArray(files)) throw new Error('Geen projectbestanden ontvangen.');
  for (const file of files) await writeProjectFile(file.path, file.contents);
  return { saved: files.length };
});

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#111313',
    title: 'Canvas — visuele webeditor',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  mainWindow.loadFile(path.join(APP_ROOT, 'index.html'));
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) event.preventDefault();
  });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
