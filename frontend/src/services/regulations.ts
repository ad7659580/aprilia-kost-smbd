import { apiRequest } from './api'

export interface RegulationApi {
    RegulationId: string
    RegulationKey: string
    RegulationValue: string
    Description: string | null
    IsActive: boolean
    EffectiveAt: string
    UpdatedAt: string
    UpdatedBy: string | null
}

export function getRegulationsApi(): Promise<RegulationApi[]> {
    return apiRequest<RegulationApi[]>('/regulations')
}

export function createRegulationApi(payload: {
    regulationKey: string
    regulationValue: string
    description?: string | null
    isActive?: boolean
    effectiveAt?: string
}): Promise<RegulationApi> {
    return apiRequest<RegulationApi>('/regulations', {
        method: 'POST',
        body: JSON.stringify(payload),
    })
}

export function updateRegulationApi(
    regulationId: string,
    payload: {
        regulationKey?: string
        effectiveAt?: string
        regulationValue?: string
        description?: string | null
        isActive?: boolean
    },
): Promise<RegulationApi> {
    return apiRequest<RegulationApi>(`/regulations/${encodeURIComponent(regulationId)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
    })
}
