const DB_NAME = 'huiba-growth-tree';
const DB_VERSION = 1;
const PHOTO_STORE = 'photos';

function openDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains(PHOTO_STORE)) {
                db.createObjectStore(PHOTO_STORE, { keyPath: 'id' });
            }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

function transaction(mode, action) {
    return openDB().then((db) => new Promise((resolve, reject) => {
        const tx = db.transaction(PHOTO_STORE, mode);
        const store = tx.objectStore(PHOTO_STORE);
        const result = action(store);
        tx.oncomplete = () => { db.close(); resolve(result?.result); };
        tx.onerror = () => { db.close(); reject(tx.error); };
    }));
}

export async function savePhotoFile(file) {
    const stem = file.name.replace(/\.[^.]+$/, '');
    const looksLikeCameraName = /^(?:IMG|DSC|PXL|MVIMG|VID|Screenshot|微信图片|照片)[-_ ]?\d+/i.test(stem) || /^\d{8}[-_]?\d{4,6}$/.test(stem);
    const record = {
        id: crypto.randomUUID(),
        name: file.name,
        blob: file,
        importedAt: Date.now(),
        captureDate: '',
        age: '',
        // 原始文件名仅留在 name 字段供管理使用，绝不直接作为成长标题。
        event: looksLikeCameraName ? '成长瞬间' : stem,
        story: '',
        visible: true,
    };
    await transaction('readwrite', (store) => store.put(record));
    return record;
}

export async function listPhotoRecords() {
    try {
        return (await transaction('readonly', (store) => store.getAll())) || [];
    } catch (error) {
        console.warn('[huiba] 无法读取本地成长档案', error);
        return [];
    }
}

export async function updatePhotoRecord(id, patch) {
    const records = await listPhotoRecords();
    const current = records.find((item) => item.id === id);
    if (!current) return null;
    const next = { ...current, ...patch, id };
    await transaction('readwrite', (store) => store.put(next));
    return next;
}
