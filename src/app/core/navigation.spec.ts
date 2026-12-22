import { redirectAfterLogin } from './navigation';

describe('redirectAfterLogin', () => {
  it('ramène un client à la page demandée', () => {
    expect(redirectAfterLogin('CLIENT', '/barbers/12')).toBe('/barbers/12');
    expect(redirectAfterLogin('CLIENT', '/centres/3')).toBe('/centres/3');
  });

  it('ignore les adresses externes, inconnues ou d’un autre rôle', () => {
    for (const url of ['https://pirate.example', '//pirate.example', '/\\pirate.example', 'javascript:alert(1)', '/barber/dashboard', '/admin/dashboard', null]) {
      expect(redirectAfterLogin('CLIENT', url)).withContext(String(url)).toBe('/');
    }
  });

  it('fait vérifier le type des professionnels par le serveur', () => {
    expect(redirectAfterLogin('BARBER', null)).toBe('/espace-pro');
    expect(redirectAfterLogin('BARBER', '/barber/bookings')).toBe('/espace-pro?target=%2Fbarber%2Fbookings');
    expect(redirectAfterLogin('BARBER', '//pirate.example')).toBe('/espace-pro');
  });
});
