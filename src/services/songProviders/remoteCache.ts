const databaseName = 'riffcoach-remote-library';
const storeName = 'resources';

async function useCache<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(storeName, mode);
      const request = operation(transaction.objectStore(storeName));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(request.error ?? transaction.error);
    });
  } finally {
    database.close();
  }
}

export async function readRemoteCache(key: string): Promise<unknown> {
  return useCache('readonly', (store) => store.get(key)).catch(() => undefined);
}

export async function writeRemoteCache(key: string, value: unknown): Promise<void> {
  await useCache('readwrite', (store) => store.put(value, key)).catch(() => undefined);
}
