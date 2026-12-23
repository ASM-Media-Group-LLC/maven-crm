# App de iPhone de Maven

> 01/12/2026 · Decisiones de Alvaro: app **pública y gratis** en la App Store, nombre
> **«Maven: Team Workspace»** (equivalente en inglés de «Maven: equipo y oficina»), todo
> **en inglés y con tono corporativo**, **solo para entrar** (no se registran empresas ni se
> paga desde el teléfono), los reportes del chat le llegan al **admin de cada empresa**, y la
> app trae solo lo de todos los días (sin NAS, Drive, subir contenido ni áreas internas).

## Qué es y cómo está hecha

> **16/12/2026 — cambió la forma de hacerla.** Apple la rechazó el 15/12 (guía **2.5.19**,
> funciones ocultas): la app abría toda la web y la ficha no nombraba el resto de módulos.
> Desde ahora el iPhone lleva **su propia versión, dentro de la app y solo con lo suyo**.

- `movil/` es la app nativa (Capacitor 9, Xcode en `movil/ios/App`). Sus pantallas viajan
  **adentro** (`movil/www`, que se arma y no se guarda en el repo): ya no abre app.maven-ai.me.
- Trae: inicio, Messenger y llamadas, Meet, Cowork, calendario, correo, notificaciones y ajustes.
  Los demás módulos **no están escondidos: no vienen**. La lista es `frontend/src/appIphone/App.tsx`.
- **Un cambio en esas pantallas llega al iPhone solo con una versión nueva en Apple.** La web y la
  app de computador siguen igual que siempre. Los cambios del servidor sí llegan solos.
- **Cada pantalla o función nueva en el iPhone va también en la ficha y en las notas a Apple.**
- Armarla: `cd movil && npm run sync` (arma el paquete, revisa que no lleve módulos de la web y lo
  pasa a Xcode). Si la revisión falla, no se sube.
- Cómo se separa: `vite.iphone.config.ts`, `scripts/iphone/` (`reemplazos.json` cambia piezas
  compartidas por las de `appIphone/sin/`; `verificarPaquete.mjs` es la guarda) y
  `EN_IPHONE` (`lib/enIphone.ts`) para lo que se quita al compilar.
- **Cowork dice siempre que la administración puede ver y oír la sala** (`AvisoSalaVisible`) y lo
  repite en las reglas que se aceptan al entrar: desde el computador un administrador o supervisor
  puede mirar una sala sin salir en la lista. No quitar (guías 2.5.14 y 2.5.19).
- Lo nativo que suma (y por lo que Apple no la rechaza como «solo una web», guía 4.2):
  - **Avisos por APNs** (mensajes, llamadas entrantes con prioridad alta, Cowork…), aunque la
    app esté cerrada. Mismo filtro de destinatarios que los avisos web.
  - **Cámara y micrófono** para llamadas, Meet y Cowork (LiveKit), con los textos de permiso
    en inglés y español. Durante la llamada, AudioLlamadaPlugin configura la sesión de voz
    de iOS para usar otras aplicaciones o bloquear la pantalla. WebRTC controla la captura.
    Al colgar la última sala se libera la sesión. El Hub inactivo queda fuera.
  - **Links que abren la app**: `https://app.maven-ai.me/unirse/…`, `/entrar/…`, `/call/…`,
    `/meet`, `/messenger`, `/cowork` y el esquema `maven://` (el mismo de la app de computador).
  - Pantalla propia sin conexión.
- Lo que exige Apple a una app con chat:
  - **Reportar** un mensaje o a una persona (menú ⋮ del mensaje y menú del chat privado).
  - **Bloquear** a una persona: no le puede escribir por privado ni llamar, no le suenan sus
    avisos y sus mensajes en grupos se ocultan. No se le avisa.
  - **Borrar mi cuenta** en Ajustes → Mi cuenta (va a la papelera de 30 días, cierra la sesión
    en todos lados). El dueño de la empresa no puede (dejaría la empresa sin dueño).
  - Los reportes los ve el dueño y los admins en **Messenger → `/messenger/reportes`** (les
    llega un aviso «New chat report»).

### Piezas en el código

