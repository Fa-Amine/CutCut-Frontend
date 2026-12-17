import { TeamService } from '../services/team.service';
import { environment } from '../../../environments/environment';
import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { SessionService } from '../services/session.service';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const teamToken=inject(TeamService).session()?.token;
  const ownApi=environment.apiBaseUrl.replace(/\/$/,'')+'/';
  if(teamToken && req.url.startsWith(ownApi)) req=req.clone({setHeaders:{'X-Team-Token':teamToken}});

  const sessionService = inject(SessionService);
  const userId = sessionService.userId();

  // ✅ Ne pas ajouter le header sur Cloudinary et autres API externes
  if (!userId
    || req.url.startsWith('/assets')
    || req.url.includes('cloudinary.com')
    || req.url.includes('nominatim.openstreetmap.org')
    || req.url.includes('unpkg.com')
  ) {
    return next(req);
  }

  const authReq = req.clone({
    setHeaders: {
      'X-User-Id': String(userId)
    }
  });

  return next(authReq);
};