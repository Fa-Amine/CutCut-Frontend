import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { redirectAfterLogin } from '../../core/navigation';
import { LoyaltyCard, LoyaltyProgram, shopCode } from '../../core/services/loyalty.service';
import { storeSession } from '../../testing/session';
import { ChosenGift, LoyaltyGiftComponent } from './loyalty-gift.component';
import { LoyaltyManagerComponent } from './loyalty-manager.component';

const API = environment.apiBaseUrl;
const SHOP = { active: true, shopName: 'Atlas', bookPath: '/barbers/3', freeService: 'Barbe', fullService: 'Coupe' };
const CARD: LoyaltyCard = {
  id: 1, shopName: 'Atlas', bookPath: '/barbers/3', active: true, visits: 4, stamps: 4, freeService: 'Barbe', fullService: 'Coupe',
  today: null, gifts: [{ id: 9, visit: 5, label: 'Barbe', state: 'AVAILABLE' }], googleWallet: false, samsungWallet: false,
};
const PROGRAM: LoyaltyProgram = {
  canEdit: true, active: false, url: null, freeService: null, fullService: null, services: ['Barbe', 'Coupe'], shopName: 'Atlas', cards: 0, visitsThisMonth: 0, giftsUsed: 0,
};

describe('Fidélité', () => {
  let http: HttpTestingController;
  function setUp() {
    TestBed.configureTestingModule({ imports: [LoyaltyGiftComponent, LoyaltyManagerComponent], providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  }
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('n’accepte que les QR codes CutCut', () => {
    expect(shopCode('https://www.cutcut.online/f/AbCd_123-xyz9876')).toBe('AbCd_123-xyz9876');
    for (const bad of ['http://cutcut.online/f/AbCd_123', 'https://cutcut.online.evil.com/f/AbCd_123', 'https://evil.com/f/AbCd_123', 'AbCd_123', 'https://cutcut.online/f/../admin1']) {
      expect(shopCode(bad)).withContext(bad).toBeNull();
    }
    expect(redirectAfterLogin('CLIENT', '/f/AbCd_123-xyz9876')).toBe('/f/AbCd_123-xyz9876');
    expect(redirectAfterLogin('CLIENT', '/f/x?y=//evil')).toBe('/');
  });

  function gift(services = [{ id: 5, name: 'barbe', price: 30 }, { id: 6, name: 'Coupe', price: 80 }]): ComponentFixture<LoyaltyGiftComponent> {
    setUp();
    const fixture = TestBed.createComponent(LoyaltyGiftComponent);
    fixture.componentRef.setInput('providerId', 3);
    fixture.componentRef.setInput('services', services);
    fixture.detectChanges();
    http.expectOne(API + '/public/loyalty/barber/3').flush(SHOP);
    return fixture;
  }

  it('réservation : le cadeau gagné désigne la bonne prestation et sa réduction', () => {
    storeSession('CLIENT');
    const fixture = gift();
    http.expectOne(API + '/loyalty/cards').flush([{ ...CARD, id: 2, bookPath: '/barbers/4', gifts: [{ id: 8, visit: 5, label: 'Coupe', state: 'AVAILABLE' }] }, CARD]);
    fixture.detectChanges();
    const chosen: (ChosenGift | null)[] = [];
    fixture.componentInstance.gift.subscribe(value => chosen.push(value));
    const boxes = fixture.nativeElement.querySelectorAll('input');
    expect(boxes.length).toBe(1);
    boxes[0].click();
    expect(chosen).toEqual([{ giftId: 9, serviceId: 5, discount: 30 }]);
  });

  it('réservation : aucun cadeau si la prestation n’est pas proposée ou déjà réservée', () => {
    storeSession('CLIENT');
    const fixture = gift([{ id: 6, name: 'Coupe', price: 80 }]);
    http.expectOne(API + '/loyalty/cards').flush([{ ...CARD, gifts: [...CARD.gifts, { id: 10, visit: 10, label: 'Coupe', state: 'RESERVED' }] }]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('input')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Barbe');
  });

  it('réservation : un visiteur voit le programme sans appel privé', () => {
    const fixture = gift();
    http.expectNone(API + '/loyalty/cards');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Offert à la 5e visite');
  });

  it('salon : inactif au départ, activable seulement avec deux cadeaux différents', () => {
    setUp();
    const page = TestBed.createComponent(LoyaltyManagerComponent).componentInstance;
    http.expectOne(API + '/loyalty/program').flush(PROGRAM);
    http.expectOne(API + '/loyalty/shop/visits').flush([]);
    http.expectOne(API + '/loyalty/shop/cards').flush([]);
    expect(page.active()).toBeFalse();
    expect(page.canActivate()).toBeFalse();
    page.free = 'Barbe'; page.full = 'Barbe';
    expect(page.canActivate()).toBeFalse();
    page.full = 'Coupe';
    expect(page.canActivate()).toBeTrue();
    page.setActive(true);
    const request = http.expectOne(API + '/loyalty/program');
    expect(request.request.body).toEqual({ active: true, freeService: 'Barbe', fullService: 'Coupe' });
    request.flush({ message: 'Refusé' }, { status: 400, statusText: 'x' });
    expect(page.active()).toBeFalse();
    expect(page.error()).toBe('Refusé');
    page.ngOnDestroy();
  });

  it('salon : offrir un cadeau demande deux appuis', () => {
    setUp();
    const page = TestBed.createComponent(LoyaltyManagerComponent).componentInstance;
    http.expectOne(API + '/loyalty/program').flush(PROGRAM);
    const card = { id: 1, clientName: 'Sara', visits: 4, stamps: 4, lastVisit: null, gifts: CARD.gifts };
    page.use(card, 9);
    http.expectNone(API + '/loyalty/shop/gifts/9/use');
    page.use(card, 9);
    http.expectOne(API + '/loyalty/shop/gifts/9/use');
    page.ngOnDestroy();
  });
});