| Qué | Dónde |
| --- | --- |
| Proyecto iOS, permisos, ícono | `movil/` (`capacitor.config.json`, `ios/App/App/Info.plist`, `npm run icono`) |
| La página sabe que está en la app | `frontend/src/lib/appNativa.ts` (+ prueba `test/appNativa`) |
| Avisos del teléfono | `frontend/src/lib/avisosNativos.ts`, `hooks/usePushSubscription.ts` |
| Links y avisos tocados, lo que no va en la app | `frontend/src/components/AppNativa.tsx` |
| Envío a Apple (APNs) | `supabase/functions/_shared/apns.ts` + `web-push` (acción `subscribe_nativo`) |
| Reportar / bloquear | `pages/messenger/components/Moderacion.tsx`, `ReportesDelChat.tsx`, migración `20261201233000_reportar_y_bloquear` |
| Borrar mi cuenta | `components/ajustes/TarjetaBorrarCuenta.tsx`, edge `admin-user-actions` (`borrar_mi_cuenta`) |
| Links universales | `frontend/public/.well-known/apple-app-site-association` + `nginx.conf` |
| Entrar en un solo paso (web y app) | `pages/Login.tsx` |

### Probarla en la Mac

```bash
cd movil && npm install && npm run sync && npx cap open ios
```

En Xcode: elegir un iPhone del simulador y ▶︎. El servidor acepta a la app por su origen
`capacitor://localhost` (`supabase/functions/_shared/cors.ts`).

## Lo que falta y quién lo hace

### 1. Llave de avisos de Apple (Alvaro, 5 minutos)

Sin esto la app funciona, pero no le llegan avisos con la app cerrada.

1. Entra a <https://developer.apple.com/account/resources/authkeys/list> con la cuenta de Apple.
2. Botón **+** → nombre «Maven Push» → marca **Apple Push Notifications service (APNs)** →
   *Configure* → **Sandbox & Production** → Save → Continue → Register.
3. **Download** (se baja una sola vez un archivo `AuthKey_XXXXXXXXXX.p8`) y anota el **Key ID**.
4. Guárdalo en `~/.config/maven/firma-mac/` (nunca en el repo) y avísale a Claude. Él lo carga
   como secrets de Supabase en las dos bases (Kash y edificio):
   `APNS_KEY_ID`, `APNS_TEAM_ID=BPV7M45Q6T`, `APNS_PRIVATE_KEY` (contenido del .p8),
   `APNS_BUNDLE_ID=me.maven-ai.app`.

### 2. Registrar la app en Apple (Alvaro, 5 minutos)

1. <https://developer.apple.com/account/resources/identifiers/list> → **+** → App IDs → App →
   Description «Maven iPhone», Bundle ID explícito **`me.maven-ai.app`** → marca
   **Push Notifications** y **Associated Domains** → Register.
   (Si se sube desde Xcode con firma automática, Xcode lo crea solo; igual hay que revisar que
   tenga esas dos casillas.)
2. <https://appstoreconnect.apple.com/apps> → **+ → New App**: iOS, nombre
   **Maven: Team Workspace**, idioma principal **English (U.S.)**, Bundle ID `me.maven-ai.app`,
   SKU `maven-iphone`, acceso completo.

### 3. Subir la primera versión a TestFlight (Claude, con la Mac)

1. En `movil/ios/App/App/App.entitlements` cambiar `aps-environment` a `production` para el
   archivo que va a la tienda (Xcode lo hace solo al exportar para App Store).
2. Xcode → Product → Archive → Distribute App → App Store Connect → Upload.
3. En App Store Connect → TestFlight: agregar a Alvaro como probador interno. Se instala en el
   teléfono con la app **TestFlight**.

### 4. Ficha de la tienda (textos listos, en inglés y corporativos)

- **Name:** Maven: Team Workspace
- **Subtitle (30):** Chat, meetings, virtual office
- **Category:** Business (secundaria: Productivity)
- **Price:** Free · **Availability:** todos los países
- **Promotional text:** One secure workspace for your team: messaging, calls, meetings, a
  virtual office, calendar and email — wherever you are.
- **Description:**

  > Maven is the workspace your company runs on. Sign in with the account your organization
  > provides and stay connected to your team from your iPhone.
  >
  > • Team messaging — direct and group chats, photos, files and voice messages.
  > • Calls and meetings — voice and video calls and scheduled meetings. During a call,
  >   audio can continue when you switch apps or lock your screen. Mute or hang up to stop sharing your voice.
  > • Virtual office (Cowork) — join your team's rooms and see who is available or on a break.
  >   Supervisors can open rooms, invite people and send notices. While you are in a room, your
  >   company's administrators and supervisors can see and hear it; the app always shows this.
  > • Calendar and email — your company calendar and inbox in one place.
  > • Notifications — never miss a message, call or meeting.
  >
  > The iPhone app includes the features listed above. Other Maven modules your company may use are
  > available only on the web and desktop, not in this app.
  >
  > Your company's administrators manage accounts, permissions and settings. Maven requires an
  > account provided by your organization.

