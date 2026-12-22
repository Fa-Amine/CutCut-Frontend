import type { LoyaltyProgram } from '../../core/services/loyalty.service';

export async function qrImage(text: string, width = 480): Promise<string> {
  // Bibliothèque CommonJS : selon la compilation, ses fonctions sont sur le module ou sur « default ».
  const module = await import('qrcode');
  const library = module.default ?? module;
  return library.toDataURL(text, { width, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#171717', light: '#ffffff' } });
}

/** Affiche A5 à imprimer et poser au comptoir. */
export async function qrPoster(program: LoyaltyProgram, texts: { title: string; subtitle: string; fifth: string; tenth: string }, rtl: boolean): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = 1240;
  canvas.height = 1748;
  const c = canvas.getContext('2d')!;
  const font = getComputedStyle(document.body).fontFamily || 'sans-serif';
  const image = new Image();
  image.src = await qrImage(program.url!, 800);
  await image.decode();

  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.fillStyle = '#171717';
  c.fillRect(0, 0, canvas.width, 330);
  c.textAlign = 'center';
  c.direction = rtl ? 'rtl' : 'ltr';
  const line = (text: string, y: number, size: number, weight: number, color: string) => {
    c.fillStyle = color;
    do { c.font = `${weight} ${size}px ${font}`; size -= 2; } while (c.measureText(text).width > 1100 && size > 24);
    c.fillText(text, canvas.width / 2, y);
  };
  line(program.shopName, 160, 84, 800, '#ffffff');
  line(texts.title, 255, 46, 600, '#f0c35b');
  c.drawImage(image, 220, 400, 800, 800);
  line(texts.subtitle, 1290, 46, 700, '#171717');
  c.strokeStyle = '#e5e5e5';
  c.lineWidth = 3;
  c.strokeRect(100, 1360, 1040, 240);
  line(texts.fifth, 1455, 42, 600, '#171717');
  line(texts.tenth, 1545, 42, 600, '#171717');
  line('CutCut', 1690, 34, 700, '#737373');
  return canvas.toDataURL('image/png');
}
