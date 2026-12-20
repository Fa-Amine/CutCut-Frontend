import { TeamIconComponent } from './team-icon.component';
import { WorkspaceSection, sectionTitles, statusTitles, sectionsFor, workspaceHome, localDay, daySummary, filterAppointments, isActive } from './workspace-logic';
import { AuthService } from '../../core/services/auth.service';
import { Component, inject, OnInit, OnDestroy, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, ActivatedRoute } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { ProfessionalAccessService } from '../../core/services/professional-access.service';
import { TeamService, TeamContext, TeamMember, TeamBooking, TeamSlot, TeamItem, JoinRequestView, ApplicantProfile, CentreWallet, CentreProfile } from '../../core/services/team.service';
import { BookingService } from '../../core/services/booking.service';
import { BookingAuthFailure } from '../../core/services/booking-auth-failure';
import { SessionService } from '../../core/services/session.service';
import { LanguageService } from '../../core/services/language.service';
import { ProfessionalBooking } from '../../core/models/booking.models';
import { PrivateHomeService, AssignedHomeOrder } from '../../core/services/private-home-service.service';
/** Retour après reconnexion depuis la section des réservations personnelles (route acceptée par la connexion). */
const PERSONAL_RETURN = '/employee/dashboard';
type PersonalAction = 'reject' | 'complete' | 'cancel';
type HomeOrderAction = 'start' | 'complete' | 'cancel';
const HOME_MAX_PAGES = 10;
@Component({ selector: 'app-team', standalone: true, imports: [TeamIconComponent, CommonModule, FormsModule, RouterLink], templateUrl: './team.component.html', styleUrls: ['./team.component.css', './team-management.css', './team-responsive.css', './team-updates.css', './team-redesign.css', './team-profile.css','./team-mobile-shell.css','./team-bookings.css'] })
export class TeamComponent implements OnInit, OnDestroy {
    readonly api = inject(TeamService);
    private accountAuth = inject(AuthService);
    private route = inject(ActivatedRoute);
    private router = inject(Router);
    private access = inject(ProfessionalAccessService);
    private bookingApi = inject(BookingService);
    private bookingAuth = inject(BookingAuthFailure);
    private accountSession = inject(SessionService);
    readonly lang = inject(LanguageService);
    /*
     * Employé rattaché : anciennes réservations du profil personnel (GET /bookings/barber/{compte}).
     * PENDING : refus seulement ; CONFIRMED : terminer ou annuler. Jamais d'acceptation.
     */
    personalBookings: ProfessionalBooking[] = [];
    personalState: 'idle' | 'loading' | 'ready' | 'error' = 'idle';
    personalError = '';
    personalMessage = '';
    personalBusyId: number | null = null;
    personalErrors: Record<number, string> = {};
    private personalVersion = 0;
    /*
     * Employé rattaché : anciennes commandes à domicile attribuées au profil personnel (jeton domicile).
     * CONFIRMED : démarrer ou annuler ; IN_PROGRESS : terminer. Aucune offre ni nouvelle demande.
     */
    private privateHome = inject(PrivateHomeService);
    homeOrders: AssignedHomeOrder[] = [];
    homeState: 'idle' | 'loading' | 'ready' | 'error' | 'reconnect' = 'idle';
    homeError = '';
    homeMessage = '';
    homeBusyId: number | null = null;
    homeCancelId: number | null = null;
    homeErrors: Record<number, string> = {};
    private homeVersion = 0;
    /** Borne de lecture atteinte (10 pages de 20) : des commandes plus anciennes peuvent manquer. */
    homeTruncated = false;
    claimError = '';
    decideError = '';
    context: TeamContext | null = null;
    confirmConversion = false;
    createError = '';
    @ViewChild('createErrorElement') private createErrorElement?: ElementRef<HTMLElement>;
    bookings: TeamBooking[] = [];
    slots: TeamSlot[] = [];
    services: TeamItem[] = [];
    selected: TeamMember | null = null;
    busy = false;
    loading = false;
    error = '';
    message = '';
    email = '';
    password = '';
    invitationCode = '';
    inviteEmail = '';
    createdCode = '';
    invitationExpiry = '';
    name = '';
    phone = '';
    confirmPassword = '';
    establishmentName = '';
    activity = 'COIFFURE';
    memberName = '';
    specialty = '';
    slotStart = '';
    serviceName = '';
    servicePrice: number | null = null;
    registerEmployee = false;
    joinRequests: JoinRequestView[] = [];
    myJoinRequest: JoinRequestView | null = null;
    applicant: ApplicantProfile | null = null;
    wallet: CentreWallet | null = null;
    weeks = 4;
    weekRows = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'].map((name, index) => ({ name, dayOfWeek: index + 1, active: index < 5, startTime: '09:00', endTime: '18:00', breakStart: '12:00', breakEnd: '13:00' }));
    canSetup = false;
    section: WorkspaceSection = 'overview';
    readonly titles = sectionTitles;
    readonly statusTitles = statusTitles;
    readonly today = localDay();
    readonly todayLabel = new Intl.DateTimeFormat('fr-MA', { timeZone: 'Africa/Casablanca', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
    day = localDay();
    bookingDay = '';
    search = '';
    memberFilter = 0;
    bookingMemberFilter = 0;
    statusFilter = '';
    dataState: 'idle' | 'loading' | 'ready' | 'error' = 'idle';
    memberData: Record<number, {
        slots: TeamSlot[];
        services: TeamItem[];
    }> = {};
    private dataVersion = 0;
    private active = true;
    private loadVersion = 0;
    async ngOnInit() {
        this.establishmentName = this.route.snapshot.queryParamMap.get('name') || '';
        const activity = this.route.snapshot.queryParamMap.get('activity');
        if (activity && ['COIFFURE', 'ESTHETIQUE', 'ONGLERIE', 'SPA', 'MULTI'].includes(activity))
            this.activity = activity;
        const section = this.route.snapshot.queryParamMap.get('section');
        if (section && Object.prototype.hasOwnProperty.call(sectionTitles, section))
            this.section = section as WorkspaceSection;
        this.invitationCode = this.route.snapshot.queryParamMap.get('code') || '';
        this.registerEmployee = this.route.snapshot.queryParamMap.get('mode') === 'join';
        if (this.api.session()) {
            await this.load();
            if (this.context && this.section === 'wallet')
                await this.loadWallet();
            if (this.context && (this.section === 'planning' || this.section === 'services'))
                await this.loadWorkspaceData();
        }
    }
    ngOnDestroy() { this.active = false; this.loadVersion++; this.dataVersion++; }
    private describe(e: any): string { return e?.error?.message || e?.message || 'Impossible de terminer cette action. Actualisez et réessayez.'; }
    async run(operation: () => Promise<void>) {
        if (this.busy)
            return;
        this.busy = true;
        this.error = '';
        this.message = '';
        try {
            await operation();
        }
        catch (e) {
            this.error = this.describe(e);
        }
        finally {
            this.busy = false;
        }
    }
    async load() {
        const version = ++this.loadVersion;
        this.loading = true;
        this.canSetup = false;
        try {
            const c = await firstValueFrom(this.api.me());
            const b = await firstValueFrom(this.api.request<TeamBooking[]>('GET', '/bookings'));
            const requests = c.director ? await firstValueFrom(this.api.request<JoinRequestView[]>('GET', '/join-requests')) : [];
            if (!this.active || version !== this.loadVersion)
                return;
            this.context = c;
            this.bookings = b;
            this.joinRequests = requests;
            if (c.director) { this.clearPersonalBookings(); this.clearHomeOrders(); }
            else { void this.loadPersonalBookings(); void this.loadHomeOrders(); }
            if (c.director && this.section === 'centre') await this.loadProfile();
            if (!sectionsFor(c).includes(this.section))
                this.section = 'overview';
            this.alignRoute(c);
            if (!c.director && !this.selected)
                this.selected = c.members.find(m => m.id === c.myMemberId) || null;
            const valid = new Set(c.members.filter(m => m.active).map(m => m.id));
            for (const id of Object.keys(this.memberData))
                if (!valid.has(Number(id)))
                    delete this.memberData[Number(id)];
            if (this.selected)
                this.selected = c.members.find(m => m.id === this.selected?.id) || null;
        }
        catch (e: any) {
            if (!this.active || version !== this.loadVersion)
                return;
            if (e.status === 404 && !this.api.session()?.hasTeam) {
                this.context = null;
                this.bookings = [];
                try {
                    this.myJoinRequest = await firstValueFrom(this.api.joinStatus());
                    if (this.active && version === this.loadVersion) this.canSetup = this.myJoinRequest?.status !== 'PENDING';
                } catch (statusError) { this.error = this.describe(statusError); }
            }
            else {
                this.error = e.status === 404 ? 'Votre espace établissement est indisponible. Reconnectez-vous ou contactez le directeur.' : this.describe(e);
            }
        }
        finally {
            if (version === this.loadVersion)
                this.loading = false;
        }
    }
    async login() { await this.run(async () => { await firstValueFrom(this.accountAuth.login({ email: this.email.trim().toLowerCase(), password: this.password })); this.password = ''; await this.load(); }); }
    logout() { this.clearPersonalBookings(); this.clearHomeOrders(); this.accountAuth.logout(); this.api.clear(); this.context = null; this.selected = null; this.bookings = []; this.memberData = {}; this.createdCode = ''; this.loadVersion++; this.dataVersion++; void this.router.navigate(['/login']); }
    async register() {
        await this.run(async () => {
            if (this.password !== this.confirmPassword)
                throw new Error('Les mots de passe ne correspondent pas.');
            await firstValueFrom(this.api.registerInvite({ name: this.name.trim(), email: this.email.trim().toLowerCase(), phone: this.phone.trim(), password: this.password, code: this.invitationCode.replace(/\s/g,'').trim() }));
            this.registerEmployee = false;
            try {
                await firstValueFrom(this.accountAuth.login({ email: this.email.trim().toLowerCase(), password: this.password }));
            }
            catch {
                this.password = '';
                this.confirmPassword = '';
                throw new Error('Votre compte a été créé et votre demande envoyée au directeur. Reconnectez-vous avec vos identifiants ; ne recréez pas le compte.');
            }
            this.password = '';
            this.confirmPassword = '';
            await this.load();
        });
    }
    /*
     * Conversion indépendant → centre : confirmation explicite obligatoire, un seul POST par clic (garde busy de run()).
     * Aucune relance automatique : un résultat incertain est d'abord vérifié par GET /team/me.
     * Réussite : cache de classification invalidé puis navigation ; la garde vérifie DIRECTOR avant affichage.
     */
    async create() {
        if (!this.confirmConversion || this.busy)
            return;
        this.createError = '';
        await this.run(async () => {
            try {
                await firstValueFrom(this.api.createEstablishment(this.establishmentName.trim(), this.activity));
            }
            catch (e: any) {
                await this.handleCreateFailure(e);
                return;
            }
            await this.openCentre();
        });
        if (this.createError)
            this.revealCreateError();
    }
    /** Même mécanisme que la fiche publique : focus sans saut puis défilement, sans animation si réduction demandée. */
    private revealCreateError(): void {
        requestAnimationFrame(() => {
            if (!this.active) return;
            const element = this.createErrorElement?.nativeElement;
            element?.focus({ preventScroll: true });
            const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
            element?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
        });
    }
    private async handleCreateFailure(e: any): Promise<void> {
        const status = e instanceof HttpErrorResponse ? e.status : null;
        if (status === 401 || !this.api.session()) {
            await this.reconnect();
            return;
        }
        if (status === 409) {
            const message = this.describe(e);
            // Un essai précédent a pu créer le centre : vérifier l'état avant d'afficher le refus.
            if (/déjà associé/i.test(message))
                await this.verifyCreated(message, message);
            else
                this.createError = message;
            return;
        }
        if (status === 0 || (status !== null && status >= 500) || e?.name === 'TimeoutError') {
            await this.verifyCreated('La création du centre n\'a pas pu être confirmée. Aucun centre n\'a été trouvé : vous pouvez réessayer.', 'Le résultat n\'a pas pu être vérifié. Réessayez dans un instant.');
            return;
        }
        this.createError = this.describe(e);
    }
    /** Vérifie si le centre existe (GET /team/me) sans jamais renvoyer de POST. */
    private async verifyCreated(notFound: string, unverified: string): Promise<void> {
        try {
            const context = await firstValueFrom(this.api.me());
            if (context?.director === true) {
                await this.openCentre();
                return;
            }
            this.createError = unverified;
        }
        catch (e: any) {
            if (e?.status === 401 || !this.api.session()) {
                await this.reconnect();
                return;
            }
            if (e?.status === 404) {
                // Nouvelle tentative possible, uniquement manuelle et après une nouvelle confirmation.
                this.confirmConversion = false;
                this.createError = notFound;
                return;
            }
            this.createError = unverified;
        }
    }
    private async openCentre(): Promise<void> {
        this.access.invalidate();
        await this.router.navigateByUrl('/establishment/dashboard', { replaceUrl: true });
    }
    /*
     * Session équipe absente ou expirée : déconnexion locale complète (comme logout()), sinon guestGuard
     * renverrait l'indépendant encore connecté vers /barber/dashboard sans afficher la connexion.
     */
    async reconnect(): Promise<void> {
        this.accountAuth.logout();
        this.api.clear();
        this.context = null; this.selected = null; this.bookings = []; this.memberData = {}; this.createdCode = ''; this.loadVersion++; this.dataVersion++;
        await this.router.navigate(['/login'], { queryParams: { redirect: '/establishment/setup' } });
    }
    async claim() { if (this.busy) return; this.claimError = ''; await this.run(async () => {
        // Refus (ex. 409 opérations personnelles ouvertes) : message du serveur affiché sous le bouton d'envoi.
        try { await firstValueFrom(this.api.claim(this.invitationCode.replace(/\s/g,'').trim())); }
        catch (e) { this.claimError = this.describe(e); return; }
        this.invitationCode = ''; await this.load(); this.message = 'Demande envoyée. Le directeur doit consulter votre profil et accepter le rattachement.'; }); }
    async savePermissions(m: TeamMember) {
        await this.run(async () => {
            try {
                await firstValueFrom(this.api.request('PUT', `/members/${m.id}/permissions`, { manageSchedule: m.manageSchedule, manageBookings: m.manageBookings, manageServices: m.manageServices, version: m.version }));
            }
            finally {
                await this.load();
            }
        });
    }
    async remove(m: TeamMember) { await this.run(async () => { await firstValueFrom(this.api.request('DELETE', `/members/${m.id}`)); this.selected = null; await this.load(); }); }
    async choose(m: TeamMember) {
        if (this.busy)
            return;
        await this.run(async () => { this.weekRows = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'].map((name, index) => ({ name, dayOfWeek: index + 1, active: index < 5, startTime: '09:00', endTime: '18:00', breakStart: '12:00', breakEnd: '13:00' })); this.selected = m; this.slots = []; this.services = []; this.createdCode = ''; this.inviteEmail = ''; await this.loadMember(); });
    }
    private async loadMember() {
        if (!this.selected)
            return;
        const id = this.selected.id;
        const [s, i] = await Promise.all([firstValueFrom(this.api.request<TeamSlot[]>('GET', `/members/${id}/slots`)), firstValueFrom(this.api.request<TeamItem[]>('GET', `/members/${id}/services`))]);
        if (this.active && this.selected?.id === id) {
            this.slots = s;
            this.services = i;
            this.memberData[id] = { slots: s, services: i };
            const schedule = await firstValueFrom(this.api.request<{
                dayOfWeek: number;
                active: boolean;
                startTime: string;
                endTime: string;
                breakStart: string | null;
                breakEnd: string | null;
            }[]>('GET', `/members/${id}/schedule`));
            if (this.active && this.selected?.id === id)
                this.weekRows = this.weekRows.map(day => { const saved = schedule.find(s => s.dayOfWeek === day.dayOfWeek); return saved ? { ...day, ...saved, breakStart: saved.breakStart?.slice(0, 5) || '', breakEnd: saved.breakEnd?.slice(0, 5) || '', startTime: saved.startTime?.slice(0, 5) || '09:00', endTime: saved.endTime?.slice(0, 5) || '18:00' } : { ...day }; });
        }
    }
    can(permission: 'manageSchedule' | 'manageBookings' | 'manageServices', m: TeamMember | null = this.selected) {
        if (!m?.active || !this.context) return false;
        if (permission === 'manageSchedule') return m.linked && (this.context.director ? m.barberId === this.api.session()?.userId : m.id === this.context.myMemberId);
        return this.context.director || m[permission];
    }
    async addSlot() {
        if (!this.selected)
            return;
        await this.run(async () => {
            const start = new Date(this.slotStart);
            if (!Number.isFinite(start.getTime()))
                throw new Error('Choisissez une date et une heure.');
            const end = new Date(start.getTime() + 3600000);
            const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
            await firstValueFrom(this.api.request('POST', `/members/${this.selected!.id}/slots`, { startTime: local(start), endTime: local(end) }));
            this.slotStart = '';
            await this.loadMember();
        });
    }
    async deleteSlot(s: TeamSlot) {
        if (!this.selected)
            return;
        await this.run(async () => { await firstValueFrom(this.api.request('DELETE', `/members/${this.selected!.id}/slots/${s.id}`)); await this.loadMember(); });
    }
    async addService() {
        if (!this.selected)
            return;
        await this.run(async () => { await firstValueFrom(this.api.request('POST', `/members/${this.selected!.id}/services`, { name: this.serviceName.trim(), price: this.servicePrice })); this.serviceName = ''; this.servicePrice = null; await this.loadMember(); });
    }
    async saveService(item: TeamItem) {
        if (!this.selected)
            return;
        await this.run(async () => {
            await firstValueFrom(this.api.request('PUT', `/members/${this.selected!.id}/services/${item.id}`, { name: item.name.trim(), price: item.price }));
            await this.loadMember();
        });
    }
    async deleteService(item: TeamItem) {
        if (!this.selected)
            return;
        await this.run(async () => {
            await firstValueFrom(this.api.request('DELETE', `/members/${this.selected!.id}/services/${item.id}`));
            await this.loadMember();
        });
    }
    canHandle(b: TeamBooking) { return this.can('manageBookings', this.context?.members.find(m => m.id === b.memberId) || null); }
    async bookingAction(b: TeamBooking, action: string) {
        await this.run(async () => {
            await firstValueFrom(this.api.request('POST', `/members/${b.memberId}/bookings/${b.id}/${action}`, {}));
            await this.load();
            if (this.selected)
                await this.loadMember();
        });
    }
    private alignRoute(context: TeamContext): void {
        const destination = workspaceHome(context);
        if (this.router.url.split('?')[0] !== destination) {
            void this.router.navigate([destination], { replaceUrl: true, queryParams: { section: this.section } });
        }
    }
    activityName(activity: string) { return ({ COIFFURE: 'Coiffure / Barber', ESTHETIQUE: 'Esthétique', ONGLERIE: 'Onglerie', SPA: 'Spa', MULTI: 'Centre multi-activités' } as Record<string, string>)[activity] || activity; }
    get linkedEmployees() { return this.activeMembers.filter(m => m.linked && m.barberId !== this.api.session()?.userId).length; }
    get navigation() { return this.context ? sectionsFor(this.context) : []; }
    get activeMembers() { return this.context?.members.filter(m => m.active && m.linked) || []; }
    get metrics() { return daySummary(this.bookings, this.today); }
    get todayBookings() { return filterAppointments(this.bookings, '', this.today).filter(b => isActive(b.status) || b.status === 'COMPLETED'); }
    get requests() { return filterAppointments(this.bookings, '', '', 0, 'PENDING'); }
    get filteredBookings() { return filterAppointments(this.bookings, this.search, this.bookingDay, Number(this.bookingMemberFilter), this.statusFilter); }
    get hasBookingFilters() { return Boolean(this.search.trim() || this.bookingDay || this.bookingMemberFilter || this.statusFilter); }
    resetBookingFilters() { this.search='';this.bookingDay='';this.bookingMemberFilter=0;this.statusFilter=''; }
    bookingServices(booking: TeamBooking) { return booking.services?.length ? booking.services.join(', ') : 'Prestation non renseignée'; }
    get planningMembers() { return this.activeMembers.filter(m => !Number(this.memberFilter) || m.id === Number(this.memberFilter)); }
    get catalogue() {
        return this.activeMembers.reduce((rows, m) => rows.concat((this.memberData[m.id]?.services || []).map(item => ({ member: m, item }))), [] as {
            member: TeamMember;
            item: TeamItem;
        }[]);
    }
    daySlots(member: TeamMember) { return (this.memberData[member.id]?.slots || []).filter(s => s.startTime.slice(0, 10) === this.day); }
    slotClient(member: TeamMember, slot: TeamSlot) { return this.bookings.find(b => b.memberId === member.id && b.startTime.slice(0, 16) === slot.startTime.slice(0, 16) && isActive(b.status))?.client || 'Réservé'; }
    label(status: string) { return statusTitles[status] || status; }
    initials(name: string) { return name.trim().split(/\s+/).slice(0, 2).map(part => part.charAt(0)).join('').toUpperCase(); }
    async setSection(section: WorkspaceSection) {
        if (!this.context || !sectionsFor(this.context).includes(section) || this.busy)
            return;
        this.section = section;
        if (section === 'bookings') this.resetBookingFilters();
        this.mobileMore = false;
        this.closeMember();
        this.error = '';
        void this.router.navigate([], { relativeTo: this.route, replaceUrl: true, queryParams: { section }, queryParamsHandling: 'merge' });
        if (section === 'centre') await this.loadProfile();
        if (section === 'wallet')
            await this.loadWallet();
        if (section === 'planning' || section === 'services')
            await this.loadWorkspaceData();
    }
    async editMember(member: TeamMember, section: WorkspaceSection) { await this.setSection(section); await this.choose(member); }
    async loadWorkspaceData() {
        if (!this.context || this.busy || this.dataState === 'loading')
            return;
        const version = ++this.dataVersion;
        this.dataState = 'loading';
        const members = this.activeMembers.slice();
        let index = 0;
        try {
            const worker = async () => {
                while (index < members.length) {
                    const member = members[index++];
                    const [slots, services] = await Promise.all([firstValueFrom(this.api.request<TeamSlot[]>('GET', `/members/${member.id}/slots`)), firstValueFrom(this.api.request<TeamItem[]>('GET', `/members/${member.id}/services`))]);
                    if (!this.active || version !== this.dataVersion)
                        return;
                    this.memberData[member.id] = { slots, services };
                }
            };
            await Promise.all(Array.from({ length: Math.min(3, members.length) }, () => worker()));
            if (this.active && version === this.dataVersion)
                this.dataState = 'ready';
        }
        catch (e) {
            if (this.active && version === this.dataVersion) {
                this.dataState = 'error';
                this.error = this.describe(e);
            }
        }
    }
    async refresh() {
        if (this.busy || this.loading)
            return;
        this.error = '';
        await this.load();
        if (this.section === 'planning' || this.section === 'services')
            await this.loadWorkspaceData();
    }
    closeMember() {
        if (this.busy)
            return;
        this.selected = null;
        this.slots = [];
        this.services = [];
        this.createdCode = '';
    }
    async copyInvitation() { try {
        await navigator.clipboard.writeText(this.createdCode);
        this.message = 'Code copié. Transmettez-le au professionnel concerné.';
    }
    catch {
        this.message = 'Sélectionnez le code affiché pour le copier.';
    } }
    copyMonday() { const monday = this.weekRows[0]; this.weekRows = this.weekRows.map(day => day.active ? { ...day, startTime: monday.startTime, endTime: monday.endTime, breakStart: monday.breakStart, breakEnd: monday.breakEnd } : day); }
    async saveWeek() { if (!this.selected)
        return; await this.run(async () => { const result = await firstValueFrom(this.api.request<{
        created: number;
        keptBooked: number;
        retired: number;
    }>('PUT', `/members/${this.selected!.id}/schedule`, { weeks: Number(this.weeks), days: this.weekRows.map(day => ({ dayOfWeek: day.dayOfWeek, active: day.active, startTime: day.startTime || null, endTime: day.endTime || null, breakStart: day.breakStart || null, breakEnd: day.breakEnd || null })) })); await this.loadMember(); this.message = `Planning enregistré : ${result.created} créneaux publiés, ${result.keptBooked} rendez-vous réservés conservés.`; }); }
    async reviewRequest(request: JoinRequestView) { if (!this.busy) this.decideError = ''; await this.run(async () => { this.applicant = await firstValueFrom(this.api.request<ApplicantProfile>('GET', `/join-requests/${request.id}`)); }); }
    async decideRequest(approve: boolean) { if (!this.applicant)
        return; if (this.busy) return; this.decideError = ''; await this.run(async () => {
        // Refus (ex. 409 : le candidat a encore des opérations personnelles) : message du serveur sous les boutons de décision.
        try { await firstValueFrom(this.api.request('POST', `/join-requests/${this.applicant!.request.id}/${approve ? 'approve' : 'reject'}`, {})); }
        catch (e) { this.decideError = this.describe(e); return; }
        this.applicant = null; await this.load(); this.message = approve ? 'Professionnel accepté. Vous pouvez maintenant gérer ses permissions et son planning.' : 'Demande refusée.'; }); }
    async cancelMyRequest() { await this.run(async () => { await firstValueFrom(this.api.request('POST', '/join-requests/me/cancel', {})); await this.load(); }); }
    async loadWallet() { if (!this.context?.director)
        return; try {
        this.wallet = await firstValueFrom(this.api.request<CentreWallet>('GET', '/wallet'));
    }
    catch (e) {
        this.error = this.describe(e);
    } }

    mobileMore = false;
    profile: CentreProfile | null = null;
    photoCaption = '';
    get mobileTabs() { return this.navigation.filter(s => ['overview','bookings','planning','team','services'].includes(s)).slice(0,4); }
    get extraTabs() { return this.navigation.filter(s => !this.mobileTabs.includes(s)); }
    get legacyMembers() { return this.context?.members.filter(m => m.active && !m.linked) || []; }
    async generateCentreCode() { await this.run(async () => {
        const result = await firstValueFrom(this.api.request<{code:string;expiresAt:string}>('POST','/centre-invitation',{}));
        this.createdCode=result.code;this.invitationExpiry=result.expiresAt;
        this.message='Code généré. Transmettez-le à vos professionnels : chaque demande attendra votre validation.';
    }); }
    async loadProfile() { if (!this.context?.director) return;
        try { this.profile=await firstValueFrom(this.api.request<CentreProfile>('GET','/centre-profile')); }
        catch(e) { this.error=this.describe(e); }
    }
    async saveProfile() { if (!this.profile) return;await this.run(async () => {
        const {photos,profilePhotoUrl,...input}=this.profile!;
        this.profile=await firstValueFrom(this.api.request<CentreProfile>('PUT','/centre-profile',input));
        await this.load();this.message='Le profil du centre a été enregistré.';
    }); }
    mediaUrl(path:string) { return this.api.mediaUrl(path); }
    async locateCentre() { await this.run(async () => {
        if(!navigator.geolocation)throw new Error('La géolocalisation est indisponible. Saisissez les coordonnées manuellement.');
        const position=await new Promise<GeolocationPosition>((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{timeout:15000,maximumAge:0,enableHighAccuracy:true}));
        if(this.profile){this.profile.latitude=Number(position.coords.latitude.toFixed(6));this.profile.longitude=Number(position.coords.longitude.toFixed(6));}
        this.message='Position renseignée. Vérifiez qu’il s’agit bien du centre, puis enregistrez le profil.';
    }); }
    async uploadPhoto(event:Event,kind: 'GALLERY'|'PROFILE'='GALLERY') {const input=event.target as HTMLInputElement;const file=input.files?.[0];if(!file)return;
        await this.run(async()=>{
            if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>8*1024*1024)throw new Error('Choisissez une photo JPEG, PNG ou WebP de moins de 8 Mo.');
            const bitmap=await createImageBitmap(file);try{
                const ratio=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
                const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*ratio));canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
                const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Impossible de préparer cette photo.');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
                const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Impossible de préparer cette photo.')),'image/jpeg',0.75));
                if(blob.size>750000)throw new Error('Cette photo reste trop lourde. Choisissez une photo plus petite.');
                const form=new FormData();form.append('file',blob,'centre.jpg');form.append('caption',this.photoCaption.trim());if(kind==='PROFILE')form.append('version',String(this.profile!.version));
                const result=await firstValueFrom(this.api.request<CentreProfile>('POST',kind==='PROFILE'?'/centre-profile/avatar':'/centre-profile/photos',form));this.profile={...this.profile!,photos:result.photos,profilePhotoUrl:result.profilePhotoUrl,version:result.version};this.photoCaption='';this.message=kind==='PROFILE'?'Photo de profil enregistrée.':'Photo ajoutée à la galerie du centre.';
            }finally{bitmap.close();}
        });input.value='';
    }
    async removeAvatar(){await this.run(async()=>{const result=await firstValueFrom(this.api.request<CentreProfile>('DELETE','/centre-profile/avatar?version='+this.profile!.version));this.profile={...this.profile!,photos:result.photos,profilePhotoUrl:result.profilePhotoUrl,version:result.version};this.message='Photo de profil retirée.';});}
    async removePhoto(id:number){await this.run(async()=>{const result=await firstValueFrom(this.api.request<CentreProfile>('DELETE',`/centre-profile/photos/${id}`));this.profile={...this.profile!,photos:result.photos,profilePhotoUrl:result.profilePhotoUrl,version:result.version};this.message='Photo retirée.';});}

    get pending() { return this.bookings.filter(b => b.status === 'PENDING').length; }

    /** Réservations personnelles encore à clôturer : seuls PENDING et CONFIRMED sont retenus. */
    get openPersonalBookings() { return this.personalBookings.filter(b => b.status === 'PENDING' || b.status === 'CONFIRMED'); }
    /** Section réservée à l'employé, visible s'il reste une réservation à traiter, après un échec de chargement ou pour la confirmation de la dernière action. */
    get showPersonalBookings() { return !!this.context && this.context.director === false && (this.personalState === 'error' || this.openPersonalBookings.length > 0 || !!this.personalMessage); }
    personalServices(b: ProfessionalBooking) { return b.services?.length ? b.services.map(s => s.name).join(', ') : this.lang.t().personalNoService; }
    personalClient(b: ProfessionalBooking) { return b.client?.name || this.lang.t().deletedClient; }
    personalStatus(b: ProfessionalBooking) { return b.status === 'PENDING' ? this.lang.t().personalStatusPending : this.lang.t().personalStatusConfirmed; }
    private clearPersonalBookings(): void {
        this.personalVersion++;
        this.personalBookings = []; this.personalState = 'idle'; this.personalError = ''; this.personalMessage = ''; this.personalErrors = {};
    }
    /** Chargement en arrière-plan : un échec reste dans la section, le reste du tableau de bord demeure utilisable. */
    async loadPersonalBookings(): Promise<void> {
        const accountId = this.accountSession.userId();
        if (!this.context || this.context.director !== false || !accountId) { this.clearPersonalBookings(); return; }
        const version = ++this.personalVersion;
        this.personalState = 'loading';
        const used = this.bookingAuth.capture();
        try {
            const list = await firstValueFrom(this.bookingApi.getBarberBookings(accountId));
            if (!this.active || version !== this.personalVersion) return;
            this.personalBookings = Array.isArray(list) ? list : [];
            this.personalError = '';
            this.personalState = 'ready';
        }
        catch (e) {
            if (!this.active || version !== this.personalVersion) return;
            // 401 : une seule déconnexion, ignorée si la session a déjà changé (« stale ») ; aucune relance automatique.
            const auth = this.bookingAuth.handle(e, used, PERSONAL_RETURN);
            this.personalBookings = [];
            this.personalError = auth.kind === 'expired' || auth.kind === 'forbidden' ? auth.message : this.lang.t().personalLoadFailed;
            this.personalState = 'error';
        }
    }
    async personalAction(b: ProfessionalBooking, action: PersonalAction): Promise<void> {
        if (this.personalBusyId !== null) return;
        if (action === 'reject' ? b.status !== 'PENDING' : b.status !== 'CONFIRMED') return;
        const accountId = this.accountSession.userId();
        if (!accountId) return;
        this.personalBusyId = b.id;
        this.personalMessage = '';
        const errors = { ...this.personalErrors };
        delete errors[b.id];
        this.personalErrors = errors;
        const used = this.bookingAuth.capture();
        try {
            const request = action === 'reject' ? this.bookingApi.rejectBooking(b.id)
                : action === 'cancel' ? this.bookingApi.cancelBookingByBarber(b.id, accountId)
                : this.bookingApi.completeBookingByBarber(b.id, { barberId: accountId });
            const updated = await firstValueFrom(request);
            if (!this.active) return;
            const done = ({ reject: 'REJECTED', complete: 'COMPLETED', cancel: 'CANCELLED' } as const)[action];
            this.personalBookings = this.personalBookings.map(item => item.id !== b.id ? item : updated?.id === b.id && updated.status ? updated : { ...item, status: done });
            const t = this.lang.t();
            this.personalMessage = action === 'reject' ? t.personalRejected : action === 'cancel' ? t.personalCancelled : t.personalCompleted;
        }
        catch (e) {
            if (!this.active) return;
            const auth = this.bookingAuth.handle(e, used, PERSONAL_RETURN);
            if (auth.kind === 'stale') return;
            this.personalErrors = { ...this.personalErrors, [b.id]: auth.kind === 'other' ? this.personalFailure(e) : auth.message };
        }
        finally {
            if (this.personalBusyId === b.id) this.personalBusyId = null;
        }
    }
    /** 404 : message fixe ; 400 et 409 : message du serveur (règles d'annulation, rattachement) ; sinon message générique. */
    private personalFailure(e: unknown): string {
        const status = (e as { status?: number } | null)?.status;
        const reason = (e as { error?: { message?: unknown } } | null)?.error?.message;
        if (status === 404) return this.lang.t().personalNotFound;
        if ((status === 400 || status === 409) && typeof reason === 'string' && reason.trim()) return reason;
        return this.lang.t().personalActionFailed;
    }
    /** Commandes à domicile encore à clôturer : seules CONFIRMED et IN_PROGRESS sont retenues. */
    get openHomeOrders() { return this.homeOrders.filter(o => o.status === 'CONFIRMED' || o.status === 'IN_PROGRESS'); }
    get showHomeOrders() { return !!this.context && this.context.director === false && (this.homeState === 'error' || this.homeState === 'reconnect' || this.openHomeOrders.length > 0 || this.homeTruncated || !!this.homeMessage); }
    homeStatus(o: AssignedHomeOrder) { return o.status === 'IN_PROGRESS' ? this.lang.t().homeOrderStatusInProgress : this.lang.t().homeOrderStatusConfirmed; }
    homeTime(o: AssignedHomeOrder): string {
        if (!o.requestedStartAt) return this.lang.t().homeOrderAsap;
        const date = new Date(o.requestedStartAt);
        if (Number.isNaN(date.getTime())) return this.lang.t().homeOrderAsap;
        return new Intl.DateTimeFormat('fr-MA', { timeZone: 'Africa/Casablanca', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
    }
    private clearHomeOrders(): void {
        this.homeVersion++;
        this.homeOrders = []; this.homeState = 'idle'; this.homeError = ''; this.homeMessage = ''; this.homeErrors = {}; this.homeCancelId = null; this.homeTruncated = false;
    }
    private homeReconnect(): void {
        this.homeOrders = []; this.homeState = 'reconnect'; this.homeError = ''; this.homeCancelId = null; this.homeTruncated = false;
    }
    /** Sans jeton domicile valide : message de reconnexion, aucun appel. Un 401 efface le jeton (PrivateHomeService) : aucune relance. */
    async loadHomeOrders(): Promise<void> {
        if (!this.context || this.context.director !== false) { this.clearHomeOrders(); return; }
        const version = ++this.homeVersion;
        if (!this.privateHome.ready()) { this.homeReconnect(); return; }
        this.homeState = 'loading';
        try {
            // Liste triée par date de création, tous statuts confondus : lecture page par page (10 pages au plus).
            const all: AssignedHomeOrder[] = [];
            let pageNo = 0;
            let truncated = false;
            for (;;) {
                const page = await firstValueFrom(this.privateHome.myHomeOrders(pageNo));
                if (!this.active || version !== this.homeVersion) return;
                if (Array.isArray(page?.content)) all.push(...page.content);
                const total = Number(page?.totalPages) || 0;
                const current = Number.isInteger(page?.number) ? Number(page.number) : pageNo;
                if (current + 1 >= total) break;
                if (pageNo + 1 >= HOME_MAX_PAGES) { truncated = true; break; }
                pageNo++;
            }
            this.homeOrders = all;
            this.homeTruncated = truncated;
            this.homeError = '';
            this.homeState = 'ready';
        }
        catch (e) {
            if (!this.active || version !== this.homeVersion) return;
            if ((e as { status?: number } | null)?.status === 401 || !this.privateHome.ready()) { this.homeReconnect(); return; }
            this.homeOrders = [];
            this.homeError = this.lang.t().homeOrdersLoadFailed;
            this.homeState = 'error';
        }
    }
    /** Annuler demande une confirmation explicite avant l'appel. */
    askHomeCancel(o: AssignedHomeOrder): void { if (this.homeBusyId === null && o.status === 'CONFIRMED') this.homeCancelId = o.id; }
    keepHomeOrder(): void { this.homeCancelId = null; }
    async homeAction(o: AssignedHomeOrder, action: HomeOrderAction): Promise<void> {
        if (this.homeBusyId !== null) return;
        if (action === 'complete' ? o.status !== 'IN_PROGRESS' : o.status !== 'CONFIRMED') return;
        if (action === 'cancel' && this.homeCancelId !== o.id) return;
        const errors = { ...this.homeErrors };
        delete errors[o.id];
        this.homeErrors = errors;
        this.homeMessage = '';
        if (!this.privateHome.ready()) { this.homeErrors = { ...this.homeErrors, [o.id]: this.lang.t().homeOrdersReconnect }; return; }
        this.homeBusyId = o.id;
        try {
            const request = action === 'start' ? this.privateHome.startHomeOrder(o.id)
                : action === 'complete' ? this.privateHome.completeHomeOrder(o.id)
                : this.privateHome.cancelHomeOrder(o.id);
            await firstValueFrom(request, { defaultValue: undefined });
            if (!this.active) return;
            const t = this.lang.t();
            this.homeCancelId = null;
            this.homeMessage = action === 'start' ? t.homeOrderStarted : action === 'complete' ? t.homeOrderCompleted : t.homeOrderCancelled;
            // Le bouton reste désactivé jusqu'à la fin du rechargement : aucun second envoi sur l'ancien statut.
            await this.loadHomeOrders();
        }
        catch (e) {
            if (!this.active) return;
            if ((e as { status?: number } | null)?.status === 401 || !this.privateHome.ready()) { this.homeVersion++; this.homeReconnect(); return; }
            this.homeErrors = { ...this.homeErrors, [o.id]: this.homeFailure(e) };
        }
        finally {
            if (this.homeBusyId === o.id) this.homeBusyId = null;
        }
    }
    /** 400/403/404/409 : message du serveur s'il existe ; sinon message générique. */
    private homeFailure(e: unknown): string {
        const status = (e as { status?: number } | null)?.status;
        const reason = (e as { error?: { message?: unknown } } | null)?.error?.message;
        if ([400, 403, 404, 409].includes(status ?? 0) && typeof reason === 'string' && reason.trim()) return reason;
        if (status === 404) return this.lang.t().homeOrderNotFound;
        return this.lang.t().homeOrderActionFailed;
    }
}
