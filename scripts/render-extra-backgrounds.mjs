// Rend les fonds à grain ajoutés après les planches (Nuit, Rose, Lagune, Braise, Brume, Éclipse) : même
// recette SVG que les fonds d'origine (formes en dégradé, gros flou, grain gris en incrustation),
// calculée directement en 1080 px de large par Chromium (Playwright), puis écrite en WebP.
// Usage : node scripts/render-extra-backgrounds.mjs   (écrit assets/backgrounds/<fond>.webp)
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Playwright n'est pas une dépendance du projet : à installer à part le jour où l'on régénère les fonds.
// eslint-disable-next-line import/no-unresolved
import { chromium } from 'playwright';
import sharp from 'sharp';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'backgrounds');
const W = 390;
const H = 844;
const PX_W = 1080;
const PX_H = Math.round((H * PX_W) / W);
// Grain fin comme les fonds d'origine (fréquence doublée pour la densité d'un téléphone).
const GRAIN = 0.9 * 2;

// Les formes de chaque fond, dans la boîte des planches (390 × 844).
const SHAPES = {
  nuit: {
    base: '#04040C',
    inner: '#04040C',
    g: `<linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#12124A"></stop><stop offset=".55" stop-color="#06061A"></stop><stop offset="1" stop-color="#04040C"></stop></linearGradient><rect x="-195" y="-253" width="780" height="1350" fill="url(#a)"></rect><ellipse cx="300" cy="40" rx="220" ry="140" fill="#2B2F8F" opacity=".75"></ellipse><ellipse cx="60" cy="300" rx="120" ry="90" fill="#3A1E7A" opacity=".45"></ellipse>`,
  },
  rose: {
    base: '#0B0510',
    inner: '#0A040E',
    g: `<linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2A0B2E"></stop><stop offset=".45" stop-color="#7A1E6E"></stop><stop offset=".55" stop-color="#E05AAE"></stop><stop offset=".68" stop-color="#4A1250"></stop><stop offset="1" stop-color="#0A040E"></stop></linearGradient><path d="M-117 160 C80 260 230 200 507 420 L507 700 C260 560 90 600 -117 520 Z" fill="url(#a)" opacity=".85"></path><ellipse cx="340" cy="760" rx="160" ry="120" fill="#5A1A7A" opacity=".6"></ellipse>`,
  },
  lagune: {
    base: '#030A0E',
    inner: '#030910',
    g: `<radialGradient id="a" cx=".2" cy=".85" r=".8"><stop offset="0" stop-color="#14B8A6"></stop><stop offset=".35" stop-color="#0E5E6E" stop-opacity=".9"></stop><stop offset="1" stop-color="#030910" stop-opacity="0"></stop></radialGradient><rect x="-195" y="-253" width="780" height="1350" fill="url(#a)"></rect><ellipse cx="350" cy="120" rx="200" ry="160" fill="#4C2A9E" opacity=".7"></ellipse><ellipse cx="200" cy="500" rx="140" ry="90" fill="#0B3B4A" opacity=".6"></ellipse>`,
  },
  braise: {
    base: '#0C0406',
    inner: '#0A0306',
    g: `<linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0A0306"></stop><stop offset=".55" stop-color="#2A0A1E"></stop><stop offset="1" stop-color="#5A0F2E"></stop></linearGradient><rect x="-195" y="-253" width="780" height="1350" fill="url(#a)"></rect><ellipse cx="120" cy="820" rx="360" ry="200" fill="#C2185B" opacity=".8"></ellipse><ellipse cx="330" cy="760" rx="150" ry="110" fill="#FF7A45" opacity=".7"></ellipse><ellipse cx="200" cy="930" rx="380" ry="160" fill="#08020A"></ellipse>`,
  },
  brume: {
    base: '#120E1E',
    inner: '#100C1A',
    g: `<linearGradient id="a" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color="#3B2F66"></stop><stop offset=".5" stop-color="#211A3C"></stop><stop offset="1" stop-color="#140F24"></stop></linearGradient><rect x="-195" y="-253" width="780" height="1350" fill="url(#a)"></rect><ellipse cx="100" cy="220" rx="240" ry="120" fill="#8E7BCF" opacity=".45"></ellipse><ellipse cx="320" cy="560" rx="220" ry="110" fill="#6E5BB0" opacity=".35"></ellipse><ellipse cx="160" cy="820" rx="260" ry="120" fill="#4A3C80" opacity=".4"></ellipse>`,
  },
  eclipse: {
    base: '#030208',
    inner: '#030208',
    g: `<circle cx="195" cy="230" r="150" fill="none" stroke="#B48CFF" stroke-width="34" opacity=".9"></circle><circle cx="195" cy="230" r="150" fill="none" stroke="#6D28D9" stroke-width="90" opacity=".5"></circle><circle cx="195" cy="230" r="128" fill="#030208"></circle><ellipse cx="195" cy="820" rx="300" ry="120" fill="#1E0F4A" opacity=".7"></ellipse>`,
  },
};

function svg({ base, inner, g }) {
  const m = 114;
  return `<svg width="${PX_W}" height="${PX_H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg"><defs><filter id="f" filterUnits="userSpaceOnUse" x="-${m}" y="-${m}" width="${W + 2 * m}" height="${H + 2 * m}" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceGraphic" stdDeviation="38.0" edgeMode="duplicate" result="soft0"></feGaussianBlur><feFlood flood-color="${base}" result="base"></feFlood><feComposite in="soft0" in2="base" operator="over" result="soft"></feComposite><feTurbulence type="fractalNoise" baseFrequency="${GRAIN}" numOctaves="3" stitchTiles="stitch" seed="7" result="t"></feTurbulence><feColorMatrix in="t" type="saturate" values="0" result="g"></feColorMatrix><feComponentTransfer in="g" result="gc"><feFuncR type="linear" slope="2.2" intercept="-0.6"></feFuncR><feFuncG type="linear" slope="2.2" intercept="-0.6"></feFuncG><feFuncB type="linear" slope="2.2" intercept="-0.6"></feFuncB><feFuncA type="linear" slope="0" intercept="0.55"></feFuncA></feComponentTransfer><feBlend in="gc" in2="soft" mode="overlay" result="mix"></feBlend></filter></defs><rect width="${W}" height="${H}" fill="${base}"></rect><g filter="url(#f)"><rect x="-${m}" y="-${m}" width="${W + 2 * m}" height="${H + 2 * m}" fill="${inner}"></rect><g>${g}</g></g></svg>`;
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: PX_W, height: PX_H }, deviceScaleFactor: 1 });
for (const [kind, shapes] of Object.entries(SHAPES)) {
  await page.setContent(`<!doctype html><html><head><style>html,body{margin:0;width:${PX_W}px;height:${PX_H}px;overflow:hidden;background:#000}svg{display:block}</style></head><body>${svg(shapes)}</body></html>`);
  const png = await page.screenshot({ type: 'png' });
  await sharp(png).resize(PX_W, PX_H).webp({ quality: 90 }).toFile(join(out, `${kind}.webp`));
  console.log(kind);
}
await browser.close();
