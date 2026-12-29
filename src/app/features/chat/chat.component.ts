import { Component, DestroyRef, ElementRef, ViewChild, effect, inject, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { CHAT_MAX_LENGTH, ChatMessage, ChatService, isChatMessage } from '../../core/services/chat.service';
import { SessionService } from '../../core/services/session.service';
import { WebSocketService } from '../../core/services/websocket.service';
import { LanguageService } from '../../core/services/language.service';
import { TeamService } from '../../core/services/team.service';
import { AuthService } from '../../core/services/auth.service';

const SESSION_EXPIRED = 'Session absente ou expirée : reconnectez-vous pour accéder à vos messages.';

/** Erreurs transitoires (réseau, limitation, serveur) : rechargement manuel possible. */
function isRetryable(status: number | undefined): boolean {
  return status === 0 || status === 429 || (typeof status === 'number' && status >= 500);
}

@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './chat.component.html',
  styleUrl: './chat.component.css'
})
export class ChatComponent {
  @ViewChild('messagesContainer') messagesContainer?: ElementRef<HTMLElement>;

  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private chatService = inject(ChatService);
  private team = inject(TeamService);
  private auth = inject(AuthService);
  sessionService = inject(SessionService);
  langService = inject(LanguageService);
  wsService = inject(WebSocketService);

  readonly maxLength = CHAT_MAX_LENGTH;
  messages = signal<ChatMessage[]>([]);
  newMessage = signal('');
  isLoading = signal(false);
  isSending = signal(false);
  partnerName = signal('');
  partnerId = signal<number>(0);
  sessionRequired = signal(false);
  loadError = signal('');
  /** Vrai si l'erreur de chargement est transitoire (bouton « Réessayer », reconnexion relancée). */
  loadErrorRetryable = signal(false);
  /** Conversation chargée au moins une fois dans le contexte courant (identité et interlocuteur connus). */
  loadedOnce = signal(false);
  sendError = signal('');

