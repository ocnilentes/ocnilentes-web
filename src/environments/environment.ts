/**
 * Configuración por entorno. En desarrollo la API va por el proxy de `ng serve`
 * (proxy.conf.json → http://localhost:8080). El build de GitHub Pages reemplaza este
 * archivo por environment.pages.ts (angular.json, configuración "pages").
 */
export const environment = {
  apiBase: '/api/v1',
};
