import { MENU_IPHONE } from "../pantallasDelMenu";
/** El catálogo de pantallas del iPhone: las de su menú y nada más. */
export const NAV_CATALOG = MENU_IPHONE.map((i) => ({ title: "", i18nKey: i.texto, url: i.url, icon: i.icono, module: i.modulo, submodule: i.submodulo }));
