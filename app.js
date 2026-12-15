(() => {
  const STORAGE_KEY = 'canvas-webdesigner-v1';
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const id = () => `el-${Math.random().toString(36).slice(2, 10)}`;

  const defaults = {
    projectName: 'Untitled website',
    siteTitle: 'Northstar Studio',
    pageBackground: '#ffffff',
    view: 'desktop',
    zoom: 100,
    codeProjectId: '',
    elements: [
      {
        id: 'hero-section', type: 'section', text: 'Introductie',
        style: { background: '#f3f6eb', color: '#202421', fontSize: 16, padding: 58, radius: 0, align: 'left', width: '100%', className: '' },
        children: [
          { id: 'hero-kicker', type: 'text', text: 'ONAFHANKELIJK CREATIEF STUDIO', style: { background: 'transparent', color: '#748553', fontSize: 10, padding: 0, radius: 0, align: 'left', width: '100%', className: '' } },
          { id: 'hero-heading', type: 'heading', text: 'Ideeën die ruimte geven om te groeien.', style: { background: 'transparent', color: '#202a1c', fontSize: 56, padding: 0, radius: 0, align: 'left', width: '72%', className: '' } },
          { id: 'hero-description', type: 'text', text: 'We helpen ambitieuze teams om hun volgende hoofdstuk vorm te geven. Met aandacht, heldere strategie en een digitale ervaring die blijft hangen.', style: { background: 'transparent', color: '#687063', fontSize: 14, padding: 0, radius: 0, align: 'left', width: '56%', className: '' } },
          { id: 'hero-button', type: 'button', text: 'Ontdek wat mogelijk is', href: '#contact', style: { background: '#25311e', color: '#ffffff', fontSize: 11, padding: 13, radius: 5, align: 'left', width: 'auto', className: '' } }
        ]
      },
      {
        id: 'features-section', type: 'section', text: 'Wat we doen',
        style: { background: '#ffffff', color: '#202421', fontSize: 16, padding: 42, radius: 0, align: 'left', width: '100%', className: '' },
        children: [
          { id: 'features-heading', type: 'heading', text: 'Klein team. Groot verschil.', style: { background: 'transparent', color: '#293027', fontSize: 26, padding: 0, radius: 0, align: 'left', width: '100%', className: '' } },
          { id: 'features-text', type: 'text', text: 'Van het eerste idee tot de laatste pixel: we werken samen aan merken en digitale producten met betekenis.', style: { background: 'transparent', color: '#80877d', fontSize: 12, padding: 0, radius: 0, align: 'left', width: '70%', className: '' } },
          { id: 'feature-card', type: 'card', text: 'Strategie · Design · Development', style: { background: '#fbfcf8', color: '#454d40', fontSize: 13, padding: 18, radius: 7, align: 'left', width: '100%', className: '' } }
        ]
      }
    ]
  };

  let state;
  try { state = { ...clone(defaults), ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') }; }
  catch { state = clone(defaults); }
  state.elements ||= clone(defaults.elements);
  let selectedId = null;
  let undoStack = [];
  let redoStack = [];
  let isEditing = false;
  let dragData = null;
  let toastTimer;
  let codeFiles = [];
  let selectedCodePath = '';
  let projectDirectoryHandle = null;
  let codeSaveTimer = null;
  let codeDbPromise = null;
  let electronProjectOpen = false;
  let pointerAction = null;

  const TEXT_EXTENSIONS = new Set(['html','htm','css','js','jsx','mjs','cjs','ts','tsx','vue','svelte','astro','json','md','svg','xml','yml','yaml','txt','scss','sass','less','php','prisma','graphql','gql','sql','py','rs','go','java','kt','swift','sh','bat','toml']);
  const SKIP_DIRECTORIES = new Set(['.git','node_modules','.next','dist','build','coverage','out','.cache','.turbo']);

  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  const canvas = $('#site-canvas');
  const pageFrame = $('#page-frame');
  const saveLabel = $('#save-label');

  function openCodeDb() {
    if (!window.indexedDB) return Promise.resolve(null);
    if (codeDbPromise) return codeDbPromise;
    codeDbPromise = new Promise((resolve) => {
      const request = indexedDB.open('canvas-local-projects', 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('files')) db.createObjectStore('files', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    });
    return codeDbPromise;
  }
  function codeProjectId() {
    if (!state.codeProjectId) {
      state.codeProjectId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      persist();
    }
    return state.codeProjectId;
  }
  function codeFileKey(path) { return `${codeProjectId()}::${path}`; }
  async function saveCodeFileToDb(file) {
    const db = await openCodeDb();
    if (!db) return false;
    return new Promise((resolve) => {
      const transaction = db.transaction('files', 'readwrite');
      transaction.objectStore('files').put({ ...file, key: codeFileKey(file.path), projectId: codeProjectId() });
      transaction.oncomplete = () => resolve(true);
      transaction.onerror = () => resolve(false);
    });
  }
  async function rememberDirectoryHandle(handle) {
    const db = await openCodeDb();
    if (!db) return;
    const transaction = db.transaction('meta', 'readwrite');
    transaction.objectStore('meta').put({ key: `directory:${codeProjectId()}`, handle });
  }
  async function loadCodeWorkspace() {
    const db = await openCodeDb();
    if (!db || !state.codeProjectId) { renderCodeFiles(); renderCodeEditor(); return; }
    const files = await new Promise((resolve) => {
      const request = db.transaction('files', 'readonly').objectStore('files').getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => resolve([]);
    });
    codeFiles = files.filter((file) => file.projectId === state.codeProjectId).sort((a, b) => a.path.localeCompare(b.path));
    const meta = await new Promise((resolve) => {
      const request = db.transaction('meta', 'readonly').objectStore('meta').get(`directory:${state.codeProjectId}`);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => resolve(null);
    });
    projectDirectoryHandle = meta?.handle || null;
    if (codeFiles.length && !selectedCodePath) selectedCodePath = codeFiles[0].path;
    renderCodeFiles(); renderCodeEditor();
  }
  function extensionOf(path) { return (path.split('.').pop() || '').toLowerCase(); }
  function codeLanguage(path) {
    const ext = extensionOf(path);
    return ({ html:'HTML',htm:'HTML',css:'CSS',js:'JavaScript',mjs:'JavaScript',cjs:'JavaScript',jsx:'React · JSX',ts:'TypeScript',tsx:'React · TSX',vue:'Vue',svelte:'Svelte',astro:'Astro',json:'JSON',md:'Markdown',svg:'SVG',xml:'XML',yml:'YAML',yaml:'YAML',txt:'Tekst',scss:'SCSS',sass:'Sass',less:'Less',php:'PHP',prisma:'Prisma',graphql:'GraphQL',gql:'GraphQL',sql:'SQL',py:'Python',rs:'Rust',go:'Go',java:'Java',kt:'Kotlin',swift:'Swift',sh:'Shell',bat:'Batch',toml:'TOML' })[ext] || 'Broncode';
  }

  function escapeHtml(value = '') {
    return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  }
  function safeCss(value) { return String(value ?? '').replace(/[;{}<>]/g, ''); }
  function safeHref(value) {
    const href = String(value || '#').trim();
    return /^(https?:\/\/|mailto:|tel:|#|\/)/i.test(href) ? href : '#';
  }
  function findNode(targetId, nodes = state.elements, parent = null) {
    for (let index = 0; index < nodes.length; index += 1) {
      const node = nodes[index];
      if (node.id === targetId) return { node, list: nodes, index, parent };
      if (node.children) {
        const found = findNode(targetId, node.children, node);
        if (found) return found;
      }
    }
    return null;
  }
  function itemLabel(node) {
    return ({ section: 'Sectie', heading: 'Koptekst', text: 'Tekst', button: 'Knop', image: 'Afbeelding', card: 'Kaart', divider: 'Scheiding' })[node.type] || 'Element';
  }
  function beginEdit() {
    if (!isEditing) {
      undoStack.push(clone(state));
      if (undoStack.length > 50) undoStack.shift();
      redoStack = [];
      isEditing = true;
      updateUndoButtons();
    }
    saveLabel.textContent = 'Niet opgeslagen';
    $('.save-dot').style.background = '#edc16c';
  }
  function commitEdit() {
    isEditing = false;
    persist();
  }
  function pushHistory() {
    undoStack.push(clone(state));
    if (undoStack.length > 50) undoStack.shift();
    redoStack = [];
    updateUndoButtons();
  }
  function persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    catch { showToast('Opslaan lukt niet. Exporteer je ontwerp als HTML.'); return; }
    saveLabel.textContent = 'Opgeslagen';
    $('.save-dot').style.background = '#a9df61';
  }
  function change(action) {
    pushHistory();
    action();
    render();
    persist();
  }
  function updateUndoButtons() {
    $('#undo-button').disabled = undoStack.length === 0;
    $('#redo-button').disabled = redoStack.length === 0;
    $('#undo-button').style.opacity = undoStack.length ? '1' : '.45';
    $('#redo-button').style.opacity = redoStack.length ? '1' : '.45';
  }
  function undo() {
    if (!undoStack.length) return;
    redoStack.push(clone(state));
    state = undoStack.pop();
    selectedId = selectedId && findNode(selectedId) ? selectedId : null;
    render(); persist(); updateUndoButtons();
  }
  function redo() {
    if (!redoStack.length) return;
    undoStack.push(clone(state));
    state = redoStack.pop();
    selectedId = selectedId && findNode(selectedId) ? selectedId : null;
    render(); persist(); updateUndoButtons();
  }
  function styleString(node) {
    const style = node.style || {};
    const rules = [];
    const bg = style.background || 'transparent';
    rules.push(`background:${safeCss(bg)}`);
    if (style.color) rules.push(`color:${safeCss(style.color)}`);
    if (style.fontSize) rules.push(`font-size:${Number(style.fontSize)}px`);
    if (style.padding !== undefined) rules.push(`padding:${Number(style.padding)}px`);
    if (style.radius !== undefined) rules.push(`border-radius:${Number(style.radius)}px`);
    if (style.align) rules.push(`text-align:${safeCss(style.align)}`);
    if (style.width && style.width !== 'auto') rules.push(`width:${safeCss(style.width)}`);
    if (style.height && style.height !== 'auto') rules.push(`height:${safeCss(style.height)}`);
    if (style.offsetX) rules.push(`position:relative;left:${Number(style.offsetX)}px`);
    if (style.offsetY) rules.push(`position:relative;top:${Number(style.offsetY)}px`);
    if (node.type === 'section') rules.push('display:flex', 'flex-direction:column', 'gap:14px');
    return rules.join(';');
  }
  function renderNode(node, parentId = 'root') {
    const selected = node.id === selectedId ? ' is-selected' : '';
    const cls = `canvas-item${selected}${node.style?.className ? ` ${escapeHtml(node.style.className)}` : ''}`;
    const common = `class="${cls}" data-id="${escapeHtml(node.id)}" data-type="${escapeHtml(node.type)}" data-parent="${escapeHtml(parentId)}" data-label="${escapeHtml(itemLabel(node))}" draggable="false" style="${escapeHtml(styleString(node))}"`;
    const handles = node.id === selectedId ? '<i class="resize-handle nw" data-resize="nw"></i><i class="resize-handle n" data-resize="n"></i><i class="resize-handle ne" data-resize="ne"></i><i class="resize-handle e" data-resize="e"></i><i class="resize-handle se" data-resize="se"></i><i class="resize-handle s" data-resize="s"></i><i class="resize-handle sw" data-resize="sw"></i><i class="resize-handle w" data-resize="w"></i>' : '';
    const text = escapeHtml(node.text || '');
    switch (node.type) {
      case 'section': {
        const children = (node.children || []).map((child) => renderNode(child, node.id)).join('');
        return `<section ${common}><div class="section-content" data-parent="${escapeHtml(node.id)}">${children || '<span class="section-empty-hint">Sleep elementen in deze sectie</span>'}</div>${handles}</section>`;
      }
      case 'heading': return `<h2 ${common}>${text || 'Nieuwe koptekst'}${handles}</h2>`;
      case 'text': return `<p ${common}>${text || 'Nieuwe tekst. Klik op de eigenschappen om dit aan te passen.'}${handles}</p>`;
      case 'button': return `<a ${common} href="${escapeHtml(safeHref(node.href))}"><span class="button-label">${text || 'Nieuwe knop'}</span><span aria-hidden="true">↗</span>${handles}</a>`;
      case 'image': return `<div ${common} role="img" aria-label="${text || 'Afbeeldingsplaceholder'}"><span class="canvas-image-mark">▧</span><span>${text || 'Afbeelding toevoegen'}</span><small>Vervang door je eigen afbeelding</small>${handles}</div>`;
      case 'card': return `<div ${common}><span class="canvas-card-icon">✳</span><div class="card-label">${text || 'Nieuwe kaart'}</div>${handles}</div>`;
      case 'divider': return `<div ${common}>${handles}</div>`;
      default: return `<div ${common}>${text}</div>`;
    }
  }
  function renderCanvas() {
    const links = `<div class="site-nav"><div class="site-logo">${escapeHtml(state.siteTitle || 'Mijn website')}<span style="color:#91b555">.</span></div><div class="site-nav-links"><span>Studio</span><span>Diensten</span><span>Over ons</span><span>Contact&nbsp; ↗</span></div></div>`;
    const content = state.elements.map((node) => renderNode(node)).join('');
    canvas.style.background = state.pageBackground || '#fff';
    canvas.innerHTML = `${links}<main>${content || '<div class="canvas-empty">Sleep een element vanuit het linkerpaneel hierheen.</div>'}</main><footer class="site-footer"><span>© ${new Date().getFullYear()} ${escapeHtml(state.siteTitle || 'Mijn website')}</span><span>Ontworpen met aandacht <b>✳</b></span></footer>`;
    pageFrame.dataset.view = state.view || 'desktop';
    const widths = { desktop: 1080, tablet: 768, mobile: 390 };
    $('#canvas-width').textContent = `${widths[state.view] || 1080} px`;
    pageFrame.style.transform = `scale(${(state.zoom || 100) / 100})`;
    $('#zoom-value').textContent = `${state.zoom || 100}%`;
    $('#project-name').innerHTML = `${escapeHtml(state.projectName || 'Untitled website')} <span class="tiny-chevron">⌄</span>`;
    $('#site-title').value = state.siteTitle || '';
    $('#page-bg').value = state.pageBackground || '#ffffff';
    $('#page-bg-text').value = state.pageBackground || '#ffffff';
    updateCrumb();
  }
  function renderLayers(nodes = state.elements, depth = 0, container = $('#layers-list')) {
    if (depth === 0) container.innerHTML = '';
    for (const node of nodes) {
      const row = document.createElement('button');
      row.className = `layer-row${node.id === selectedId ? ' selected' : ''}${depth ? ' nested' : ''}`;
      row.dataset.id = node.id;
      row.innerHTML = `<span class="layer-glyph">${({ section: '▱', heading: 'T', text: '≡', button: '▰', image: '▧', card: '▤', divider: '—' })[node.type] || '◦'}</span><span class="layer-name">${escapeHtml(node.text || itemLabel(node))}</span><span class="layer-eye">◉</span>`;
      row.addEventListener('click', () => selectNode(node.id));
      container.appendChild(row);
      if (node.children?.length) renderLayers(node.children, depth + 1, container);
    }
    $('#layer-count').textContent = `${countNodes()}`;
    $('#layers-empty').classList.toggle('hidden', state.elements.length > 0);
  }
  function countNodes(nodes = state.elements) { return nodes.reduce((sum, node) => sum + 1 + countNodes(node.children || []), 0); }
  function containsNode(nodes, targetId) { return nodes.some((node) => node.id === targetId || containsNode(node.children || [], targetId)); }
  function renderCodeFiles() {
    const list = $('#code-file-list');
    if (!list) return;
    list.innerHTML = '';
    for (const file of codeFiles) {
      const row = document.createElement('button');
      row.className = `code-file-row${file.path === selectedCodePath ? ' selected' : ''}`;
      row.title = file.path;
      row.innerHTML = `<span class="file-ext">${escapeHtml(extensionOf(file.path).slice(0, 4) || 'txt')}</span><span class="file-path">${escapeHtml(file.path)}</span>${file.dirty ? '<span aria-label="Niet opgeslagen">•</span>' : ''}`;
      row.addEventListener('click', () => selectCodeFile(file.path));
      list.appendChild(row);
    }
    $('#file-total').textContent = String(codeFiles.length);
    $('#code-files-empty').classList.toggle('hidden', codeFiles.length > 0);
    const hasFiles = codeFiles.length > 0;
    $('#save-current-file').disabled = !hasFiles;
    $('#save-project').disabled = !hasFiles;
    $('#download-project').disabled = !hasFiles;
  }
  function renderCodeEditor() {
    const file = codeFiles.find((entry) => entry.path === selectedCodePath);
    const editor = $('#code-editor');
    if (!editor) return;
    $('#code-editor-empty').classList.toggle('hidden', Boolean(file));
    editor.classList.toggle('hidden', !file);
    if (!file) {
      $('#active-code-name').textContent = 'Geen bestand geopend';
      $('#active-code-path').textContent = 'Open een projectmap of kies losse bestanden';
      $('#code-language').textContent = 'BRONCODE';
      $('#code-line-count').textContent = '0 regels';
      $('#code-char-count').textContent = '0 tekens';
      $('#code-save-status').textContent = 'Klaar';
      return;
    }
    $('#active-code-name').textContent = file.path.split('/').pop();
    $('#active-code-path').textContent = file.path;
    $('#code-language').textContent = codeLanguage(file.path).toUpperCase();
    if (editor.value !== file.contents) editor.value = file.contents;
    updateCodeCount(file.contents || '');
    $('#code-save-status').textContent = file.dirty ? 'Concept lokaal opgeslagen' : 'Klaar';
    const canWrite = Boolean(projectDirectoryHandle || electronProjectOpen);
    $('#save-current-file').textContent = canWrite ? 'Opslaan' : 'Download bestand';
    $('#save-project').textContent = canWrite ? 'Alles opslaan' : 'Download project';
    $('#download-project').textContent = '↓ ZIP';
  }
  function updateCodeCount(value) {
    const lines = value ? value.split('\n').length : 0;
    $('#code-line-count').textContent = `${lines} ${lines === 1 ? 'regel' : 'regels'}`;
    $('#code-char-count').textContent = `${value.length} tekens`;
  }
  function selectCodeFile(path) {
    if (selectedCodePath) {
      const current = codeFiles.find((entry) => entry.path === selectedCodePath);
      if (current) { current.contents = $('#code-editor').value; clearTimeout(codeSaveTimer); saveCodeFileToDb(current); }
    }
    selectedCodePath = path;
    renderCodeFiles(); renderCodeEditor();
  }
  async function setCodeProject(files, directoryHandle = null, isElectronProject = false) {
    clearTimeout(codeSaveTimer);
    codeFiles = files.sort((a, b) => a.path.localeCompare(b.path));
    selectedCodePath = codeFiles[0]?.path || '';
    projectDirectoryHandle = directoryHandle;
    electronProjectOpen = isElectronProject;
    state.codeProjectId = `project-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    persist();
    await Promise.all(codeFiles.map((file) => saveCodeFileToDb(file)));
    if (directoryHandle) await rememberDirectoryHandle(directoryHandle);
    renderCodeFiles(); renderCodeEditor();
    if (codeFiles.length) showToast(`${codeFiles.length} projectbestanden geopend`);
  }
  async function addCodeFiles(files) {
    projectDirectoryHandle = null;
    electronProjectOpen = false;
    const project = codeProjectId();
    const imported = [];
    for (const file of files) {
      const path = file.webkitRelativePath || file.name;
      if (!TEXT_EXTENSIONS.has(extensionOf(path)) || SKIP_DIRECTORIES.has(path.split('/')[0])) continue;
      try { imported.push({ path, contents: await file.text(), dirty: false }); } catch {}
    }
    if (!imported.length) { showToast('Geen ondersteunde tekstbestanden gevonden'); return; }
    for (const entry of imported) {
      const existing = codeFiles.findIndex((file) => file.path === entry.path);
      if (existing >= 0) codeFiles[existing] = entry; else codeFiles.push(entry);
      await saveCodeFileToDb(entry);
    }
    codeFiles.sort((a, b) => a.path.localeCompare(b.path));
    selectedCodePath ||= imported[0].path;
    state.codeProjectId = project;
    persist(); renderCodeFiles(); renderCodeEditor();
    showToast(`${imported.length} bestand${imported.length === 1 ? '' : 'en'} geopend`);
  }
  async function openBrowserProject() {
    if (window.canvasDesktop?.openProject) {
      const result = await window.canvasDesktop.openProject();
      if (result?.cancelled) return;
      if (result?.error) { showToast(result.error); return; }
      await setCodeProject(result.files || [], null, true);
      return;
    }
    if (window.showDirectoryPicker) {
      try {
        const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
        const collected = [];
        async function walk(directory, prefix = '') {
          for await (const [name, entry] of directory.entries()) {
            if (entry.kind === 'directory') {
              if (!SKIP_DIRECTORIES.has(name)) await walk(entry, `${prefix}${name}/`);
            } else if (TEXT_EXTENSIONS.has(extensionOf(name))) {
              try { collected.push({ path: `${prefix}${name}`, contents: await (await entry.getFile()).text(), dirty: false }); } catch {}
            }
          }
        }
        await walk(handle);
        if (!collected.length) { showToast('Geen ondersteunde tekstbestanden in deze map'); return; }
        await setCodeProject(collected, handle, false);
        return;
      } catch (error) {
        if (error?.name === 'AbortError') return;
        showToast('Map openen lukte niet. Kies losse projectbestanden.');
        return;
      }
    }
    $('#project-folder-input').click();
  }
  async function openFilesFromPicker(event) {
    const files = [...event.target.files];
    event.target.value = '';
    if (event.target.id === 'project-folder-input' && files.length) {
      await setCodeProject(await filesToCode(files));
    } else if (files.length) await addCodeFiles(files);
  }
  async function filesToCode(files) {
    const output = [];
    for (const file of files) {
      const path = file.webkitRelativePath || file.name;
      if (!TEXT_EXTENSIONS.has(extensionOf(path)) || path.split('/').some((part) => SKIP_DIRECTORIES.has(part))) continue;
      try { output.push({ path, contents: await file.text(), dirty: false }); } catch {}
    }
    return output;
  }
  function setCodeMode(enabled) {
    if (!enabled) {
      clearTimeout(codeSaveTimer);
      const current = codeFiles.find((entry) => entry.path === selectedCodePath);
      if (current) { current.contents = $('#code-editor').value; saveCodeFileToDb(current); }
    }
    $('#workspace').classList.toggle('code-mode', enabled);
    $('#visual-view-controls').classList.toggle('hidden', enabled);
    $$('.mode-switch').forEach((button) => button.classList.toggle('active', button.dataset.mode === (enabled ? 'code' : 'visual')));
    if (enabled) { renderCodeFiles(); renderCodeEditor(); }
  }
  async function saveCodeEditorDraft() {
    const file = codeFiles.find((entry) => entry.path === selectedCodePath);
    if (!file) return;
    file.contents = $('#code-editor').value;
    file.dirty = true;
    updateCodeCount(file.contents);
    $('#code-save-status').textContent = 'Concept lokaal opslaan…';
    renderCodeFiles();
    const saved = await saveCodeFileToDb(file);
    $('#code-save-status').textContent = saved ? 'Concept lokaal opgeslagen' : 'Alleen in deze sessie';
  }
  async function browserWriteFile(relativePath, contents) {
    if (!projectDirectoryHandle) return false;
    const permission = await projectDirectoryHandle.queryPermission({ mode: 'readwrite' });
    const granted = permission === 'granted' || await projectDirectoryHandle.requestPermission({ mode: 'readwrite' }) === 'granted';
    if (!granted) return false;
    const parts = relativePath.split('/').filter(Boolean);
    let directory = projectDirectoryHandle;
    for (const part of parts.slice(0, -1)) directory = await directory.getDirectoryHandle(part, { create: true });
    const handle = await directory.getFileHandle(parts.at(-1), { create: true });
    const writable = await handle.createWritable();
    await writable.write(contents); await writable.close();
    return true;
  }
  async function saveCurrentCodeFile() {
    const file = codeFiles.find((entry) => entry.path === selectedCodePath);
    if (!file) return;
    file.contents = $('#code-editor').value;
    try {
      if (window.canvasDesktop?.saveFile && electronProjectOpen) await window.canvasDesktop.saveFile(file.path, file.contents);
      else if (projectDirectoryHandle) {
        const saved = await browserWriteFile(file.path, file.contents);
        if (!saved) { showToast('Geen toestemming voor deze projectmap'); return; }
      } else {
        download(file.path.split('/').pop(), file.contents, 'text/plain;charset=utf-8');
      }
      file.dirty = false; await saveCodeFileToDb(file);
      $('#code-save-status').textContent = 'Bestand opgeslagen'; renderCodeFiles();
      showToast(projectDirectoryHandle || electronProjectOpen ? 'Bestand opgeslagen in je projectmap' : 'Bestand gedownload');
    } catch (error) { showToast(error?.message || 'Bestand opslaan is mislukt'); }
  }
  async function saveWholeProject() {
    const files = codeFiles.map((file) => ({ path: file.path, contents: file.path === selectedCodePath ? $('#code-editor').value : file.contents }));
    for (const snapshot of files) {
      const current = codeFiles.find((file) => file.path === snapshot.path);
      if (current) current.contents = snapshot.contents;
    }
    try {
      if (window.canvasDesktop?.saveProject && electronProjectOpen) await window.canvasDesktop.saveProject(files);
      else if (projectDirectoryHandle) {
        for (const file of files) {
          const saved = await browserWriteFile(file.path, file.contents);
          if (!saved) { showToast('Geen toestemming voor deze projectmap'); return; }
        }
      } else {
        const blob = makeZip(files);
        downloadBlob('projectbestanden.zip', blob);
        showToast('Project als ZIP gedownload'); return;
      }
      for (const file of codeFiles) { file.dirty = false; await saveCodeFileToDb(file); }
      renderCodeFiles(); renderCodeEditor();
      showToast('Alle projectbestanden opgeslagen');
    } catch (error) { showToast(error?.message || 'Project opslaan is mislukt'); }
  }
  function makeZip(files) {
    const encoder = new TextEncoder();
    const crcTable = Array.from({ length: 256 }, (_, n) => { let value = n; for (let k = 0; k < 8; k += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1; return value >>> 0; });
    const crc32 = (bytes) => { let crc = 0xffffffff; for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8); return (crc ^ 0xffffffff) >>> 0; };
    const entries = [], central = [];
    let offset = 0;
    for (const file of files) {
      const portablePath = String(file.path || '').replace(/\\/g, '/');
      const pathParts = portablePath.split('/');
      if (!portablePath || portablePath.startsWith('/') || /^[a-zA-Z]:/.test(portablePath) || pathParts.some((part) => !part || part === '.' || part === '..' || SKIP_DIRECTORIES.has(part))) throw new Error('Ongeldig pad in het project.');
      const name = encoder.encode(portablePath);
      const data = encoder.encode(file.contents);
      const crc = crc32(data);
      const local = new Uint8Array(30 + name.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true); lv.setUint16(8, 0, true);
      lv.setUint16(10, 0, true); lv.setUint16(12, 0x21, true); lv.setUint32(14, crc, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true);
      lv.setUint16(26, name.length, true); lv.setUint16(28, 0, true); local.set(name, 30);
      const header = new Uint8Array(46 + name.length);
      const cv = new DataView(header.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true); cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true); cv.setUint16(14, 0x21, true); cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true);
      cv.setUint16(28, name.length, true); cv.setUint16(30, 0, true); cv.setUint16(32, 0, true); cv.setUint16(34, 0, true); cv.setUint16(36, 0, true); cv.setUint32(38, 0, true); cv.setUint32(42, offset, true); header.set(name, 46);
      entries.push(local, data); central.push(header); offset += local.length + data.length;
    }
    const centralSize = central.reduce((sum, part) => sum + part.length, 0);
    const end = new Uint8Array(22); const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(4, 0, true); ev.setUint16(6, 0, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true); ev.setUint32(16, offset, true); ev.setUint16(20, 0, true);
    return new Blob([...entries, ...central, end], { type: 'application/zip' });
  }
  function downloadBlob(filename, blob) {
    const url = URL.createObjectURL(blob); const anchor = document.createElement('a');
    anchor.href = url; anchor.download = filename; document.body.appendChild(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1200);
  }
  function render() {
    renderCanvas();
    renderLayers();
    renderInspector();
    updateUndoButtons();
  }
  function updateCrumb() {
    const found = selectedId && findNode(selectedId);
    $('#selected-crumb').textContent = found ? `${itemLabel(found.node)}${found.node.text ? ` · ${found.node.text.slice(0, 24)}` : ''}` : 'Selecteer een element';
  }
  function selectNode(targetId) {
    selectedId = targetId;
    renderCanvas(); renderLayers(); renderInspector(); updateCrumb();
  }
  function renderInspector() {
    const found = selectedId && findNode(selectedId);
    $('#inspector-empty').classList.toggle('hidden', Boolean(found));
    $('#inspector-content').classList.toggle('hidden', !found);
    if (!found) { updateCrumb(); return; }
    const node = found.node;
    $('#inspector-title').textContent = itemLabel(node);
    $('#content-label').textContent = node.type === 'section' ? 'Naam van de sectie' : node.type === 'image' ? 'Bijschrift' : 'Tekst';
    $('#content-input').value = node.text || '';
    const linkInput = $('#link-input');
    const showLink = node.type === 'button';
    linkInput.classList.toggle('hidden', !showLink);
    $('.link-label').classList.toggle('hidden', !showLink);
    linkInput.value = node.href || '';
    const style = node.style || {};
    setColorField('text-color', 'text-color-text', style.color || '#202421');
    setColorField('background-color', 'background-color-text', style.background || '#ffffff');
    $('#font-size').value = style.fontSize ?? 18;
    $('#padding-size').value = style.padding ?? 16;
    $('#radius-size').value = style.radius ?? 0;
    $('#text-align').value = style.align || 'left';
    $('#width-input').value = style.width === 'auto' ? '' : (style.width || '');
    $('#height-input').value = style.height === 'auto' ? '' : (style.height || '');
    $('#class-input').value = style.className || '';
  }
  function setColorField(colorId, textId, color) {
    const safeColor = /^#[0-9a-f]{6}$/i.test(color) ? color : '#ffffff';
    $(`#${colorId}`).value = safeColor;
    $(`#${textId}`).value = color;
  }
  function setNodeProperty(property, value, nested = false) {
    const found = selectedId && findNode(selectedId);
    if (!found) return;
    if (nested) found.node.style[property] = value;
    else found.node[property] = value;
    if (property === 'text') {
      const layer = $(`.layer-row[data-id="${CSS.escape(selectedId)}"] .layer-name`);
      if (layer) layer.textContent = value || itemLabel(found.node);
    }
    renderCanvas();
    renderLayers();
    updateCrumb();
    saveLabel.textContent = 'Niet opgeslagen';
    $('.save-dot').style.background = '#edc16c';
  }
  function setupInspector() {
    const text = $('#content-input');
    text.addEventListener('focus', beginEdit);
    text.addEventListener('input', () => setNodeProperty('text', text.value));
    text.addEventListener('blur', commitEdit);
    const link = $('#link-input');
    link.addEventListener('focus', beginEdit);
    link.addEventListener('input', () => setNodeProperty('href', link.value));
    link.addEventListener('blur', commitEdit);
    const styleInputs = [
      ['text-color', 'color', 'value'], ['background-color', 'background', 'value'], ['font-size', 'fontSize', 'number'],
      ['padding-size', 'padding', 'number'], ['radius-size', 'radius', 'number'], ['text-align', 'align', 'value'], ['class-input', 'className', 'value']
    ];
    for (const [inputId, property, type] of styleInputs) {
      const input = $(`#${inputId}`);
      input.addEventListener('focus', beginEdit);
      input.addEventListener('input', () => setNodeProperty(property, type === 'number' ? Number(input.value) : input.value, true));
      input.addEventListener('change', commitEdit);
      input.addEventListener('blur', commitEdit);
    }
    for (const [colorId, textId] of [['text-color', 'text-color-text'], ['background-color', 'background-color-text']]) {
      const color = $(`#${colorId}`), textColor = $(`#${textId}`);
      textColor.addEventListener('focus', beginEdit);
      textColor.addEventListener('input', () => {
        const value = textColor.value.trim();
        if (/^#[0-9a-f]{6}$/i.test(value)) { color.value = value; setNodeProperty(colorId === 'text-color' ? 'color' : 'background', value, true); }
      });
      textColor.addEventListener('blur', commitEdit);
      color.addEventListener('focus', beginEdit);
      color.addEventListener('input', () => { textColor.value = color.value; setNodeProperty(colorId === 'text-color' ? 'color' : 'background', color.value, true); });
      color.addEventListener('change', commitEdit);
      color.addEventListener('blur', commitEdit);
    }
    const dimensionValue = (value) => {
      const trimmed = value.trim();
      if (!trimmed) return 'auto';
      if (/^\d+(?:\.\d+)?$/.test(trimmed)) return `${trimmed}px`;
      if (/^\d+(?:\.\d+)?(?:px|%)$/.test(trimmed)) return trimmed;
      return null;
    };
    for (const [inputId, property] of [['width-input', 'width'], ['height-input', 'height']]) {
      const input = $(`#${inputId}`);
      input.addEventListener('focus', beginEdit);
      input.addEventListener('input', (event) => {
        const value = dimensionValue(event.target.value);
        if (value !== null) setNodeProperty(property, value, true);
      });
      input.addEventListener('blur', commitEdit);
    }
    $('#delete-selected').addEventListener('click', deleteSelected);
    $('#advanced-toggle').addEventListener('click', () => {
      $('#advanced-fields').classList.toggle('hidden');
      $('#advanced-toggle').lastElementChild.textContent = $('#advanced-fields').classList.contains('hidden') ? '⌄' : '⌃';
    });
  }
  function makeNode(type) {
    const config = {
      section: ['Nieuwe sectie', '#f8faf4', 16, 32, 0], heading: ['Nieuwe koptekst', 'transparent', 32, 0, 0], text: ['Nieuwe tekst. Klik hier om je boodschap aan te passen.', 'transparent', 16, 0, 0],
      button: ['Nieuwe knop', '#25311e', 12, 12, 5], image: ['Afbeelding', '#e7eddc', 14, 34, 8], card: ['Nieuwe kaart', '#fbfcf8', 14, 20, 7], divider: ['', '#e5e8e3', 1, 0, 0]
    }[type];
    const node = { id: id(), type, text: config[0], style: { background: config[1], color: type === 'button' ? '#ffffff' : '#283027', fontSize: config[2], padding: config[3], radius: config[4], align: 'left', width: type === 'button' ? 'auto' : '100%', height: 'auto', offsetX: 0, offsetY: 0, className: '' } };
    if (type === 'section') node.children = [];
    if (type === 'button') node.href = '#';
    return node;
  }
  function insertNode(type) {
    const node = makeNode(type);
    const selected = selectedId && findNode(selectedId);
    const targetList = selected?.parent ? selected.list : state.elements;
    const insertIndex = selected && selected.list === targetList ? selected.index + 1 : targetList.length;
    change(() => { targetList.splice(insertIndex, 0, node); selectedId = node.id; });
    showToast(`${itemLabel(node)} toegevoegd`);
  }
  function deleteSelected() {
    const found = selectedId && findNode(selectedId);
    if (!found) return;
    change(() => { found.list.splice(found.index, 1); selectedId = null; });
    showToast('Element verwijderd');
  }
  function renderExportElement(node) {
    const style = styleString(node);
    const customClass = node.style?.className ? ` ${escapeHtml(node.style.className)}` : '';
    const text = escapeHtml(node.text || '');
    switch (node.type) {
      case 'section': return `<section class="design-section${customClass}" style="${escapeHtml(style)}">${(node.children || []).map(renderExportElement).join('\n')}</section>`;
      case 'heading': return `<h2 class="design-heading${customClass}" style="${escapeHtml(style)}">${text || 'Nieuwe koptekst'}</h2>`;
      case 'text': return `<p class="design-text${customClass}" style="${escapeHtml(style)}">${text}</p>`;
      case 'button': return `<a class="design-button${customClass}" href="${escapeHtml(safeHref(node.href))}" style="${escapeHtml(style)}">${text}</a>`;
      case 'image': return `<div class="design-image${customClass}" role="img" aria-label="${text}" style="${escapeHtml(style)}"><span>▧ ${text}</span></div>`;
      case 'card': return `<div class="design-card${customClass}" style="${escapeHtml(style)}">${text}</div>`;
      case 'divider': return `<hr class="design-divider${customClass}" style="${escapeHtml(style)}" />`;
      default: return `<div style="${escapeHtml(style)}">${text}</div>`;
    }
  }
  function exportHtml() {
    const title = escapeHtml(state.siteTitle || 'Mijn website');
    const content = state.elements.map(renderExportElement).join('\n');
    return `<!doctype html>\n<html lang="nl">\n<head>\n<meta charset="utf-8" />\n<meta name="viewport" content="width=device-width, initial-scale=1" />\n<title>${title}</title>\n<style>\n*{box-sizing:border-box}body{margin:0;font:16px/1.6 system-ui,-apple-system,Segoe UI,sans-serif;color:#202421;background:${safeCss(state.pageBackground)}}header,footer{display:flex;justify-content:space-between;align-items:center;padding:18px max(6vw,24px);border-bottom:1px solid #eceee9}header strong{font-size:15px}header nav{display:flex;gap:22px;font-size:13px;color:#667066}main{max-width:1440px;margin:auto}.design-section{display:flex;flex-direction:column;gap:14px}.design-heading{font-family:system-ui,sans-serif;line-height:1.08;letter-spacing:-.04em;margin:0}.design-text{line-height:1.75;margin:0}.design-button{display:inline-flex;align-self:flex-start;text-decoration:none}.design-image{min-height:180px;display:grid;place-items:center}.design-card{border:1px solid #e8ebe4;box-shadow:0 6px 20px #0000000a}.design-divider{border:0;height:1px;background:#e4e8e1}footer{border-top:1px solid #eceee9;border-bottom:0;color:#778077;font-size:12px}@media(max-width:600px){header nav{gap:10px;font-size:11px}.design-section{padding:28px!important}.design-heading{font-size:36px!important}}\n</style>\n</head>\n<body>\n<header><strong>${title}</strong><nav><span>Studio</span><span>Diensten</span><span>Over ons</span><span>Contact</span></nav></header>\n<main>\n${content}\n</main>\n<footer><span>© ${new Date().getFullYear()} ${title}</span><span>Gemaakt met aandacht</span></footer>\n</body>\n</html>`;
  }
  function download(name, text, type) {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = name; document.body.appendChild(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function safeFilename(name, ext) {
    const stem = (name || 'mijn-website').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') || 'mijn-website';
    return `${stem}.${ext}`;
  }
  function canvasJson() {
    const nodes = [], edges = [], rows = {};
    const shortId = () => Array.from(crypto.getRandomValues(new Uint8Array(8))).map((b) => b.toString(16).padStart(2, '0')).join('');
    function walk(items, depth = 0, parentCanvasId = null) {
      items.forEach((node) => {
        const canvasId = shortId();
        const row = rows[depth] || 0;
        rows[depth] = row + 1;
        const content = node.type === 'section' ? `${node.text || 'Sectie'}\n\n${(node.children || []).map((child) => `- ${itemLabel(child)}: ${child.text || ''}`).join('\n')}` : `${itemLabel(node)}\n\n${node.text || '(leeg)'}`;
        nodes.push({ id: canvasId, type: 'text', x: depth * 360, y: row * 210, width: 300, height: 150, text: content, color: node.type === 'section' ? '4' : '2' });
        if (parentCanvasId) edges.push({ id: shortId(), fromNode: parentCanvasId, fromSide: 'right', toNode: canvasId, toSide: 'left', color: '#4' });
        if (node.children) walk(node.children, depth + 1, canvasId);
      });
    }
    walk(state.elements);
    return JSON.stringify({ nodes, edges }, null, 2);
  }
  function openExport() {
    $('#export-filename').textContent = safeFilename(state.siteTitle, 'html');
    $('#export-modal').classList.remove('hidden');
  }
  function showToast(message) {
    const toast = $('#toast'); toast.textContent = message; toast.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('show'), 2200);
  }
  function startCanvasPointer(event) {
    if (event.button !== 0 || event.target.isContentEditable) return;
    const item = event.target.closest('.canvas-item');
    if (!item) return;
    if (selectedId !== item.dataset.id) { selectNode(item.dataset.id); return; }
    const node = findNode(item.dataset.id)?.node;
    if (!node) return;
    const handle = event.target.closest('.resize-handle');
    event.preventDefault();
    const scale = (state.zoom || 100) / 100;
    const rect = item.getBoundingClientRect();
    pointerAction = {
      item, node, pointerId: event.pointerId, mode: handle ? 'resize' : 'move', direction: handle?.dataset.resize || '',
      startX: event.clientX, startY: event.clientY, scale,
      width: rect.width / scale, height: rect.height / scale,
      offsetX: Number(node.style.offsetX || 0), offsetY: Number(node.style.offsetY || 0), moved: false,
      nextWidth: rect.width / scale, nextHeight: rect.height / scale, nextX: Number(node.style.offsetX || 0), nextY: Number(node.style.offsetY || 0)
    };
    item.setPointerCapture?.(event.pointerId);
  }
  function moveCanvasPointer(event) {
    const action = pointerAction;
    if (!action || action.pointerId !== event.pointerId) return;
    const dx = (event.clientX - action.startX) / action.scale;
    const dy = (event.clientY - action.startY) / action.scale;
    if (Math.abs(dx) + Math.abs(dy) > 2) action.moved = true;
    if (!action.moved) return;
    if (action.mode === 'move') {
      action.nextX = Math.round(action.offsetX + dx);
      action.nextY = Math.round(action.offsetY + dy);
      action.item.style.left = `${action.nextX}px`;
      action.item.style.top = `${action.nextY}px`;
      return;
    }
    const direction = action.direction;
    let width = action.width, height = action.height, x = action.offsetX, y = action.offsetY;
    if (direction.includes('e')) width += dx;
    if (direction.includes('s')) height += dy;
    if (direction.includes('w')) { width -= dx; x += dx; }
    if (direction.includes('n')) { height -= dy; y += dy; }
    action.nextWidth = Math.max(action.node.type === 'divider' ? 24 : 36, Math.round(width));
    action.nextHeight = Math.max(action.node.type === 'divider' ? 1 : 24, Math.round(height));
    action.nextX = Math.round(x); action.nextY = Math.round(y);
    action.item.style.width = `${action.nextWidth}px`;
    action.item.style.height = `${action.nextHeight}px`;
    action.item.style.left = `${action.nextX}px`;
    action.item.style.top = `${action.nextY}px`;
  }
  function finishCanvasPointer(event) {
    const action = pointerAction;
    if (!action || (event && action.pointerId !== event.pointerId)) return;
    pointerAction = null;
    if (!action.moved) return;
    pushHistory();
    action.node.style.offsetX = action.nextX;
    action.node.style.offsetY = action.nextY;
    if (action.mode === 'resize') {
      action.node.style.width = `${action.nextWidth}px`;
      action.node.style.height = `${action.nextHeight}px`;
    }
    render(); persist();
  }
  function updatePageSetting(property, value) {
    beginEdit();
    state[property] = value;
    renderCanvas();
  }
  function setup() {
    render();
    setupInspector();
    loadCodeWorkspace();

    $$('.mode-switch').forEach((button) => button.addEventListener('click', () => setCodeMode(button.dataset.mode === 'code')));
    for (const id of ['open-project-button', 'empty-open-project']) $(`#${id}`).addEventListener('click', openBrowserProject);
    for (const id of ['open-files-button', 'open-files-link', 'empty-open-files']) $(`#${id}`).addEventListener('click', () => $('#project-files-input').click());
    $('#project-files-input').addEventListener('change', openFilesFromPicker);
    $('#project-folder-input').addEventListener('change', openFilesFromPicker);
    $('#code-editor').addEventListener('input', () => {
      const file = codeFiles.find((entry) => entry.path === selectedCodePath);
      if (!file) return;
      file.contents = $('#code-editor').value; file.dirty = true;
      updateCodeCount(file.contents); $('#code-save-status').textContent = 'Concept lokaal opslaan…';
      renderCodeFiles(); clearTimeout(codeSaveTimer); codeSaveTimer = setTimeout(saveCodeEditorDraft, 500);
    });
    $('#save-current-file').addEventListener('click', saveCurrentCodeFile);
    $('#save-project').addEventListener('click', saveWholeProject);
    $('#download-project').addEventListener('click', () => {
      if (!codeFiles.length) return;
      const files = codeFiles.map((file) => ({ path: file.path, contents: file.path === selectedCodePath ? $('#code-editor').value : file.contents }));
      downloadBlob('projectbestanden.zip', makeZip(files)); showToast('Project als ZIP gedownload');
    });
    window.addEventListener('pagehide', () => {
      clearTimeout(codeSaveTimer);
      const current = codeFiles.find((entry) => entry.path === selectedCodePath);
      if (current) { current.contents = $('#code-editor').value; saveCodeFileToDb(current); }
    });

    $$('.element-tile,.wide-tile').forEach((tile) => {
      tile.addEventListener('click', () => insertNode(tile.dataset.type));
      tile.addEventListener('dragstart', (event) => {
        dragData = { type: tile.dataset.type };
        event.dataTransfer.effectAllowed = 'copy';
        event.dataTransfer.setData('text/plain', JSON.stringify(dragData));
      });
    });
    $('#add-section').addEventListener('click', () => insertNode('section'));
    $('#element-search').addEventListener('input', (event) => {
      const query = event.target.value.toLowerCase();
      $$('.element-tile,.wide-tile').forEach((tile) => { tile.classList.toggle('hidden', !tile.textContent.toLowerCase().includes(query)); });
    });
    $$('.panel-tab').forEach((tab) => tab.addEventListener('click', () => {
      $$('.panel-tab').forEach((item) => item.classList.toggle('active', item === tab));
      $('#elements-panel').classList.toggle('hidden', tab.dataset.panel !== 'elements');
      $('#layers-panel').classList.toggle('hidden', tab.dataset.panel !== 'layers');
    }));
    $$('.right-tab').forEach((tab) => tab.addEventListener('click', () => {
      $$('.right-tab').forEach((item) => item.classList.toggle('active', item === tab));
      $('#inspector-panel').classList.toggle('hidden', tab.dataset.rightTab !== 'design');
      $('#page-panel').classList.toggle('hidden', tab.dataset.rightTab !== 'page');
    }));
    canvas.addEventListener('click', (event) => {
      if (event.target.isContentEditable) return;
      const item = event.target.closest('.canvas-item');
      if (item) { event.preventDefault(); selectNode(item.dataset.id); }
      else { selectedId = null; renderCanvas(); renderLayers(); renderInspector(); updateCrumb(); }
    });
    canvas.addEventListener('pointerdown', startCanvasPointer);
    window.addEventListener('pointermove', moveCanvasPointer);
    window.addEventListener('pointerup', finishCanvasPointer);
    window.addEventListener('pointercancel', finishCanvasPointer);
    canvas.addEventListener('dblclick', (event) => {
      const item = event.target.closest('.canvas-item');
      if (!item || ['section', 'divider', 'image'].includes(item.dataset.type)) return;
      const node = findNode(item.dataset.id)?.node;
      if (!node) return;
      const editable = item.querySelector(':scope > .button-label, :scope > .card-label') || item;
      editable.contentEditable = 'true'; editable.focus();
      const finish = () => {
        const value = editable.textContent.trim();
        if (value !== node.text) { beginEdit(); node.text = value; renderLayers(); renderInspector(); updateCrumb(); commitEdit(); }
        editable.contentEditable = 'false';
        editable.removeEventListener('blur', finish);
      };
      editable.addEventListener('blur', finish);
      editable.addEventListener('keydown', (keyEvent) => { if (keyEvent.key === 'Enter' && !keyEvent.shiftKey) { keyEvent.preventDefault(); editable.blur(); } });
    });
    canvas.addEventListener('dragstart', (event) => {
      const item = event.target.closest('.canvas-item');
      if (!item) return;
      dragData = { id: item.dataset.id };
      item.classList.add('dragging');
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', JSON.stringify(dragData));
    });
    canvas.addEventListener('dragend', (event) => {
      event.target.closest('.canvas-item')?.classList.remove('dragging');
      $$('.drag-over').forEach((el) => el.classList.remove('drag-over'));
      dragData = null;
    });
    canvas.addEventListener('dragover', (event) => {
      event.preventDefault();
      const target = event.target.closest('.section-content') || event.target.closest('.canvas-item');
      $$('.drag-over').forEach((el) => el.classList.remove('drag-over'));
      if (target) target.classList.add('drag-over');
      event.dataTransfer.dropEffect = dragData?.id ? 'move' : 'copy';
    });
    canvas.addEventListener('drop', (event) => {
      event.preventDefault();
      let payload = dragData;
      try { payload ||= JSON.parse(event.dataTransfer.getData('text/plain')); } catch {}
      if (!payload) return;
      const sectionContent = event.target.closest('.section-content');
      const targetItem = event.target.closest('.canvas-item');
      let parentId = sectionContent?.dataset.parent || targetItem?.dataset.parent || null;
      let targetList = parentId ? findNode(parentId)?.node.children : state.elements;
      if (!targetList) { parentId = null; targetList = state.elements; }
      const dropTarget = targetItem && targetItem.dataset.id !== payload.id ? targetItem : null;
      const perform = () => {
        if (payload.id) {
          const source = findNode(payload.id);
          if (!source || parentId === source.node.id || containsNode(source.node.children || [], parentId)) return;
          const [node] = source.list.splice(source.index, 1);
          let index = targetList.length;
          if (dropTarget) {
            const targetIndex = targetList.findIndex((entry) => entry.id === dropTarget.dataset.id);
            if (targetIndex >= 0) index = targetIndex + (event.clientY > dropTarget.getBoundingClientRect().top + dropTarget.offsetHeight / 2 ? 1 : 0);
          }
          targetList.splice(Math.max(0, index), 0, node);
          selectedId = node.id;
        } else if (payload.type) {
          const node = makeNode(payload.type);
          const index = dropTarget ? targetList.findIndex((entry) => entry.id === dropTarget.dataset.id) : -1;
          targetList.splice(index >= 0 ? index : targetList.length, 0, node);
          selectedId = node.id;
        }
      };
      change(perform);
      $$('.drag-over').forEach((el) => el.classList.remove('drag-over'));
    });

    $$('.view-switch').forEach((button) => button.addEventListener('click', () => {
      change(() => { state.view = button.dataset.view; });
      $$('.view-switch').forEach((item) => item.classList.toggle('active', item === button));
    }));
    $('#zoom-out').addEventListener('click', () => change(() => { state.zoom = Math.max(50, (state.zoom || 100) - 10); }));
    $('#zoom-in').addEventListener('click', () => change(() => { state.zoom = Math.min(120, (state.zoom || 100) + 10); }));
    $('#undo-button').addEventListener('click', undo);
    $('#redo-button').addEventListener('click', redo);
    $('#project-name').addEventListener('click', () => {
      const name = window.prompt('Geef je project een naam', state.projectName);
      if (name?.trim()) change(() => { state.projectName = name.trim(); });
    });
    $('#site-title').addEventListener('focus', beginEdit);
    $('#site-title').addEventListener('input', (event) => updatePageSetting('siteTitle', event.target.value));
    $('#site-title').addEventListener('blur', commitEdit);
    $('#page-bg').addEventListener('focus', beginEdit);
    $('#page-bg').addEventListener('input', (event) => { $('#page-bg-text').value = event.target.value; updatePageSetting('pageBackground', event.target.value); });
    $('#page-bg').addEventListener('change', commitEdit);
    $('#page-bg-text').addEventListener('focus', beginEdit);
    $('#page-bg-text').addEventListener('input', (event) => { if (/^#[0-9a-f]{6}$/i.test(event.target.value)) { $('#page-bg').value = event.target.value; updatePageSetting('pageBackground', event.target.value); } });
    $('#page-bg-text').addEventListener('blur', commitEdit);
    $('#reset-project').addEventListener('click', () => {
      if (!window.confirm('Start een nieuw ontwerp? Dit vervangt het huidige ontwerp in deze browser.')) return;
      state = clone(defaults); selectedId = null; undoStack = []; redoStack = []; render(); persist(); showToast('Nieuw ontwerp gestart');
    });
    $('#export-button').addEventListener('click', openExport);
    $('#close-export').addEventListener('click', () => $('#export-modal').classList.add('hidden'));
    $('#export-modal').addEventListener('click', (event) => { if (event.target === $('#export-modal')) $('#export-modal').classList.add('hidden'); });
    $('#download-html').addEventListener('click', () => { download(safeFilename(state.siteTitle, 'html'), exportHtml(), 'text/html;charset=utf-8'); showToast('HTML-bestand gedownload'); });
    $('#download-canvas').addEventListener('click', () => { download(safeFilename(state.siteTitle, 'canvas'), canvasJson(), 'application/json;charset=utf-8'); showToast('Obsidian Canvas gedownload'); });
    $('#copy-html').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(exportHtml()); showToast('HTML-code gekopieerd'); }
      catch { showToast('Kopiëren niet beschikbaar. Download de HTML.'); }
    });
    $('#preview-button').addEventListener('click', () => {
      const preview = canvas.cloneNode(true);
      preview.querySelectorAll('.is-selected').forEach((node) => node.classList.remove('is-selected'));
      preview.querySelectorAll('[data-id]').forEach((node) => { node.removeAttribute('draggable'); node.removeAttribute('data-id'); });
      $('#preview-content').innerHTML = ''; $('#preview-content').appendChild(preview);
      $('#preview-modal').classList.remove('hidden');
    });
    $('#close-preview').addEventListener('click', () => $('#preview-modal').classList.add('hidden'));
    $('#preview-modal').addEventListener('click', (event) => { if (event.target === $('#preview-modal')) $('#preview-modal').classList.add('hidden'); });
    $('#help-button').addEventListener('click', () => showToast('Sleep elementen, pas ze rechts aan en exporteer als HTML.'));
    document.addEventListener('keydown', (event) => {
      const command = event.metaKey || event.ctrlKey;
      if (event.target === $('#code-editor') && command && ['z', 'y'].includes(event.key.toLowerCase())) return;
      if (command && event.key.toLowerCase() === 'z') { event.preventDefault(); event.shiftKey ? redo() : undo(); }
      else if (command && event.key.toLowerCase() === 'y') { event.preventDefault(); redo(); }
      else if ((event.key === 'Delete' || event.key === 'Backspace') && selectedId && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName) && !document.activeElement.isContentEditable) deleteSelected();
      else if (event.key === 'Escape') { $('#export-modal').classList.add('hidden'); $('#preview-modal').classList.add('hidden'); }
    });
  }
  setup();
})();
