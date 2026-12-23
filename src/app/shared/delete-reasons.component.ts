import { Component, ElementRef, EventEmitter, Input, OnInit, Output, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { LanguageService } from '../core/services/language.service';
import { LoyaltyService, loyaltyFailure } from '../core/services/loyalty.service';
import { AccountSpace, DeletionReason, QuickFix, deletionReasons, supportUrl } from './deletion-reasons';
import { PRIVACY_URL } from './legal';
import { TrPipe } from './tr.pipe';

export interface DeletionFeedback { reason?: string; comment?: string; }

/**
 * Avant la suppression : pourquoi partir, puis une solution rapide.
 * Répondre est facultatif et la suppression reste à un appui à chaque étape.
 */
@Component({
  selector: 'app-delete-reasons',
  standalone: true,
  imports: [FormsModule, TrPipe],
  template: `
    @if (!chosen()) {
      <h3 tabindex="-1">{{ 'Pourquoi veux-tu supprimer ton compte ?' | tr }}</h3>
      <p>{{ 'Ta réponse est facultative et enregistrée sans ton nom. Elle nous aide à nous améliorer.' | tr }}</p>
      <ul>
        @for (reason of reasons; track reason.code) {
          <li><button type="button" class="reason" (click)="choose(reason)"><span>{{ reason.label | tr }}</span><span class="arrow" aria-hidden="true"></span></button></li>
        }
      </ul>
      <div class="actions">
        <button type="button" class="main" (click)="keep.emit()">{{ 'Garder mon compte' | tr }}</button>
        <button type="button" (click)="proceed.emit({})">{{ 'Continuer sans répondre' | tr }}</button>
      </div>
    } @else {
      @if (chosen(); as reason) {
        <h3 tabindex="-1">{{ reason.label | tr }}</h3>
        @if (fixed()) {
          <p class="ok" role="status">{{ 'C’est fait : tu ne recevras plus de rappels. Tu peux garder ton compte.' | tr }}</p>
        } @else {
          <p>{{ reason.advice | tr }}</p>
          @if (reason.code === 'OTHER') {
            <label for="delete-comment">{{ 'Ta raison (facultatif)' | tr }}</label>
            <textarea id="delete-comment" name="comment" rows="3" maxlength="300" [(ngModel)]="comment"></textarea>
          }
          @if (error()) { <p class="error" role="alert">{{ error() | tr }}</p> }
          @if (external(); as url) {
            <a class="fix" [href]="url" target="_blank" rel="noopener">{{ reason.button! | tr }}</a>
          } @else if (reason.fix) {
            <button type="button" class="fix" [disabled]="busy()" (click)="apply(reason.fix)">{{ reason.button! | tr }}</button>
          }
        }
        <div class="actions">
          <button type="button" (click)="keep.emit()">{{ 'Garder mon compte' | tr }}</button>
          <button type="button" class="danger" (click)="next(reason)">{{ 'Continuer la suppression' | tr }}</button>
        </div>
        <button type="button" class="back" (click)="choose(null)">{{ 'Choisir une autre raison' | tr }}</button>
      }
    }
  `,
  styles: [`
    :host { display: grid; gap: 12px; border-top: 1px solid #e4e6e3; padding-top: 14px; }
    button { cursor: pointer; border: 0; font: inherit; }
    h3 { font-size: 16px; font-weight: 700; margin: 0; outline: none; }
    p, label { font-size: 13px; line-height: 1.55; margin: 0; color: #46514c; }
    ul { list-style: none; margin: 0; padding: 0; border: 1px solid #e4e6e3; border-radius: 14px; overflow: hidden; }
    li + li { border-top: 1px solid #eceeeb; }
    .reason { width: 100%; min-height: 50px; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 16px; background: #fff; color: #101d18; font-size: 14px; font-weight: 600; text-align: start; }
    .reason:hover { background: #f6f7f5; }
    .arrow { flex-shrink: 0; width: 8px; height: 8px; border-top: 2px solid #8b938e; border-inline-end: 2px solid #8b938e; transform: rotate(45deg); }
    :host-context([dir='rtl']) .arrow { transform: rotate(-45deg); }
    textarea { width: 100%; border: 1px solid #b9c0bb; border-radius: 12px; padding: 12px 14px; font: inherit; font-size: 16px; background: #fff; color: #101d18; resize: vertical; }
    .fix, .actions button { min-height: 48px; border-radius: 999px; font-weight: 600; font-size: 14px; }
    .fix { display: flex; align-items: center; justify-content: center; padding: 0 18px; background: #171717; color: #fff; text-align: center; text-decoration: none; }
    .actions { display: flex; flex-wrap: wrap; gap: 10px; }
    .actions button { flex: 1 1 140px; padding: 0 14px; background: #eceeeb; color: #101d18; }
    .actions .main { background: #171717; color: #fff; }
    .actions .danger { background: #fff; color: #b3261e; border: 1px solid #e3b5b1; }
    .back { min-height: 44px; background: none; color: #46514c; font-size: 13px; text-decoration: underline; justify-self: start; padding: 0; }
    .ok { padding: 12px 14px; border-radius: 12px; background: #e8f7ef; color: #17653b; }
    .error { color: #b3261e; }
    button:disabled { opacity: .55; }
  `],
})
export class DeleteReasonsComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly lang = inject(LanguageService);
  private readonly loyalty = inject(LoyaltyService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  @Input() space: AccountSpace = 'client';
  @Output() readonly keep = new EventEmitter<void>();
  @Output() readonly proceed = new EventEmitter<DeletionFeedback>();
  /** Demande à la page d'ouvrir la modification du profil. */
  @Output() readonly edit = new EventEmitter<void>();
  @Output() readonly section = new EventEmitter<'planning' | 'loyalty' | 'bookings' | 'centre'>();

  reasons: DeletionReason[] = [];
  comment = '';
  readonly chosen = signal<DeletionReason | null>(null);
  readonly busy = signal(false);
  readonly fixed = signal(false);
  readonly error = signal('');
  /** Solutions qui s'ouvrent hors de l'application. */
  readonly external = computed(() => {
    const kind = this.chosen()?.fix?.kind;
    if (kind === 'privacy') return PRIVACY_URL;
    return kind === 'support' ? supportUrl(this.lang.tr('Bonjour CutCut, je pense supprimer mon compte. Voici mon problème :') + ' ') : null;
  });

  ngOnInit(): void {
    this.reasons = deletionReasons(this.space, '/barbers');
    this.focusTitle();
  }

  choose(reason: DeletionReason | null): void {
    this.fixed.set(false);
    this.error.set('');
    this.chosen.set(reason);
    this.focusTitle();
  }

  apply(fix: QuickFix): void {
    if (fix.kind === 'link') { this.keep.emit(); void this.router.navigateByUrl(fix.to); }
    if (fix.kind === 'section') { this.keep.emit(); this.section.emit(fix.to); }
    if (fix.kind === 'edit') { this.keep.emit(); this.edit.emit(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    if (fix.kind !== 'reminders' || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.loyalty.setReminders(false).subscribe({
      next: () => { this.busy.set(false); this.fixed.set(true); },
      error: error => { this.busy.set(false); this.error.set(loyaltyFailure(error)); },
    });
  }

  next(reason: DeletionReason): void {
    const comment = reason.code === 'OTHER' ? this.comment.trim() : '';
    this.proceed.emit({ reason: reason.code, ...(comment ? { comment } : {}) });
  }

  /** Le lecteur d'écran et l'écran suivent l'étape affichée. */
  private focusTitle(): void {
    setTimeout(() => {
      const title = this.host.nativeElement.querySelector<HTMLElement>('h3');
      title?.focus({ preventScroll: true });
      title?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  }
}
