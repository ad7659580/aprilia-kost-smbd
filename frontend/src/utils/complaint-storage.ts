
export type ComplaintStatus =
    | 'BARU'
    | 'DIPROSES'
    | 'SELESAI'
    | 'DITOLAK'

export type Complaint = {
    id: string
    resident_id: number
    branch_code: string
    room_no: string
    facility_id: number | null
    facility_name: string
    facility_code?: string
    description: string

    photo_id?: string
    photo_name?: string
    photo_type?: string
    photo_size?: number

    service_id?: number | null

    status: ComplaintStatus
    owner_note: string

    created_at: string
    updated_at?: string
    resolved_at?: string
}

const COMPLAINT_KEY = 'aprilia_kost_complaints'

const DB_NAME = 'aprilia_kost_complaints_db'
const DB_VERSION = 1
const PHOTO_STORE = 'photos'

export const getComplaints = (): Complaint[] => {
    try {
        const data = localStorage.getItem(COMPLAINT_KEY)

        return data
            ? JSON.parse(data) as Complaint[]
            : []
    } catch {
        return []
    }
}

export const saveComplaints = (data: Complaint[]) => {
    localStorage.setItem(
        COMPLAINT_KEY,
        JSON.stringify(data),
    )
}

const openComplaintDatabase = (): Promise<IDBDatabase> => {
    return new Promise((resolve, reject) => {
        if (!('indexedDB' in window)) {
            reject(
                new Error('Penyimpanan foto tidak didukung browser ini.'),
            )
            return
        }

        const request = indexedDB.open(DB_NAME, DB_VERSION)

        request.onupgradeneeded = () => {
            const database = request.result

            if (!database.objectStoreNames.contains(PHOTO_STORE)) {
                database.createObjectStore(PHOTO_STORE)
            }
        }

        request.onsuccess = () => {
            resolve(request.result)
        }

        request.onerror = () => {
            reject(
                request.error ||
                new Error('Database foto gagal dibuka.'),
            )
        }

        request.onblocked = () => {
            reject(
                new Error('Database foto sedang digunakan tab lain.'),
            )
        }
    })
}

export const saveComplaintPhoto = async (
    complaintId: string,
    file: File,
): Promise<void> => {
    const database = await openComplaintDatabase()

    return new Promise((resolve, reject) => {
        const transaction = database.transaction(
            PHOTO_STORE,
            'readwrite',
        )

        transaction.objectStore(PHOTO_STORE).put(
            file,
            complaintId,
        )

        transaction.oncomplete = () => {
            database.close()
            resolve()
        }

        transaction.onerror = () => {
            database.close()

            reject(
                transaction.error ||
                new Error('Foto keluhan gagal disimpan.'),
            )
        }

        transaction.onabort = () => {
            database.close()

            reject(
                transaction.error ||
                new Error('Penyimpanan foto dibatalkan.'),
            )
        }
    })
}

export const getComplaintPhoto = async (
    complaintId: string,
): Promise<Blob | null> => {
    const database = await openComplaintDatabase()

    return new Promise((resolve, reject) => {
        const transaction = database.transaction(
            PHOTO_STORE,
            'readonly',
        )

        const request = transaction
            .objectStore(PHOTO_STORE)
            .get(complaintId)

        request.onsuccess = () => {
            resolve(
                request.result instanceof Blob
                    ? request.result
                    : null,
            )
        }

        request.onerror = () => {
            reject(
                request.error ||
                new Error('Foto keluhan gagal dibaca.'),
            )
        }

        transaction.oncomplete = () => {
            database.close()
        }

        transaction.onerror = () => {
            database.close()
        }
    })
}

export const deleteComplaintPhoto = async (
    complaintId: string,
): Promise<void> => {
    const database = await openComplaintDatabase()

    return new Promise((resolve, reject) => {
        const transaction = database.transaction(
            PHOTO_STORE,
            'readwrite',
        )

        transaction.objectStore(PHOTO_STORE).delete(complaintId)

        transaction.oncomplete = () => {
            database.close()
            resolve()
        }

        transaction.onerror = () => {
            database.close()

            reject(
                transaction.error ||
                new Error('Foto keluhan gagal dihapus.'),
            )
        }
    })
}
