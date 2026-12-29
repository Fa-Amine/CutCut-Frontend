import { Component, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { ChatPartner, ChatService } from '../../../core/services/chat.service';
import { SessionService } from '../../../core/services/session.service';
import { LanguageService } from '../../../core/services/language.service';
import { WebSocketService } from '../../../core/services/websocket.service';
import { TeamService } from '../../../core/services/team.service';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  selector: 'app-barber-messages',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './barber-messages.component.html',
  styleUrl: './barber-messages.component.css'
})
export class BarberMessagesComponent {
  private chatService = inject(ChatService);
  private wsService = inject(WebSocketService);
  private team = inject(TeamService);
  private auth = inject(AuthService);
  private router = inject(Router);
  sessionService = inject(SessionService);
  langService = inject(LanguageService);

  partners = signal<ChatPartner[]>([]);
  isLoading = signal(true);
  sessionRequired = signal(false);
  loadError = signal('');
  private sub: Subscription | null = null;

  constructor() {
    // Identité = session équipe vérifiée ; un changement de compte efface la liste puis recharge.
    effect(() => {
      const key = this.wsService.sessionKey();
      untracked(() => this.loadPartners(key));
    });
    inject(DestroyRef).onDestroy(() => this.sub?.unsubscribe());
  }

  loadPartners(key = this.wsService.sessionKey()) {
    this.sub?.unsubscribe();
    this.partners.set([]);
    this.loadError.set('');
    const me = this.wsService.userId();
    if (!key || me == null) {
      this.isLoading.set(false);
      this.sessionRequired.set(true);
      return;
    }
    this.sessionRequired.set(false);
    this.isLoading.set(true);
    this.sub = this.chatService.getPartners(me).subscribe({
      next: (partners) => {
        if (this.wsService.sessionKey() !== key) return;
        this.partners.set((Array.isArray(partners) ? partners : [])
          .filter(p => Number.isSafeInteger(p?.id))
          .map(p => ({ id: p.id, name: p.name || 'Utilisateur', photoUrl: typeof p.photoUrl === 'string' && p.photoUrl ? p.photoUrl : null })));
        this.isLoading.set(false);
      },
      error: (err: HttpErrorResponse) => {
        if (this.wsService.sessionKey() !== key) return;
        this.isLoading.set(false);
        if (err?.status === 401) {
          this.team.clear();
          this.sessionRequired.set(true);
          return;
        }
        this.loadError.set('Impossible de charger vos conversations. Vérifiez votre connexion.');
      }
    });
  }

  reconnect() {
    this.auth.logout();
    this.wsService.disconnect();
    this.router.navigate(['/login']);
  }

  getInitials(name: string): string {
    return (name || '').split(' ').filter(Boolean).slice(0, 2)
      .map(p => p[0]?.toUpperCase() ?? '').join('') || '?';
  }
}
