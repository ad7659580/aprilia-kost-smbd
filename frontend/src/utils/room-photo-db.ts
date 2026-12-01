
const DB_NAME = 'aprilia_kost_photo_database'
const STORE_NAME = 'room_photos'
const DB_VERSION = 1

function openPhotoDatabase(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION)

        request.onupgradeneeded = () => {
            const database = request.result

            if (!database.objectStoreNames.contains(STORE_NAME)) {
                database.createObjectStore(STORE_NAME)
            }
        }

        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
    })
}

export async function savePhotoBlob(
    photoId: string,
    file: Blob
): Promise<void> {
    const database = await openPhotoDatabase()

    return new Promise((resolve, reject) => {
        const transaction = database.transaction(STORE_NAME, 'readwrite')
        const request = transaction.objectStore(STORE_NAME).put(file, photoId)

        request.onsuccess = () => resolve()
        request.onerror = () => reject(request.error)
        transaction.oncomplete = () => database.close()
        transaction.onerror = () => reject(transaction.error)
    })
}

export async function getPhotoBlob(
    photoId: string
): Promise<Blob | null> {
    const database = await openPhotoDatabase()

    return new Promise((resolve, reject) => {
        const transaction = database.transaction(STORE_NAME, 'readonly')
        const request = transaction.objectStore(STORE_NAME).get(photoId)

        request.onsuccess = () => {
            resolve((request.result as Blob | undefined) ?? null)
        }

        request.onerror = () => reject(request.error)
        transaction.oncomplete = () => database.close()
    })
}

export async function deletePhotoBlob(photoId: string): Promise<void> {
    const database = await openPhotoDatabase()

    return new Promise((resolve, reject) => {
        const transaction = database.transaction(STORE_NAME, 'readwrite')
        const request = transaction.objectStore(STORE_NAME).delete(photoId)

        request.onsuccess = () => resolve()
        request.onerror = () => reject(request.error)
        transaction.oncomplete = () => database.close()
    })
}
