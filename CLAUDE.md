# Maven — cómo se trabaja en este repositorio

Maven es el CRM interno de la agencia: Messenger, Cowork y Meet, Correo (Zoho), Oficina (documentos, calendario, Drive sobre el NAS), Chatters, Closers, Creadoras y Portal de creadoras, Promolog, Finanzas y RRHH. Frontend en `frontend/` (React + Vite + Tailwind + Supabase), base y edge functions en `supabase/`, servicios aparte en `servicios/` e `infra/`. Producción es `app.maven-ai.me`.

## Quién decide

- Las decisiones de producto, prioridades, precios y textos públicos las toma **Alvaro (ASM Tech, cuenta GitHub `ASM-TECH-MIAMI`)**, administrador actual del proyecto.
- **Velocidad primero.** Lo chico se hace directo y se muestra el resultado ya en vivo. Lo técnico se decide y se reporta, sin rondas de propuestas.
- **Cómo va un cambio que pide Alvaro (en este orden):**
  1. **Preguntas al inicio** solo si hay una decisión real de negocio (qué mensaje, para quién, qué va primero), todas juntas y cortas. Si el cambio es obvio (una palabra, un color ya indicado), **no se pregunta: se hace**. Nada técnico se pregunta.
  2. Con las respuestas, **se hace, se verifica (proporcional, ver abajo) y se sube a producción en una sola pasada**. No se corre todo por costumbre, no se pide confirmación al final ni se muestran variantes para elegir después de hecho: lo que se eligió es lo que sale.
  3. Se reporta con la **vista previa** y el aviso de que ya subió. Solo se **espera y confirma producción real** en cambios riesgosos (login, dinero, migraciones, varias áreas): la guarda de push a `main` avisa si algo rompe, no hace falta hacerle de niñera al deploy.
  - Lo único que se devuelve a Alvaro es lo que el sistema no permite hacer desde aquí (claves, borrado de datos), con el paso exacto.
- Los borradores para los grupos de WhatsApp u otros canales del equipo se entregan a Alvaro; nadie publica por él.

## Idioma

- Español neutro en todo: interfaz, comentarios, commits, PRs y respuestas. **Sin voseo**: se conjuga con «tú» (tienes, quieres, mira), nunca con «vos». Sin palabras en inglés cuando hay una en español.
- Texto nuevo de interfaz va por `t()` de `useLanguage()`, con la clave en el archivo de su módulo en `frontend/src/lib/i18n/` como `"clave": { es, en }`. Hay un freno (`sinEspanolNuevo.test.ts`) que rechaza español a mano en archivos nuevos.
- **Maven va en 6 idiomas** (inglés principal, español, alemán, francés, italiano, portugués; `frontend/src/lib/idiomas.ts`). Solo se escriben `es` y `en`; los otros cuatro los llena `npm run traducir` (Gemini) en `frontend/src/locales/<idioma>.json`, y en CI lo hace solo el workflow `traducir-idiomas` al subir a `main`. Lo que falte se muestra en inglés. La app baja solo el paquete de su idioma (`lib/i18n.ts` → `cargarIdioma`); el diccionario completo vive en `lib/diccionario.ts` y solo lo leen las pruebas.

## Git y despliegue (flujo rápido)

