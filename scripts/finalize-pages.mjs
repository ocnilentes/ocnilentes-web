// Ajustes del build para GitHub Pages (npm run build:pages).
// - 404.html = index.html: Pages sirve 404.html en rutas desconocidas y Angular abre la ruta
//   correcta (enlaces directos como /ocnilentes-web/panel/login).
// - .nojekyll: Pages no procesa el sitio con Jekyll.
import { copyFileSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const browserDir = join('dist', 'ocnilentes-web', 'browser');
const index = join(browserDir, 'index.html');
if (!existsSync(index)) {
  console.error(`No existe ${index}. Corre primero el build de Pages.`);
  process.exit(1);
}
copyFileSync(index, join(browserDir, '404.html'));
writeFileSync(join(browserDir, '.nojekyll'), '');
console.log('Pages: 404.html y .nojekyll listos.');
