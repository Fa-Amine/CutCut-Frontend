import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';

import { BarberDetailsComponent } from './barber-details.component';

const HOSTILE = '<b>x</b><img src=x onerror=alert(1)>';

describe('BarberDetailsComponent', () => {
  let component: BarberDetailsComponent;
  let fixture: ComponentFixture<BarberDetailsComponent>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BarberDetailsComponent],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: '5' }) } } },
      ]
    })
    .compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(BarberDetailsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => component.ngOnDestroy());

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('avis public : nom serveur et commentaire HTML rendus littéralement en texte', () => {
    http.expectOne(r => r.url.endsWith('/barbers/5')).flush({ id: 5, name: 'Sara Pro' });
    http.match(r => r.url.includes('/availability') || r.url.includes('/slots')).forEach(r => r.flush([]));
    http.expectOne(r => r.url.endsWith('/reviews/barber/5')).flush([
      { id: 1, stars: 4, comment: HOSTILE, createdAt: '2026-12-01T10:00:00', client: { name: 'Karim B.' } },
    ]);
    component.isLoading.set(false);
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.review-author')?.textContent?.trim()).toBe('Karim B.');
    const comment = el.querySelector('.review-comment');
    expect(comment).not.toBeNull();
    expect(comment!.textContent).toContain(HOSTILE);
    expect(comment!.querySelector('b')).toBeNull();
    expect(comment!.querySelector('img')).toBeNull();
    expect(comment!.children.length).toBe(0);
  });
});
