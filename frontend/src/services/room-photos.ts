import { apiRequest } from './api'

/** Data foto kamar yang dikembalikan oleh GET /rooms/:id/photos. */
export interface RoomPhotoApi {
    PhotoId: string
    RoomId: string
    Caption: string | null
    SortOrder: number
    IsCover: boolean
    CreatedAt: string
}

export interface UploadRoomPhotoOptions {
    caption?: string
    isCover?: boolean
    sortOrder?: number
}

export interface UpdateRoomPhotoPayload {
    caption?: string
    isCover?: boolean
    sortOrder?: number
}

export interface DeleteRoomPhotoResponse {
    photoId: string
    message: string
}

function encodePathId(value: string): string {
    return encodeURIComponent(value)
}

/** GET /api/v1/rooms/:id/photos (OWNER). */
export function getRoomPhotosApi(roomId: string): Promise<RoomPhotoApi[]> {
    return apiRequest<RoomPhotoApi[]>(
        `/rooms/${encodePathId(roomId)}/photos`,
    )
}

/** POST /api/v1/rooms/:id/photos (OWNER), multipart field name: photo. */
export function uploadRoomPhotoApi(
    roomId: string,
    file: File,
    options: UploadRoomPhotoOptions = {},
): Promise<RoomPhotoApi> {
    const formData = new FormData()
    formData.append('photo', file)

    if (options.caption !== undefined) {
        formData.append('caption', options.caption)
    }
    if (options.isCover !== undefined) {
        formData.append('isCover', String(options.isCover))
    }
    if (options.sortOrder !== undefined) {
        formData.append('sortOrder', String(options.sortOrder))
    }

    // apiRequest mendeteksi FormData dan membiarkan browser mengatur boundary.
    return apiRequest<RoomPhotoApi>(
        `/rooms/${encodePathId(roomId)}/photos`,
        {
            method: 'POST',
            body: formData,
        },
    )
}

/** PATCH /api/v1/rooms/:id/photos/:photo_id (OWNER). */
export function updateRoomPhotoApi(
    roomId: string,
    photoId: string,
    payload: UpdateRoomPhotoPayload,
): Promise<RoomPhotoApi> {
    return apiRequest<RoomPhotoApi>(
        `/rooms/${encodePathId(roomId)}/photos/${encodePathId(photoId)}`,
        {
            method: 'PATCH',
            body: JSON.stringify(payload),
        },
    )
}

/** DELETE /api/v1/rooms/:id/photos/:photo_id (OWNER). */
export function deleteRoomPhotoApi(
    roomId: string,
    photoId: string,
): Promise<DeleteRoomPhotoResponse> {
    return apiRequest<DeleteRoomPhotoResponse>(
        `/rooms/${encodePathId(roomId)}/photos/${encodePathId(photoId)}`,
        { method: 'DELETE' },
    )
}

/** URL gambar publik; endpoint ini mengembalikan berkas gambar, bukan JSON. */
export function getRoomPhotoImageUrl(
    roomId: string,
    photoId: string,
): string {
    return `/api/v1/public/rooms/${encodePathId(roomId)}/photos/${encodePathId(photoId)}`
}