- `origin` es **`ASM-Media-Group-LLC/maven-crm`**. Haz `git fetch` y trabaja sobre `origin/main`.
- **Cambio chico o mediano (un área, sin migraciones): commit directo a `main` y push.** Al entrar a `main`, Dokploy despliega el frontend solo (~1 min); verifica el deploy abriendo la página, no mirando solo el bundle.
- **Cambio grande o riesgoso** (varias áreas, migraciones, autenticación, dinero): rama corta + PR, y auto-merge del monitor o el clic de Alvaro. Agrega una guarda (test) cuando el defecto pueda volver.
- Si el clasificador de seguridad bloquea el push directo a `main`, cae a PR con auto-merge; no te atasques ahí.
- Las edge functions las despliega el CI; las migraciones se aplican por el MCP de Supabase (o editor SQL) y se commitean en `supabase/migrations/`.
- **App de iPhone** (`movil/`, Capacitor): lleva sus pantallas adentro y solo las suyas (Messenger, llamadas, Meet, Cowork, calendario, correo); ya no abre app.maven-ai.me. Un cambio en esas pantallas llega al iPhone solo con una versión nueva en Apple, y toda función nueva ahí va también en la ficha de la tienda (Apple la rechazó por funciones ocultas). Lo que entra: `frontend/src/appIphone/App.tsx`; armarla: `npm run sync` en `movil/`. Pasos: `docs/app-iphone.md`.
- Worktrees (`git worktree add /tmp/wt-tarea -b rama origin/main && ln -s $PWD/node_modules /tmp/wt-tarea/node_modules`): solo cuando hay varias sesiones trabajando a la vez; no son obligatorios.

## Verificación (proporcional al cambio)

- **Antes de CUALQUIER push que vaya a un PR o a `main`: `npm run antes-de-subir`** (28/11/2026, Alvaro: «siempre falla… chequea algo para que no siga fallando»). Corre lo mismo que la guarda de GitHub (suite ENTERA de vitest, filtro de lecturas, tsc contra origin/main y build). Si dice «NO SUBAS», no se sube. Correr solo los tests del área NO basta: la guarda corre todo y una prueba vieja de otra carpeta que lee el mismo archivo falla recién allá. `-- --rapido` (sin build) solo para iterar.
- **Texto, color o copy chico:** basta `npm run build` (que compile). No se corren tipos ni suite: la guarda de push a `main` es la red.
- **UI o lógica de un área:** `npm run build` + los tests de esa área (`npx vitest run src/test/<área>`), más la guarda nueva si se agregó.
- **Cambios grandes o transversales:** la suite completa `npx vitest run src/test` (lee las dos líneas «Test Files» y «Tests»; `expresiones`, `personalizados/filtros` y `CallControls` son flaky bajo carga) y `npx tsc --noEmit -p tsconfig.app.json` **desde la raíz** sin sumar errores a los ~219 preexistentes (el `tsc` del `package.json` no revisa nada).
- Las guardas leen fuentes con `import.meta.glob(ruta literal, { query: "?raw", import: "default", eager: true })`: ruta y opciones **literales**. No uses `node:fs` ni `process` en tests: el tsconfig no trae tipos de Node.
- Cambios de interfaz: renderiza y mira antes de subir (Chrome headless sirve para mocks; en producción, mide el DOM). Prueba los colores derivados de la skin con un primario oscuro y en tema claro, no solo con el coral.

## Datos y producción (se mantiene: protege el negocio)

- La base de Supabase es **producción**. `execute_sql` del MCP salta la RLS. No escribas sobre cuentas reales para probar, no insertes notificaciones de prueba (disparan push reales) y nunca entres ni manejes contraseñas: solo `reset_password` desde `admin-user-actions`.
- Las cuentas no se borran: van a la papelera 30 días (`profiles.deleted_at`).
- Nunca publiques en los grupos de WhatsApp del equipo: se entregan borradores a Alvaro y él decide.
- PostgREST devuelve `[]` cuando no hay filas y `null` cuando la petición falló. **Un fallo no es «vacío»**: no muestres «no hay nada» ante un error, dilo y ofrece reintentar. Lo mismo con permisos: si la consulta de permisos falla, no se concluye «sin permisos».
- Canales de realtime en el frontend: siempre por `useCanalQueRevive` (nombre versionado, revive en CLOSED). Un `.channel()` con nombre fijo y `.subscribe()` a secas muere en silencio.
- Políticas RLS: envuelve `auth.uid()` en `(select auth.uid())`; `ALTER POLICY`, nunca `DROP` + `CREATE`.

## Estilo de entrega

- Resultados visibles y rápidos: lo chico se hace y se sube; no se acumulan rondas de propuestas.
- Al terminar, cuenta qué pasaba, qué cambió y cómo probarlo, en palabras simples.