- **Keywords (100):** team chat,video meetings,virtual office,coworking,workplace,business,calendar,email
- **Support URL:** https://maven-ai.me · **Marketing URL:** https://maven-ai.me
- **Privacy Policy URL:** https://app.maven-ai.me/privacidad
  (⚠️ hoy esa página está solo en español y no menciona la app: conviene una versión en inglés
  que nombre los avisos del teléfono, la cámara/micrófono y cómo borrar la cuenta).
- **Copyright:** © 2026 ASM Media Group LLC (confirmar el nombre legal).
- **Capturas:** iPhone 6,9" (1320×2868), mínimo 3: Messenger, una llamada, Cowork/turno.
  Se sacan del simulador «iPhone 18 Pro Max» con la cuenta demo (nunca con datos reales).

### 5. Etiqueta de privacidad (App Privacy)

«Data used to track you»: **No**. «Data linked to you» (para el funcionamiento de la app):

| Tipo | Qué |
| --- | --- |
| Contact Info | Name, Email Address, Phone Number |
| User Content | Messages (emails or texts), Photos or Videos, Audio Data, Other User Content |
| Identifiers | User ID, Device ID (token de avisos) |
| Usage Data | Product Interaction (presencia y pausas) |

Nada de ubicación, salud, finanzas, contactos del teléfono ni publicidad.

### 6. Clasificación de edad

En el cuestionario: sin violencia, sin contenido sexual, sin apuestas; **sí** «User-Generated
Content / messaging» (con reportar y bloquear). Apple calcula la edad; lo esperable es 13+.

### 7. Cuenta demo para el revisor (pendiente, decide Alvaro)

Apple necesita entrar. Lo recomendado: una **empresa demo** con 2–3 personas ficticias y
chats de ejemplo, sin datos reales. La contraseña la pone Alvaro (Claude no maneja
contraseñas). En **App Review Information** van el correo y la contraseña, y esta nota:

> Maven is a business workspace. Accounts are created by each organization's administrators,
> so there is no public sign-up in the app. Use the demo account provided. To report or block:
> open any message → ⋯ → Report message / Block, or open a direct chat → ⋯. To delete the
> account: Settings → Delete my account. Push notifications are used for messages
> and incoming calls.

### 8. Antes de mandar a revisión (Claude)

- Probar con la cuenta demo en el simulador: entrar, Messenger, llamada, Cowork y turno,
  reportar/bloquear, borrar cuenta (con una persona demo extra).
- Verificar **audio en dos sentidos en un iPhone físico** con otra persona. Repetir en llamada
  directa, Meet desde enlace y sala de Cowork. Registrar modelo, iOS, versión y resultado de cada paso.
  1. Hablar en ambos sentidos durante un minuto usando otra app y otro minuto con la pantalla bloqueada.
     La otra persona debe confirmar que oye la voz durante todo el intervalo. Volver sin volver a entrar.
  2. Repetir con el micrófono silenciado. Nadie debe oír la voz, ni al volver ni al cambiar de red.
  3. Probar con y sin auriculares Bluetooth, desconectarlos durante la llamada y cambiar entre wifi y datos.
     Comprobar el audio en ambos sentidos, la ruta y la recuperación si se interrumpió la conexión.
  4. Recibir una llamada del teléfono. Al volver, comprobar desde el otro equipo que el micrófono sigue silenciado
     hasta tocar «Activar micrófono», incluso si iOS reanuda el audio. Repetir con el micrófono ya apagado.
     Abrir un aviso de chat durante una reunión y confirmar que la sala sigue activa.
  5. Colgar y comprobar que el micrófono se libera al salir de la última sala y que no se reactiva al volver a Maven.
- Revisar que `https://app.maven-ai.me/.well-known/apple-app-site-association` responda JSON.
- Cargar las llaves de APNs en el **edificio** también y aplicar ahí la migración
  `20261201233000_reportar_y_bloquear` (en Kash ya está aplicada).

## Riesgos conocidos

- **Guía 4.2 (solo una web):** mitigado con las pantallas dentro de la app, avisos nativos, links
  universales y permisos. Si Apple insiste, el siguiente paso es «Compartir a Maven» desde
  Fotos/Archivos (extensión para compartir).
- **Llamadas con la app cerrada:** suenan como aviso urgente, no como llamada de teléfono
  (CallKit/PushKit queda para una versión siguiente).
- **El ✓✓ de «entregado» en el teléfono** se marca al abrir la app, no al llegar el aviso.
- En el edificio, «admin de la empresa» usa `es_admin_o_dueno`: revisar cuando se cierre el
  aislamiento entre empresas.
