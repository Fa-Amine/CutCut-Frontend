import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Injector, inject } from '@angular/core';
import { tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { SessionService } from '../services/session.service';
import { SessionExpiry } from '../services/session-expiry.service';

const OWN_API = environment.apiBaseUrl.replace(/\/+$/, '') + '/';
/** Un 401 y signifie « identifiants incorrects », pas « session expirée ». */
const SIGN_IN = /\/auth\/(login|register|google|password-reset|logout)/;

/** Envoie la session à l'API CutCut, et à elle seule : jamais à un service tiers. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(OWN_API)) return next(req);

  const injector = inject(Injector);
  const token = inject(SessionService).token();
  const request = token && !req.headers.has('Authorization')
    ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : req;

  return next(request).pipe(tap({
    error: (error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 401 && token && !SIGN_IN.test(req.url)) {
        injector.get(SessionExpiry).check(token);
      }
    },
  }));
};
