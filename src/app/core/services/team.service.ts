export interface PublicSlot {id:number;startTime:string;endTime:string;}
export interface PublicProfessional {memberId:number;barberId:number;name:string;specialty:string;photoUrl:string;services:{id:number;name:string;price:number}[];slots:PublicSlot[];}
import { centreMediaUrl } from './centre-media';

export interface CentrePhoto { id: number; url: string; caption: string; }
export interface CentreProfile { name:string;activity:string;description:string;phone:string;publicEmail:string;address:string;city:string;latitude:number|null;longitude:number|null;instagram:string;version:number;profilePhotoUrl:string;photos:CentrePhoto[]; }
import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, tap, catchError, throwError, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';
export interface TeamMember {
    id: number;
    barberId: number;
    name: string;
    specialty: string;
    active: boolean;
    linked: boolean;
    manageSchedule: boolean;
    manageBookings: boolean;
    manageServices: boolean;
    version: number;
}
export interface TeamContext {
    establishmentId: number;
    name: string;
    activity: string;
    director: boolean;
    myMemberId: number | null;
    members: TeamMember[];
}
export interface TeamBooking {
    id: number;
    memberId: number;
    employee: string;
    client: string;
    startTime: string;
    status: string;
    price: number;
    services: string[];
    endTime: string | null;
    employeeActive: boolean;
}
export interface TeamSlot {
    id: number;
    startTime: string;
    endTime: string;
    booked: boolean;
}
export interface TeamItem {
    id: number;
    name: string;
    price: number;
}
export interface PublicTeam {
    establishmentId: number;
    name: string;
    activity: string;
    members: TeamMember[];
}
export interface JoinRequestView {
    id: number;
    memberId: number | null;
    memberName: string;
    centreName: string;
    name: string;
    email: string;
    status: string;
    requestedAt: string;
}
export interface ApplicantProfile {
    request: JoinRequestView;
    phone: string;
    bio: string;
    photoUrl: string;
    category: string;
    services: {
        name: string;
        price: number;
    }[];
}
export interface CentreWallet {
    balance: number;
    transactions: {
        id: number;
        type: string;
        amount: number;
        description: string;
        bookingId: number | null;
        createdAt: string;
    }[];
}
interface TeamSession {
    token: string;
    userId: number;
    expiresAt: string;
    hasTeam: boolean;
}
@Injectable({ providedIn: 'root' })
export class TeamService {
    private http = inject(HttpClient);
    private base = environment.apiBaseUrl.replace(/\/$/, '') + '/team';
    readonly session = signal<TeamSession | null>(this.restore());
    readonly workspace = signal<TeamContext | null>(null);
    // Incrémenté à chaque changement de session ou d'appartenance : invalide la classification professionnelle en mémoire.
    private readonly revisionSignal = signal(0);
    readonly revision = this.revisionSignal.asReadonly();
    private bump(): void { this.revisionSignal.update(value => value + 1); }
    // Ne déduit plus l'espace depuis le stockage : sans contexte vérifié, passe par la résolution serveur de /espace-pro.
    professionalHome() { const context = this.workspace(); return context ? (context.director ? '/establishment/dashboard' : '/employee/dashboard') : '/espace-pro'; }
    createEstablishment(name: string, activity: string) { return this.request<TeamContext>('POST', '/establishments', { name, activity }).pipe(tap(context => { this.workspace.set(context); this.bump(); })); }
    claim(code: string) { return this.request<unknown>('POST', '/invitations/claim', { code }).pipe(tap(() => this.bump())); }
    private restore(): TeamSession | null {
        try {
            const s = JSON.parse(sessionStorage.getItem('cutcut_team_session') || 'null');
            return s && typeof s.token === 'string' && Date.parse(s.expiresAt) > Date.now() ? s : null;
        }
        catch {
            return null;
        }
    }
    private save(s: TeamSession, changed = true): void { this.session.set(s); sessionStorage.setItem('cutcut_team_session', JSON.stringify(s)); if (changed) this.bump(); }
    login(email: string, password: string): Observable<TeamSession> { this.clear(); return this.http.post<TeamSession>(this.base + '/auth/login', { email: email.trim().toLowerCase(), password }).pipe(timeout(15000), tap(s => this.save(s))); }
    /** Session équipe reçue de l'inscription atomique d'un centre : même stockage que login(). */
    acceptSession(s: TeamSession): void { this.clear(); this.save(s); }
    registerInvite(input: {
        name: string;
        email: string;
        phone: string;
        password: string;
        code: string;
    }): Observable<TeamSession> { return this.http.post<TeamSession>(this.base + '/auth/register-invite', input).pipe(timeout(15000), tap(s => this.save(s))); }
    clear(): void {
        const token = this.session()?.token;
        this.session.set(null);
        this.workspace.set(null);
        sessionStorage.removeItem('cutcut_team_session');
        this.bump();
        if (token)
            this.http.post(this.base + '/auth/logout', {}, { headers: new HttpHeaders({ 'X-Team-Token': token }) }).subscribe({ error: () => { } });
    }
    request<T>(method: string, path: string, body?: unknown): Observable<T> {
        const token = this.session()?.token;
        if (!token || Date.parse(this.session()!.expiresAt) <= Date.now()) {
            this.clear();
            return throwError(() => new Error('Reconnectez-vous à votre espace équipe.'));
        }
        return this.http.request<T>(method, this.base + path, { body, headers: new HttpHeaders({ 'X-Team-Token': token }) }).pipe(timeout(15000), catchError(e => {
            if (e.status === 401)
                this.clear();
            else if (e.status === 403 || e.status === 404)
                this.bump();
            return throwError(() => e);
        }));
    }
    me() {
        return this.request<TeamContext>('GET', '/me').pipe(tap(context => {
            this.workspace.set(context);
            const session = this.session();
            if (session && !session.hasTeam)
                this.save({ ...session, hasTeam: true }, false);
        }));
    }
    joinStatus() { return this.request<JoinRequestView | null>('GET', '/join-requests/me'); }
    firstAvailable(ownerId: number) {
        return this.http.get<{
            barberId?: number;
        }>(this.base + '/public/' + ownerId + '/first-available').pipe(timeout(10000));
    }
    mediaUrl(path:string) { return centreMediaUrl(path,environment.apiBaseUrl); }
    publicAvailability(id:number) { return this.http.get<PublicProfessional[]>(this.base+'/public/'+id+'/availability').pipe(timeout(10000)); }
    publicProfile(id:number) { return this.http.get<CentreProfile>(this.base+'/public/'+id+'/profile').pipe(timeout(10000)); }
    publicTeam(id: number) { return this.http.get<PublicTeam | null>(this.base + '/public/' + id).pipe(timeout(10000)); }
}
