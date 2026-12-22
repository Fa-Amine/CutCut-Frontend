export interface PublicSlot {id:number;startTime:string;endTime:string;}
export interface PublicProfessional {memberId:number;barberId:number;name:string;specialty:string;photoUrl:string;services:{id:number;name:string;price:number}[];slots:PublicSlot[];}
import { centreMediaUrl } from './centre-media';

export interface CentrePhoto { id: number; url: string; caption: string; }
export interface CentreProfile { name:string;activity:string;description:string;phone:string;publicEmail:string;address:string;city:string;latitude:number|null;longitude:number|null;instagram:string;version:number;profilePhotoUrl:string;photos:CentrePhoto[]; }
import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, tap, catchError, throwError, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';
import { SessionService } from './session.service';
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
    /** Prestation offerte par la fidélité. */
    loyaltyGift?: string | null;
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
    private account = inject(SessionService);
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
    /*
     * Même jeton que le reste de l'application : l'espace équipe n'a plus de session séparée.
     * « hasTeam » n'est qu'un souvenir d'affichage, confirmé par GET /team/me.
     */
    private restore(): TeamSession | null {
        const token = this.account.token();
        const userId = Number(this.account.user()?.id);
        if (!token || !Number.isSafeInteger(userId) || userId <= 0) return null;
        // Le serveur prolonge la session et la refuse (401) quand elle expire : pas d'échéance locale.
        return { token, userId, expiresAt: '9999-12-31T00:00:00Z', hasTeam: localStorage.getItem('cutcut_has_team') === String(userId) };
    }
    private save(s: TeamSession): void {
        this.session.set(s);
        if (s.hasTeam) localStorage.setItem('cutcut_has_team', String(s.userId));
        else localStorage.removeItem('cutcut_has_team');
    }
    /** À appeler juste après l'ouverture de la session du compte. */
    adopt(hasTeam = false): void {
        const session = this.restore();
        this.workspace.set(null);
        if (session) this.save({ ...session, hasTeam }); else this.session.set(null);
        this.bump();
    }
    registerInvite(input: {
        name: string;
        email: string;
        phone: string;
        password: string;
        code: string;
    }): Observable<unknown> { return this.http.post<unknown>(this.base + '/auth/register-invite', input).pipe(timeout(15000)); }
    /** Oublie le contexte équipe sur l'appareil. La révocation du jeton appartient à AuthService.logout(). */
    clear(): void {
        this.session.set(null);
        this.workspace.set(null);
        localStorage.removeItem('cutcut_has_team');
        this.bump();
    }
    request<T>(method: string, path: string, body?: unknown): Observable<T> {
        const token = this.session()?.token;
        if (!token || Date.parse(this.session()!.expiresAt) <= Date.now()) {
            this.clear();
            return throwError(() => new Error('Reconnectez-vous à votre espace équipe.'));
        }
        return this.http.request<T>(method, this.base + path, { body, headers: new HttpHeaders({ Authorization: 'Bearer ' + token }) }).pipe(timeout(15000), catchError(e => {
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
                this.save({ ...session, hasTeam: true });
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
