export type WorkspaceSection = 'overview' | 'bookings' | 'planning' | 'team' | 'services' | 'centre' | 'wallet' | 'loyalty';
export interface WorkspaceAccount {
    director: boolean;
}
export interface Appointment {
    memberId: number;
    client: string;
    employee: string;
    startTime: string;
    status: string;
    price: number;
}
export const sectionTitles: Record<WorkspaceSection, string> = { overview: 'Vue d’ensemble', bookings: 'Réservations', planning: 'Planning', team: 'Équipe', services: 'Services et tarifs', centre: 'Mon centre', wallet: 'Solde du centre', loyalty: 'Fidélité' };
export const statusTitles: Record<string, string> = { PENDING: 'À confirmer', CONFIRMED: 'Confirmé', COMPLETED: 'Terminé', REJECTED: 'Refusé', CANCELLED_BY_CLIENT: 'Annulé par le client', CANCELLED_ACCOUNT_DELETED: 'Annulé · compte supprimé' };
export function workspaceHome(account: WorkspaceAccount): string { return account.director ? '/establishment/dashboard' : '/employee/dashboard'; }
export function sectionsFor(account: WorkspaceAccount): WorkspaceSection[] { return account.director ? ['overview', 'bookings', 'planning', 'team', 'services', 'centre', 'wallet', 'loyalty'] : ['overview', 'bookings', 'planning', 'services', 'loyalty']; }
export function localDay(date = new Date()): string {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
    const get = (type: string) => parts.find(p => p.type === type)?.value || '';
    return `${get('year')}-${get('month')}-${get('day')}`;
}
export function isActive(status: string): boolean { return status === 'PENDING' || status === 'CONFIRMED'; }
export function filterAppointments<T extends Appointment>(rows: T[], search = '', day = '', memberId = 0, status = ''): T[] {
    const query = search.trim().toLocaleLowerCase('fr');
    return rows.filter(b => (!day || b.startTime.slice(0, 10) === day) && (!memberId || b.memberId === memberId) && (!status || b.status === status) && (!query || `${b.client} ${b.employee}`.toLocaleLowerCase('fr').includes(query))).slice().sort((a, b) => a.startTime.localeCompare(b.startTime));
}
export function daySummary(rows: Appointment[], day: string) {
    const today = rows.filter(b => b.startTime.slice(0, 10) === day);
    return { appointments: today.filter(b => isActive(b.status) || b.status === 'COMPLETED').length, pending: rows.filter(b => b.status === 'PENDING').length, completed: today.filter(b => b.status === 'COMPLETED').length, revenue: today.filter(b => b.status === 'COMPLETED').reduce((total, b) => total + (Number.isFinite(Number(b.price)) ? Number(b.price) : 0), 0) };
}
