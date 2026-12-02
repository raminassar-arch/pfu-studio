/* PFU Studio — IndexedDB storage for static web version.
 * Replaces Go backend API with local browser database.
 * API compatible with original app.js: storage.api(path, options)
 */
(() => {
  'use strict';

  const DB_NAME = 'PFUStudio';
  const DB_VERSION = 1;
  const STORES = {
    projects: 'projects',
    templates: 'templates',
    files: 'files',
    meta: 'meta'
  };

  let dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(STORES.projects)) {
          const store = db.createObjectStore(STORES.projects, { keyPath: 'id' });
          store.createIndex('updatedAt', 'updatedAt', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.templates)) {
          db.createObjectStore(STORES.templates, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.files)) {
          const store = db.createObjectStore(STORES.files, { keyPath: 'id' });
          store.createIndex('projectId', 'projectId', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.meta)) {
          db.createObjectStore(STORES.meta, { keyPath: 'key' });
        }
      };
    });
    return dbPromise;
  }

  function tx(storeName, mode) {
    return openDB().then(db => {
      return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        resolve(store);
      });
    });
  }

  function get(storeName, key) {
    return tx(storeName, 'readonly').then(store => {
      return new Promise((resolve, reject) => {
        const req = store.get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    });
  }

  function getAll(storeName) {
    return tx(storeName, 'readonly').then(store => {
      return new Promise((resolve, reject) => {
        const req = store.getAll();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    });
  }

  function put(storeName, value) {
    return tx(storeName, 'readwrite').then(store => {
      return new Promise((resolve, reject) => {
        const req = store.put(value);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    });
  }

  function del(storeName, key) {
    return tx(storeName, 'readwrite').then(store => {
      return new Promise((resolve, reject) => {
        const req = store.delete(key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    });
  }

  function queryIndex(storeName, indexName, value) {
    return tx(storeName, 'readonly').then(store => {
      return new Promise((resolve, reject) => {
        const index = store.index(indexName);
        const req = index.getAll(value);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    });
  }

  // Generate random ID
  function uid() {
    return crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
  }

  function nowString() {
    return new Date().toISOString();
  }

  // Built-in template (copied from template.json embedded in Go version)
  const BUILTIN_TEMPLATE = {
    id: 'builtin',
    name: 'Uniwersalny PFU',
    seed: {
      values: {},
      sectionState: {},
      cards: [],
      customSections: [],
      extraRows: {},
      files: [],
      version: '1.0'
    },
    createdAt: '2026-11-25T00:00:00.000Z'
  };

  // Load template from template.json
  let templateCache = null;

  async function loadTemplate() {
    if (templateCache) return templateCache;
    try {
      const response = await originalFetch('template.json');
      const template = await response.json();
      templateCache = template;
      return template;
    } catch (e) {
      console.error('Failed to load template.json:', e);
      // Fallback minimal template
      return {
        id: 'pfu-pl-1',
        version: '1.0',
        name: 'Uniwersalny program funkcjonalno-użytkowy',
        fieldMap: {
          projectName: 'PFU_0001',
          location: 'PFU_0002',
          client: 'PFU_0004',
          identifier: 'PFU_0008',
          date: 'PFU_0009'
        },
        sources: [],
        sections: []
      };
    }
  }

  // Initialize with builtin template and sample data
  async function init() {
    const templates = await getAll(STORES.templates);
    if (templates.length === 0) {
      await put(STORES.templates, BUILTIN_TEMPLATE);
    }
    // Load template into memory for app.js
    const template = await get(STORES.templates, 'builtin');
    window.PFU_TEMPLATE = template;
  }

  // ---------- Minimal ZIP writer / reader (store + deflate) ----------
  const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function toBytes(data) {
    if (data instanceof Uint8Array) return data;
    if (data instanceof ArrayBuffer) return new Uint8Array(data);
    return new TextEncoder().encode(String(data));
  }

  function dosDateTime(date) {
    const d = date || new Date();
    const time = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((d.getSeconds() / 2) & 31);
    const day = (((d.getFullYear() - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
    return { time, day };
  }

  // entries: [{ name, data: Uint8Array|string, date?: Date }]
  function createZip(entries) {
    const encoder = new TextEncoder();
    const locals = [];
    const centrals = [];
    let offset = 0;
    for (const entry of entries) {
      const nameBytes = encoder.encode(entry.name);
      const data = toBytes(entry.data);
      const crc = crc32(data);
      const { time, day } = dosDateTime(entry.date);

      const local = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);           // version needed
      lv.setUint16(6, 0x0800, true);       // UTF-8 flag
      lv.setUint16(8, 0, true);            // method: store
      lv.setUint16(10, time, true);
      lv.setUint16(12, day, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      local.set(nameBytes, 30);

      const central = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(central.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);           // version made by
      cv.setUint16(6, 20, true);           // version needed
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, time, true);
      cv.setUint16(14, day, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);           // external attrs
      cv.setUint32(42, offset, true);
      central.set(nameBytes, 46);

      locals.push(local, data);
      centrals.push(central);
      offset += local.length + data.length;
    }

    const centralSize = centrals.reduce((n, c) => n + c.length, 0);
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    const parts = [...locals, ...centrals, end];
    const total = parts.reduce((n, p) => n + p.length, 0);
    const out = new Uint8Array(total);
    let pos = 0;
    for (const part of parts) { out.set(part, pos); pos += part.length; }
    return new Blob([out], { type: 'application/zip' });
  }

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('Ta przeglądarka nie obsługuje rozpakowywania ZIP (DecompressionStream).');
    }
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  // Parse a ZIP (local headers) into a Map(name -> Uint8Array)
  async function readZip(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    // Find End Of Central Directory
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
      if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('To nie jest prawidłowy plik ZIP.');
    const count = view.getUint16(eocd + 10, true);
    let pos = view.getUint32(eocd + 16, true);
    const decoder = new TextDecoder();
    const files = new Map();
    for (let i = 0; i < count; i++) {
      if (view.getUint32(pos, true) !== 0x02014b50) throw new Error('Uszkodzony katalog ZIP.');
      const method = view.getUint16(pos + 10, true);
      const compSize = view.getUint32(pos + 20, true);
      const nameLen = view.getUint16(pos + 28, true);
      const extraLen = view.getUint16(pos + 30, true);
      const commentLen = view.getUint16(pos + 32, true);
      const localOffset = view.getUint32(pos + 42, true);
      const name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
      pos += 46 + nameLen + extraLen + commentLen;

      if (name.endsWith('/')) continue; // directory
      const lNameLen = view.getUint16(localOffset + 26, true);
      const lExtraLen = view.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + lNameLen + lExtraLen;
      const raw = bytes.subarray(dataStart, dataStart + compSize);
      if (method === 0) files.set(name, raw);
      else if (method === 8) files.set(name, await inflateRaw(raw));
      else throw new Error('Nieobsługiwana metoda kompresji w ZIP: ' + method);
    }
    return files;
  }

  function zipText(files, name) {
    const data = files.get(name);
    return data ? new TextDecoder().decode(data) : null;
  }

  function base64ToBytes(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  function bytesToBase64(bytes) {
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  // API compatible with Go backend
  const api = {
    baseUrl: '',

    // Projects
    async listProjects() {
      return getAll(STORES.projects);
    },

    async getProject(id) {
      return get(STORES.projects, id);
    },

    async createProject(project) {
      const id = project.id || uid();
      const now = nowString();
      const newProject = {
        ...project,
        id,
        createdAt: now,
        updatedAt: now,
        revision: 0,
        files: project.files || []
      };
      await put(STORES.projects, newProject);
      return newProject;
    },

    async updateProject(id, project) {
      const existing = await get(STORES.projects, id);
      if (!existing) throw new Error('Projekt nie istnieje');
      const updated = {
        ...existing,
        ...project,
        id,
        revision: (existing.revision || 0) + 1,
        updatedAt: nowString()
      };
      await put(STORES.projects, updated);
      return updated;
    },

    async deleteProject(id) {
      await del(STORES.projects, id);
      // Also delete associated files
      const files = await queryIndex(STORES.files, 'projectId', id);
      for (const f of files) await del(STORES.files, f.id);
    },

    async archiveProject(id, archived) {
      const existing = await get(STORES.projects, id);
      if (!existing) throw new Error('Projekt nie istnieje');
      existing.archived = !!archived;
      existing.updatedAt = nowString();
      await put(STORES.projects, existing);
      return existing;
    },

    // Templates
    async listTemplates() {
      const templates = await getAll(STORES.templates);
      // Filter out builtin from user templates list
      return templates.filter(t => t.id !== 'builtin');
    },

    async getTemplate(id) {
      return get(STORES.templates, id);
    },

    async createTemplate(template) {
      const id = template.id || uid();
      const newTemplate = { ...template, id, createdAt: nowString() };
      await put(STORES.templates, newTemplate);
      return newTemplate;
    },

    // Files (stored as base64 in IndexedDB)
    async listFiles(projectId) {
      return queryIndex(STORES.files, 'projectId', projectId);
    },

    async uploadFile(projectId, file, kind = 'attachment') {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = async () => {
          const id = uid();
          const now = nowString();
          const fileRecord = {
            id,
            projectId,
            name: file.name,
            size: file.size,
            kind,
            mime: file.type || 'application/octet-stream',
            data: reader.result.split(',')[1], // base64 without data: prefix
            createdAt: now
          };
          await put(STORES.files, fileRecord);
          // Register metadata on the project so the UI lists it
          const project = await get(STORES.projects, projectId);
          if (project) {
            project.files = project.files || [];
            project.files.push({
              id, name: file.name, size: file.size, kind, createdAt: now
            });
            project.updatedAt = now;
            await put(STORES.projects, project);
          }
          resolve({ id, name: file.name, size: file.size, kind, createdAt: now });
        };
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
    },

    async downloadFile(fileId) {
      const file = await get(STORES.files, fileId);
      if (!file) throw new Error('Plik nie istnieje');
      const binary = atob(file.data);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return new Blob([bytes], { type: file.mime });
    },

    async deleteFile(fileId) {
      await del(STORES.files, fileId);
    },

    // ---- Backup / import ----
    async projectBackupBlob(id) {
      const project = await get(STORES.projects, id);
      if (!project) throw new Error('Projekt nie istnieje');
      const files = await queryIndex(STORES.files, 'projectId', id);
      const entries = [{ name: 'project.json', data: JSON.stringify(project, null, 2) }];
      for (const f of files) {
        entries.push({ name: 'files/' + f.id, data: base64ToBytes(f.data) });
      }
      return createZip(entries);
    },

    async importProjectZip(arrayBuffer) {
      const zip = await readZip(arrayBuffer);
      const projectJson = zipText(zip, 'project.json');
      if (!projectJson) {
        if (zip.has('manifest.json')) {
          throw new Error('To kopia całej bazy. Import projektu przyjmuje ZIP z plikiem project.json.');
        }
        throw new Error('W archiwum nie ma pliku project.json.');
      }
      const project = JSON.parse(projectJson);
      const newId = uid();
      const now = nowString();
      const metas = Array.isArray(project.files) ? project.files : [];
      const newFiles = [];
      for (const meta of metas) {
        const data = zip.get('files/' + meta.id);
        if (!data) throw new Error(`W kopii brakuje załącznika ${meta.name || meta.id}.`);
        const record = {
          id: meta.id,
          projectId: newId,
          name: meta.name || meta.id,
          size: data.length,
          kind: meta.kind || 'attachment',
          mime: meta.mime || 'application/octet-stream',
          data: bytesToBase64(data),
          createdAt: meta.createdAt || now
        };
        await put(STORES.files, record);
        newFiles.push({ id: record.id, name: record.name, size: record.size, kind: record.kind, mime: record.mime, createdAt: record.createdAt });
      }
      const newProject = {
        ...project,
        id: newId,
        createdAt: now,
        updatedAt: now,
        revision: 1,
        archived: project.archived || false,
        files: newFiles
      };
      await put(STORES.projects, newProject);
      return newProject;
    },

    // Bootstrap - returns everything needed to start the app
    async bootstrap() {
      const [template, projects, templates, app] = await Promise.all([
        loadTemplate(),
        getAll(STORES.projects),
        getAll(STORES.templates),
        get(STORES.meta, 'app') || {}
      ]);
      return {
        template,
        projects: projects || [],
        templates: templates.filter(t => t.id !== 'builtin') || [],
        app: { version: '1.0.0', dataDir: 'IndexedDB (przeglądarka)' }
      };
    },

    // Backup all data (manifest + projects + templates)
    async backupAll() {
      const [projects, templates, files] = await Promise.all([
        getAll(STORES.projects),
        getAll(STORES.templates),
        getAll(STORES.files)
      ]);
      const manifest = {
        format: 'pfu-studio-backup',
        version: 1,
        applicationVersion: '1.0.0',
        createdAt: nowString()
      };
      const entries = [{ name: 'manifest.json', data: JSON.stringify(manifest, null, 2) }];
      for (const p of projects || []) {
        entries.push({ name: 'projects/' + p.id + '.json', data: JSON.stringify(p, null, 2) });
      }
      for (const t of templates || []) {
        if (t.id === 'builtin') continue;
        entries.push({ name: 'templates/' + t.id + '.json', data: JSON.stringify(t, null, 2) });
      }
      for (const f of files || []) {
        entries.push({ name: 'files/' + f.id, data: base64ToBytes(f.data) });
      }
      return createZip(entries);
    },

    // Health check
    async health() {
      return { app: 'PFUStudio', instanceId: 'web-static' };
    },

    // Open data folder (no-op in browser)
    async openDataFolder() {
      return { message: 'W wersji przeglądarkowej dane są w IndexedDB. Użyj przycisku "Kopia wszystkich danych" do pobrania kopii.' };
    },

    // Shutdown (no-op in browser)
    async shutdown() {
      return { message: 'Wersja przeglądarkowa nie wymaga zamykania serwera. Po prostu zamknij kartę.' };
    }
  };

  // Token handling (for compatibility with app.js)
  let token = '';
  function getToken() {
    const params = new URLSearchParams(location.hash.slice(1));
    token = params.get('token') || sessionStorage.getItem('pfu-token') || '';
    if (token) sessionStorage.setItem('pfu-token', token);
    return token;
  }

  // Wrap api calls with token check (no-op for static version)
  const originalFetch = window.fetch;
  window.fetch = async (path, options = {}) => {
    // Handle API routes locally
    if (path.startsWith('/api/') || path === '/health') {
      const endpoint = path.replace('/api/', '');
      const [resource, ...rest] = endpoint.split('/');
      const id = rest[0];
      const subResource = rest[1];
      const subId = rest[2];

      try {
        let result;
        switch (resource) {
          case 'health':
            result = await api.health();
            break;
          case 'bootstrap':
            result = await api.bootstrap();
            break;
          case 'projects':
            if (id && subResource === 'export') {
              const blob = await api.projectBackupBlob(id);
              return new Response(blob, {
                status: 200,
                headers: { 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment' }
              });
            } else if (id && subResource === 'files' && subId) {
              // Download specific file (must be checked before the list route)
              const blob = await api.downloadFile(subId);
              return new Response(blob, {
                status: 200,
                headers: { 'Content-Type': 'application/octet-stream' }
              });
            } else if (id && subResource === 'files' && options.method === 'POST') {
              // Handle file upload via FormData
              const formData = options.body;
              const file = formData.get('file');
              const kind = formData.get('kind') || 'attachment';
              if (!file) throw new Error('Brak pliku');
              const saved = await api.uploadFile(id, file, kind);
              // Return updated project so the UI can refresh file list
              result = await api.getProject(id);
            } else if (id && subResource === 'files') {
              result = await api.listFiles(id);
            } else if (id && subResource === 'backup') {
              const blob = await api.projectBackupBlob(id);
              return new Response(blob, {
                status: 200,
                headers: { 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment' }
              });
            } else if (id && subResource === 'archive' && options.method === 'POST') {
              const body = JSON.parse(options.body);
              result = await api.archiveProject(id, body.archived);
            } else if (id && options.method === 'PUT') {
              const body = JSON.parse(options.body);
              result = await api.updateProject(id, body);
            } else if (id && options.method === 'DELETE') {
              await api.deleteProject(id);
              return new Response(null, { status: 204 });
            } else if (id) {
              result = await api.getProject(id);
            } else if (options.method === 'POST') {
              const body = JSON.parse(options.body);
              result = await api.createProject(body);
            } else {
              result = await api.listProjects();
            }
            break;
          case 'templates':
            if (options.method === 'POST') {
              const body = JSON.parse(options.body);
              result = await api.createTemplate(body);
            } else if (id) {
              result = await api.getTemplate(id);
            } else {
              result = await api.listTemplates();
            }
            break;
          case 'template':
            // Special endpoint for loading the full PFU template
            result = await loadTemplate();
            break;
          case 'import':
            if (options.method === 'POST') {
              const formData = options.body;
              const file = formData.get('file');
              if (!file) throw new Error('Brak pliku');
              const buffer = await file.arrayBuffer();
              // Detect ZIP signature (PK\x03\x04)
              const sig = new Uint8Array(buffer.slice(0, 4));
              if (sig[0] === 0x50 && sig[1] === 0x4b) {
                result = await api.importProjectZip(buffer);
              } else {
                // Accept legacy plain-JSON backups
                const text = new TextDecoder().decode(new Uint8Array(buffer));
                const data = JSON.parse(text);
                if (data.project) result = await api.importProjectZip(await createZip([
                  { name: 'project.json', data: JSON.stringify(data.project) },
                  ...(data.files || []).map(f => ({ name: 'files/' + f.id, data: base64ToBytes(f.data) }))
                ]).arrayBuffer());
                else throw new Error('Nieprawidłowy format pliku kopii.');
              }
            }
            break;
          case 'backup':
            const blob = await api.backupAll();
            return new Response(blob, {
              status: 200,
              headers: { 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment' }
            });
          case 'open-data-folder':
            result = await api.openDataFolder();
            break;
          case 'shutdown':
            result = await api.shutdown();
            break;
          case 'upload':
            // Handled separately via FormData
            throw new Error('Use direct file upload');
          default:
            throw new Error('Unknown endpoint: ' + resource);
        }
        return new Response(JSON.stringify(result), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      } catch (e) {
        return new Response(JSON.stringify({ error: e.message }), {
          status: e.message.includes('nie istnieje') ? 404 : 500,
          headers: { 'Content-Type': 'application/json' }
        });
      }
    }
    // Non-API requests (static files) - use original fetch
    return originalFetch(path, options);
  };

  // Initialize on load
  window.PFUStorage = api;
  window.PFUGetToken = getToken;
  init().then(() => {
    console.log('PFU Studio static storage initialized');
    document.dispatchEvent(new CustomEvent('pfu-storage-ready'));
  }).catch(e => console.error('Storage init failed:', e));
})();