  /** Contexte affiché (`clé de session#interlocuteur`) : tout changement efface l'écran. */
  private context = '';
  private lastEpoch = -1;
  private buffer: ChatMessage[] = [];
  private loadSub: Subscription | null = null;
  private sendSub: Subscription | null = null;
  private partnersSub: Subscription | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);
    this.route.paramMap.pipe(takeUntilDestroyed(destroyRef))
      .subscribe(params => this.partnerId.set(Number(params.get('id'))));
    this.wsService.chatMessages$.pipe(takeUntilDestroyed(destroyRef))
      .subscribe(message => this.onRealtime(message));
    effect(() => {
      const key = this.wsService.sessionKey();
      const partner = this.partnerId();
      const epoch = this.wsService.connectionEpoch();
      untracked(() => this.sync(key, partner, epoch));
    });
    destroyRef.onDestroy(() => this.cancelAll());
  }

  private sync(key: string, partner: number, epoch: number) {
    const context = `${key}#${partner}`;
    if (context !== this.context) {
      this.context = context;
      this.resetView();
      if (!key || this.wsService.userId() == null) {
        this.sessionRequired.set(true);
        return;
      }
      this.sessionRequired.set(false);
      if (!Number.isSafeInteger(partner) || partner <= 0 || partner === this.wsService.userId()) {
        this.loadError.set('Conversation introuvable.');
        return;
      }
      this.lastEpoch = epoch;
      this.load(true);
      return;
    }
    // Reconnexion (nouvelle époque) : rechargement complet fusionné, sans se fier au seul temps réel.
    if (epoch !== this.lastEpoch && !this.sessionRequired() && (!this.loadError() || this.loadErrorRetryable())) {
      this.lastEpoch = epoch;
      this.load(false);
    }
  }

  private resetView() {
    this.cancelAll();
    this.messages.set([]);
    this.partnerName.set('');
    this.buffer = [];
    this.newMessage.set('');
    this.isLoading.set(false);
    this.isSending.set(false);
    this.loadError.set('');
    this.loadErrorRetryable.set(false);
    this.loadedOnce.set(false);
    this.sendError.set('');
  }

  private cancelAll() {
    this.loadSub?.unsubscribe();
    this.sendSub?.unsubscribe();
    this.partnersSub?.unsubscribe();
    this.loadSub = this.sendSub = this.partnersSub = null;
  }

  private load(initial: boolean) {
    const me = this.wsService.userId();
    const partner = this.partnerId();
    if (me == null) return;
    const context = this.context;
    this.loadSub?.unsubscribe();
    this.isLoading.set(true);
    this.loadSub = this.chatService.getConversation(me, partner).subscribe({
      next: (msgs) => {
        if (context !== this.context) return;
        const wasAtBottom = this.isAtBottom();
        const buffered = this.buffer;
        this.buffer = [];
        this.merge([...(Array.isArray(msgs) ? msgs : []), ...buffered]);
        this.isLoading.set(false);
        this.loadError.set('');
        this.loadErrorRetryable.set(false);
        this.loadedOnce.set(true);
        this.resolvePartnerName();
        this.markRead();
        if (initial || wasAtBottom) setTimeout(() => this.scrollToBottom(), 50);
      },
      error: (err: HttpErrorResponse) => {
        if (context !== this.context) return;
        this.isLoading.set(false);
        const buffered = this.buffer;
        this.buffer = [];
        this.merge(buffered);
        if (err?.status === 401) { this.onUnauthorized(); return; }
        const retryable = isRetryable(err?.status);
        this.loadErrorRetryable.set(retryable);
        this.loadError.set(err?.status === 403
          ? 'Accès refusé à cette conversation.'
          : err?.status === 404
            ? 'Conversation introuvable.'
            : retryable
              ? 'Impossible de charger la conversation. Vérifiez votre connexion.'
              : 'Impossible de charger la conversation.');
      }
    });
  }

  /** Rechargement manuel après une erreur transitoire : une seule requête, jamais de renvoi de message. */
  retryLoad() {
    if (this.isLoading() || !this.loadError() || !this.loadErrorRetryable() || this.sessionRequired()) return;
    this.load(false);
  }

  private onRealtime(message: ChatMessage) {
    const me = this.wsService.userId();
    const partner = this.partnerId();
    if (me == null || this.sessionRequired() || !this.belongs(message, me, partner)) return;
    if (this.isLoading()) {
      this.buffer.push(message);
      return;
    }
    const wasAtBottom = this.isAtBottom();
    this.merge([message]);
    if (message.sender.id === partner) {
      if (!this.partnerName() || this.partnerName() === 'Utilisateur') this.partnerName.set(message.sender.name || 'Utilisateur');
      this.markRead();
    }
    if (wasAtBottom || message.sender.id === me) setTimeout(() => this.scrollToBottom(), 50);
  }

  private belongs(message: ChatMessage, me: number, partner: number): boolean {
    return isChatMessage(message)
      && ((message.sender.id === me && message.receiver.id === partner)
        || (message.sender.id === partner && message.receiver.id === me));
  }

  /** Fusion par id (aucun doublon entre réponse POST, écho temps réel et rechargement), tri par id. */
  private merge(incoming: ChatMessage[]) {
    const me = this.wsService.userId();
    const partner = this.partnerId();
    if (me == null) return;
    const byId = new Map(this.messages().map(m => [m.id, m] as const));
    for (const message of incoming) {
      if (!this.belongs(message, me, partner)) continue;
      const existing = byId.get(message.id);
      byId.set(message.id, existing?.read && !message.read ? { ...message, read: true } : message);
    }
    this.messages.set([...byId.values()].sort((a, b) => a.id - b.id));
  }

  private resolvePartnerName() {
    const me = this.wsService.userId();
    const partner = this.partnerId();
    const first = this.messages()[0];
    if (first) {
      const name = first.sender.id === me ? first.receiver.name : first.sender.name;
      this.partnerName.set(name || 'Utilisateur');
      return;
    }
    if (me == null || this.partnersSub) return;
    const context = this.context;
    this.partnerName.set('Utilisateur');
    this.partnersSub = this.chatService.getPartners(me).subscribe({
      next: partners => {
        if (context !== this.context || this.messages().length) return;
        const found = (Array.isArray(partners) ? partners : []).find(p => p?.id === partner);
        this.partnerName.set(found?.name || 'Utilisateur');
      },
      error: () => {}
    });
  }

  private markRead() {
    const me = this.wsService.userId();
    const partner = this.partnerId();
    if (me == null) return;
    const context = this.context;
    this.chatService.markAsRead(me, partner).subscribe({
      error: (err: HttpErrorResponse) => {
        if (context === this.context && err?.status === 401) this.onUnauthorized();
      }
    });
  }

  private onUnauthorized() {
    // La clé de session devient vide : l'effet efface l'écran et affiche l'invitation à se reconnecter.
    this.team.clear();
    this.sessionRequired.set(true);
  }

  isAtBottom(): boolean {
    const container = this.messagesContainer?.nativeElement;
    if (!container) return true;
    return container.scrollHeight - container.scrollTop - container.clientHeight < 100;
  }

  canSend(): boolean {
    const content = this.newMessage().trim();
    return !!content && [...content].length <= CHAT_MAX_LENGTH && !this.isSending()
      && !this.sessionRequired() && this.conversationUsable() && this.wsService.userId() != null;
  }

  /** L'envoi reste possible pendant une erreur transitoire si la conversation a déjà été chargée. */
  conversationUsable(): boolean {
    return !this.loadError() || (this.loadErrorRetryable() && this.loadedOnce());
  }

  sendMessage() {
    if (!this.canSend()) return;
    const content = this.newMessage().trim();
    const partner = this.partnerId();
    const context = this.context;
    this.isSending.set(true);
    this.sendError.set('');
    // Aucune nouvelle tentative automatique : un échec laisse le texte dans le champ.
    this.sendSub = this.chatService.sendMessage(partner, content).subscribe({
      next: (msg) => {
        if (context !== this.context) return;
        this.isSending.set(false);
        if (isChatMessage(msg)) this.merge([msg]);
        this.newMessage.set('');
        setTimeout(() => this.scrollToBottom(), 50);
      },
      error: (err: HttpErrorResponse) => {
        if (context !== this.context) return;
        this.isSending.set(false);
        if (err?.status === 401) {
          this.onUnauthorized();
          this.sendError.set(SESSION_EXPIRED);
          return;
        }
        const serverMessage = typeof err?.error?.message === 'string' ? err.error.message : '';
        this.sendError.set([400, 403, 404].includes(err?.status) && serverMessage
          ? serverMessage
          : 'Message non envoyé. Vérifiez votre connexion puis réessayez.');
      }
    });
  }

  reconnect() {
    this.auth.logout();
    this.wsService.disconnect();
    this.router.navigate(['/login']);
  }

  scrollToBottom() {
    const container = this.messagesContainer?.nativeElement;
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  }

  isMyMessage(msg: ChatMessage): boolean {
    return msg.sender.id === this.wsService.userId();
  }

  remaining(): number {
    return CHAT_MAX_LENGTH - this.newMessage().length;
  }

  formatTime(dateTime: string): string {
    return new Date(dateTime).toLocaleTimeString('fr-FR', {
      hour: '2-digit', minute: '2-digit'
    });
  }

  formatDate(dateTime: string): string {
    return new Date(dateTime).toLocaleDateString('fr-FR', {
      day: '2-digit', month: 'short'
    });
  }

  onKeyPress(event: KeyboardEvent) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.sendMessage();
    }
  }
}
