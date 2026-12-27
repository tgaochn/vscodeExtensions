export type SearchScope = 'workspace' | 'file';

export function isSearchScope(value: unknown): value is SearchScope {
    return value === 'workspace' || value === 'file';
}
