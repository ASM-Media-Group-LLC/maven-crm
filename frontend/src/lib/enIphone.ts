/** true solo en el paquete que viaja dentro de la app de iPhone (vite.iphone.config.ts).
 *  Es un valor fijo al compilar: lo que queda detrás de `!EN_IPHONE` no entra en la app. */
export const EN_IPHONE: boolean = import.meta.env.VITE_APP_IPHONE === "1";
