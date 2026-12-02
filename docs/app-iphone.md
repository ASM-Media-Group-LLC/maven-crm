# App de iPhone de Maven

> 01/12/2026 · Decisiones de Alvaro: app **pública y gratis** en la App Store, nombre
> **«Maven: Team Workspace»** (equivalente en inglés de «Maven: equipo y oficina»), todo
> **en inglés y con tono corporativo**, **solo para entrar** (no se registran empresas ni se
> paga desde el teléfono), los reportes del chat le llegan al **admin de cada empresa**, y la
> app trae solo lo de todos los días (sin NAS, Drive, subir contenido ni áreas internas).

## Qué es y cómo está hecha

- `movil/` es una **cáscara nativa** (Capacitor 9, proyecto Xcode en `movil/ios/App`) que abre
  `https://app.maven-ai.me/login`, igual que la app de computador (`desktop/`). Todo cambio en la
  web llega solo a la app, **sin volver a mandarla a Apple**. Solo hay que mandar una versión
  nueva cuando cambia algo nativo (permisos, ícono, avisos, plugins).
- Lo nativo que suma (y por lo que Apple no la rechaza como «solo una web», guía 4.2):
  - **Avisos por APNs** (mensajes, llamadas entrantes con prioridad alta, Cowork…), aunque la
    app esté cerrada. Mismo filtro de destinatarios que los avisos web.
  - **Cámara y micrófono** para llamadas, Meet y Cowork (LiveKit), con los textos de permiso
    en inglés y español.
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
cd movil && npm install && npx cap sync ios && npx cap open ios
```

En Xcode: elegir un iPhone del simulador y ▶︎. Para apuntar a un servidor local, cambiar
`server.url` solo en `ios/App/App/capacitor.config.json` (se regenera con `cap sync`).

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
  virtual office and time tracking — wherever you are.
- **Description:**

  > Maven is the workspace your company runs on. Sign in with the account your organization
  > provides and stay connected to your team from your iPhone.
  >
  > • Team messaging — direct and group chats, photos, files and voice messages.
  > • Calls and meetings — high-quality voice and video calls and scheduled meetings.
  > • Virtual office — join your team's rooms and see who is available.
  > • Time tracking — clock in, take breaks and clock out in a tap.
  > • Calendar and email — your company calendar and inbox in one place.
  > • Notifications — never miss a message, call or meeting.
  >
  > Your company's administrators manage accounts, permissions and settings. Maven requires an
  > account provided by your organization.

- **Keywords (100):** team chat,video meetings,virtual office,time clock,workplace,business,calendar,email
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
| Usage Data | Product Interaction (presencia y turno) |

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
> account: Settings → My account → Delete my account. Push notifications are used for messages
> and incoming calls.

### 8. Antes de mandar a revisión (Claude)

- Probar con la cuenta demo en el simulador: entrar, Messenger, llamada, Cowork y turno,
  reportar/bloquear, borrar cuenta (con una persona demo extra).
- Revisar que `https://app.maven-ai.me/.well-known/apple-app-site-association` responda JSON.
- Cargar las llaves de APNs en el **edificio** también y aplicar ahí la migración
  `20261201233000_reportar_y_bloquear` (en Kash ya está aplicada).

## Riesgos conocidos

- **Guía 4.2 (solo una web):** mitigado con avisos nativos, links universales, permisos y la
  pantalla sin conexión. Si Apple insiste, el siguiente paso es «Compartir a Maven» desde
  Fotos/Archivos (extensión para compartir).
- **Llamadas con la app cerrada:** suenan como aviso urgente, no como llamada de teléfono
  (CallKit/PushKit queda para una versión siguiente).
- **El ✓✓ de «entregado» en el teléfono** se marca al abrir la app, no al llegar el aviso.
- En el edificio, «admin de la empresa» usa `es_admin_o_dueno`: revisar cuando se cierre el
  aislamiento entre empresas.
