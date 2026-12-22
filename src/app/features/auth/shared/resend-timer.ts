import { DestroyRef, inject, signal } from '@angular/core';

/** Compte à rebours avant un nouvel envoi (le serveur impose la même minute). */
export function resendTimer() {
  const seconds = signal(0);
  let timer: ReturnType<typeof setInterval> | undefined;
  const stop = () => { clearInterval(timer); seconds.set(0); };
  inject(DestroyRef).onDestroy(stop);
  return {
    seconds: seconds.asReadonly(),
    start(duration = 60) {
      const end = Date.now() + duration * 1000;
      clearInterval(timer);
      seconds.set(duration);
      timer = setInterval(() => {
        const left = Math.ceil((end - Date.now()) / 1000);
        if (left > 0) seconds.set(left); else stop();
      }, 500);
    },
    stop,
  };
}
