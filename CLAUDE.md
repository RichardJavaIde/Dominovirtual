@AGENTS.md

# Dominó multijugador con créditos

App web mobile-first de dominó con apuestas en créditos (PvP y contra La Casa).
Responder siempre en español. El usuario está aprendiendo: explicar el cómo y el porqué.

## Stack
Next.js (App Router) + React + TypeScript + Tailwind · Socket.io · PostgreSQL (Neon) + Prisma 6 · Auth.js v5 (Google) · Zod · Vitest.

## Convenciones
- **Dinero:** siempre `Decimal` (Prisma.Decimal), nunca `number`/float. Columnas `Decimal(14,2)`.
- **Créditos:** todo movimiento va en `prisma.$transaction` y crea una fila `Transaction` con `balanceAfter`. Usar `idempotencyKey` para evitar duplicados.
- **Servidor autoritativo:** reparto, jugadas, turnos, temporizadores y bot se ejecutan 100% en el servidor. El cliente nunca recibe fichas del rival ni del pozo.
- **Configuración:** valores (comisión, RTP, timeout, límites) se leen de `SystemConfig` (fila id=1) en cada partida; nunca hardcodear.
- **Snapshots:** guardar en `Match` el % de comisión aplicado y montos finales.
- **Lógica del dominó:** módulo puro en `src/domino/` (sin Prisma ni Socket.io) con tests Vitest.
- Prisma: importar el cliente desde `@/lib/prisma`. Auth desde `@/lib/auth`.
- Rutas protegidas `/admin`: verificar `session.user.role === "ADMIN"` en el servidor.

## Fases
1. Base y datos (esquema, seed, Auth Google, bono 10 créditos) ✔
2. Motor del dominó + bot + tests ✔ (src/domino/, 44 tests)
3. Tiempo real (Socket.io), bloqueo de créditos, desconexión, liquidación ✔ (src/server/, server.ts)
4. UI móvil + panel admin ✔ (4.1 base UI · 4.2 billetera · 4.3 admin dinero · 4.4 admin control · 4.5 lobby/salas · 4.6 tablero · 4.7 A sonidos y B robustez)
5. Pendiente (orden acordado): 4.7 C revisión final en iPhone → cifrado de cédulas/cuentas bancarias → aspecto legal (licencias de apuestas, privacidad) → Docker/VPS → Telegram (N2, admins) y luego WhatsApp. SMTP de Gmail opcional.

## Comandos
- `npm run dev` · `npm run build && npm start` · `npx prisma migrate dev|deploy` · `npm run seed` (o `npx prisma db seed`) · `npx prisma studio` · `npm test` · `npm run test:int` · `npm run lint`
- Siempre arrancar con `server.ts` (dev/start), nunca `next dev` directo.

## Motor del dominó (`src/domino/`)
- `tiles.ts` fichas/reparto/RNG · `game.ts` una mano (2 o 4 asientos, equipo = asiento % 2) · `match.ts` partida (1 mano, mejor de 3, a 100/200) · `bot.ts` La Casa (modos WIN/LOSE) · `quota.ts` cupo RTP · `view.ts` vista pública por asiento (único estado que viaja al cliente).
- Funciones puras e inmutables: `applyAction`/`applyMatchAction` devuelven estado nuevo. Importar todo desde `@/domino`.
- Tras cada mano el match queda en `between_hands`; el servidor llama `startNextHand`. Si hay `mustPass`, el servidor pasa automático.
- Empate (`outcome.kind === "DRAW"`) → reembolso íntegro sin comisión. `forfeitMatch(match, equipoPerdedor)` para desconexión vencida.
- El bot nunca lee manos ajenas ni el pozo (hay un test que lo comprueba).
- Tests: `npm test` (Vitest).

## Tiempo real y créditos (`src/server/`, `server.ts`)
- **Un solo proceso:** `server.ts` levanta Next + Socket.io en el mismo puerto (`npm run dev` / `npm start`). No usar `next dev` directo: no habría sockets. El listener `request` de Next se registra ANTES de adjuntar Socket.io.
- **Auth del socket:** el cliente pide `GET /api/socket-token` (requiere sesión) y lo manda en `auth.token` al conectar. Token HMAC con `AUTH_SECRET`, caduca en 60 s.
- **Eventos cliente→servidor:** `room:create`, `room:join`, `room:leave`, `game:action` (todos con ack `{ok, error?}`, validados con Zod). **Servidor→cliente:** `room:state` (snapshot completo para ese asiento), `room:closed`, `error:msg`.
- **`ledger.ts` es el ÚNICO módulo que mueve saldo de partidas** (`lockStakes`, `settleMatch`, `cancelMatch`). Idempotentes: reclaman el estado del Match con `updateMany` condicional.
- **HOUSE_FEE** se asienta con el ganador como monto negativo (su parte de la comisión): `BET_WIN` bruto + `HOUSE_FEE` negativo = neto. Total de comisiones = −SUM(HOUSE_FEE).
- **PvE:** La Casa pone una apuesta igual (pozo = 2×). Gana el jugador → cobra el pozo completo, sin comisión. `Match.houseWon` alimenta el RTP real.
- **Empate:** `BET_REFUND` íntegro, sin comisión. **Desconexión/abandono:** cuenta atrás `SystemConfig.disconnectTimeoutSec`; al vencer, `forfeitMatch` y el rival cobra (con comisión en PvP).
- **Reinicio del servidor:** `recoverInterruptedMatches()` reembolsa partidas WAITING/ACTIVE antes de aceptar jugadores.
- **Tests:** `npm test` (unitarios, rápidos) · `npm run test:int` (E2E con sockets reales contra la BD; crea y borra usuarios `@test.local`).
- Con `cacheComponents: true`: no usar `export const dynamic`; lo que lee la sesión va en `<Suspense>` (+ `await connection()` si hace falta).

## Temporizador de turno y equipos (Fase 3b)
- `SystemConfig.turnTimeoutSec` (45 por defecto, 0 = sin límite): si un humano no juega a tiempo pierde la MANO (`timeoutMatchHand`; rival suma las fichas del equipo que perdió). `MAX_CONSECUTIVE_TIMEOUTS = 2` turnos agotados sin jugar entre medias → pierde la PARTIDA (forfeit). El snapshot trae `turnDeadline` (ms, reloj del servidor; comparar con `serverTime`).
- `SystemConfig.pvpMinBet` (1 por defecto) reemplaza la constante. La config se lee con `getConfigCached()` (5 s) en rutas calientes; en tests llamar `resetConfigCache()` tras cambiarla.
- 2v2: `room:join {code, team?}` elige equipo; el creador reubica con `room:move {seat, team}` mientras la sala espera (equipo = asiento % 2, máx. 2 por equipo).

## Billetera: recargas, retiros, permisos (Fase 3c) — `src/server/wallet.ts`
- **1 crédito = 1 peso dominicano (RD$).** Bancos en `banks.ts` (Banreservas, Popular, BHD, Scotiabank, Santa Cruz).
- **Bono no retirable:** `User.bonusBalance` (siempre ≤ `balance`, CHECK en la BD). Retirable = `balance − bonusBalance`. El bono se gasta primero al apostar y, en reembolsos, vuelve como bono (`MatchPlayer.bonusLocked`). Ganancias y recargas son saldo real. `grantWelcomeBonus` suma a ambos.
- **Recarga:** usuario sube foto (`POST /api/deposits`, multipart) → `DepositRequest` PENDING → admin con `REVIEW_DEPOSITS` fija cuántos créditos acredita (`creditsApproved`, puede diferir de lo declarado) → `Transaction DEPOSIT`. Comprobantes en `STORAGE_DIR` (privado), tipo validado por firma; se sirven solo a su dueño o a un revisor (`GET /api/deposits/[id]/proof`).
- **Retiro:** requiere cuenta bancaria registrada (la valida el propio usuario; basta registrarla) y, si `withdrawRequiresDeposit`, ≥1 recarga aprobada. Al solicitar se RETIENE el monto (`WITHDRAW_HOLD`); admin con `REVIEW_WITHDRAWALS` marca pagado (+referencia; no mueve saldo) o rechaza (`WITHDRAW_RELEASE`); el usuario puede cancelar mientras esté pendiente. Los datos bancarios se copian a la solicitud (snapshot). Límites en SystemConfig: `minWithdrawal`, `maxWithdrawalPerRequest`, `maxWithdrawalPerDay` (ventana de 24 h), `minDeposit`, `maxDeposit`, `maxPendingDeposits`.
- **Permisos de admin configurables** (`permissions.ts`): `MANAGE_CREDITS, REVIEW_DEPOSITS, REVIEW_WITHDRAWALS, MANAGE_CONFIG, MANAGE_BANK_ACCOUNTS, VIEW_METRICS, MANAGE_ADMINS`. Se comprueban SIEMPRE en la BD (`requirePermission`), no solo en la sesión. Nadie atiende sus propias solicitudes ni se ajusta su saldo/permisos. `npx tsx prisma/promote-admin.ts correo` da ADMIN con todos los permisos.
- **Toda acción de admin** deja `AuditLog`. Solicitudes se reclaman con `updateMany` condicional (no se atienden dos veces); retiros se serializan por usuario con `pg_advisory_xact_lock`.
- **Correos** (`mailer.ts`, nodemailer/SMTP, ver `.env.example`): al usuario en cada cambio de estado y a los admins con el permiso al llegar una solicitud. Fire-and-forget: un fallo de correo nunca rompe una operación de dinero. Todo texto de usuario/admin se escapa.
- Edición de config desde el panel: `updateSystemConfig` (valida rangos y coherencia min ≤ max). `setAdminAccess` asigna rol/permisos (con `pg_advisory_xact_lock` y la salvaguarda "siempre queda un admin con `MANAGE_ADMINS`"). La UI (Fase 4) son server actions y rutas `/api` sobre estas funciones.

## Fase 4: UI móvil, panel admin y tablero

### Patrones de la app (Next 16 con `cacheComponents`)
- Mobile-first, tema verde fieltro + marfil/dorado, un solo layout `max-w-md`. Componentes base en `components/ui.tsx` (Button, Card, Input, Badge, Spinner); todo lo tocable mide ≥ 44 px.
- Lo que lee sesión o BD va dentro de `<Suspense>` propio (+ `await connection()` si hace falta). Páginas admin: `requireAdmin(permission?)` (`lib/admin-guard.ts`) y comprobación real en BD (`requirePermission` / `requireAnyPermission` en `server/permissions.ts`); un usuario sin permiso que entra por URL es redirigido a home.
- Con cacheComponents el estado cliente persiste al navegar (Activity): **resetear formularios tras éxito** antes de salir.
- ESLint `react-hooks/set-state-in-effect`: nunca `setState` síncrono dentro de un `useEffect`; solo desde callbacks de temporizadores, observadores o eventos (ver `use-countdown.ts`).
- Providers (en `(app)/layout.tsx`): `UserProvider` → `SocketProvider` (una sola conexión; `auth` es función para pedir token nuevo en cada reconexión) → `NotificationsProvider` → `RoomProvider` → `AppShell` (cabecera con saldo y campana, `RoomBanner`, navegación inferior, `LiveRefresh` y `RoomBalanceRefresh` que hacen `router.refresh()` al llegar avisos y en cada cambio de estado de la sala para actualizar el saldo).
- Listas con búsqueda/filtros: paginación por cursor (`PAGE_SIZE = 15`, `Page<T> = {items, nextCursor}`), filtros aplicados en la consulta del servidor; componentes reutilizables `SearchBar`, `FilterChips` (flex-wrap), `useDebounced` en `components/filters.tsx`. "Hoy" = medianoche de República Dominicana (UTC−4), `lib/date-range.ts`.
- Errores `/api/*`: usar `apiError(source, e, userId)` (`server/error-report.ts`): guarda un `AuditLog` con acción `SYSTEM_ERROR` (entity `System`, `entityId` = código `E-XXXXXX`, datos: ruta/tipo/mensaje recortado/stack corto; actor `system` si no hay usuario) y responde 500 con el código. El admin lo ve en Admin → Auditoría → filtro "Errores del sistema". En el cliente, `readApiError`/`errorText` (`lib/api-error.ts`) muestran el mensaje real. Hay `app/error.tsx` y `app/not-found.tsx`.
- Etiquetas legibles en `lib/*-labels.ts` (`audit-labels`, `game-labels`, `permission-labels`, `wallet-labels`); los mensajes al usuario van en español.

### Panel admin (`/admin/*`)
- Páginas: hub, `deposits`, `withdrawals`, `accounts`, `config`, `metrics`, `audit`, `users`, `users/[id]`. Rutas `/api/admin/audit|queue|users` (paginadas) y `/api/wallet/history`, `/api/notifications`, `/api/deposits`.
- Server: `admin-queries.ts` (colas + contadores), `admin-control.ts` (`getConfigForAdmin`, `getMetrics(adminId, period?)` con desglose por día, `getAuditPage`; el periodo de Métricas viaja en la URL `?desde&hasta` o `?mes` y se resuelve con `resolvePeriod` de `lib/date-range.ts`, días en hora RD, máx. 366), `admin-users.ts` (`getUsersPage`, `getUserDetail`: cada bloque de la ficha depende del permiso de quien mira; sin datos bancarios), `wallet-history.ts`.
- Acciones de dinero y de config en `server/wallet.ts` (`manualAdjust`, `updateSystemConfig`, `setAdminAccess`, `audit()`); server actions en `app/(app)/admin/actions.ts`.

### Notificaciones (`server/notify.ts`)
Capa `notify({to, type, title, lines})`: bandeja interna (`Notification` + evento socket `notification:new`) + correo de respaldo; canales extra se añaden en `CHANNELS` (Telegram y WhatsApp pendientes). `drainNotify()` espera los envíos pendientes (tests/scripts).

### Salas y partida en el servidor (`server/rooms.ts`, `socket.ts`)
- Eventos cliente→servidor: `room:create`, `room:join {code, team?}`, `room:move`, `room:leave`, `room:sync`, `game:action`, `lobby:watch/unwatch`. Servidor→cliente: `room:state` (snapshot por asiento), `room:closed {reason}`, `error:msg`, `lobby:rooms`, `notification:new`. Todos con ack `{ok, error?}` y Zod; `GameError` = mensaje seguro para el usuario, cualquier otro error pasa por `reportError`.
- `createRoom`: PvE siempre 1 vs 1 (pot = apuesta × (humanos+1)); la **meta y los bonos (doble seis, paso corrido, capicúa; desactivados por defecto, se activan con casilla + puntos en el formulario) se eligen** también contra La Casa (una mano, mejor de 3, 100, 200). Salas privadas (`isPrivate`) no salen en el lobby; salas en espera caducan (`waitingTtlMs`, `expiresAt`). `listOpenRooms()` + `lobbyChanged()` (throttle 100 ms) alimentan el lobby en vivo.
- Snapshot (`RoomSnapshot`): `status`, `players[]` (con `team`, `connected`, `disconnectDeadline`), `turnDeadline`, `nextHandAt` (cuándo arranca la siguiente mano), `startsAt` (fin de la presentación de inicio), `view` (vista pública), `result`, `serverTime`. Los tiempos del cliente siempre se comparan con `serverTime`, no con el reloj del teléfono.
- **Presentación de inicio:** `lib/game-intro.ts` (`INTRO`: vsAt, potAt, countAt 3-2-1, goAt, totalMs 6000, dealAt) es la línea de tiempo compartida por servidor, pantalla y sonido. El servidor fija `room.playableAt = ahora + timing.introMs` al arrancar la primera mano: `handleAction` rechaza jugadas ("La partida empieza en un momento…") y `scheduleAuto` retrasa bot, pase automático y reloj de turno hasta entonces. En tests se pone `introMs: 0` con `setTiming`.
- `timing` (`setTiming` en tests): `botDelayMs`, `passDelayMs`, `nextHandDelayMs`, `introMs`, `waitingTtlMs`, `closedRoomKeepMs`, `settleRetryMs`.

### Tablero y pantalla de juego (`components/`, `lib/`)
- `HandState.board` va ordenado izquierda→derecha; `leftPlays` (fichas puestas por la izquierda) = índice de la primera ficha jugada → `PublicView.anchor`. `legalMoves` con mesa vacía da side "right". `DRAW` = con pozo, `BLOCK` = sin pozo.
- `lib/board-layout.ts` (`layoutBoard`/`fitBoard`, puro y con tests): serpiente sin scroll; la primera ficha queda fija en el centro de la fila 0; ficha acostada 2u×u, doble de pie u×2u, cada giro es una ficha "gancho" de pie que toca el final de una fila y el comienzo de la siguiente (cadena continua); reglas de la mesa real: **un doble siempre va cruzado a la dirección de la cadena y se une por sus lados largos** (de pie en las filas, acostado en las columnas de giro, nunca es gancho, nunca se gira desde su punta). Cada giro es una columna: gancho de pie → (doble acostado → ficha de pie)* → la fila nueva cuelga del final de la columna. Si un doble llega al borde sin sitio, se adelanta el giro a una ficha anterior (`forced`, recálculo del brazo); `perfect=false` si hubo que girar al costado de un doble, y `fitBoard` prueba fichas más pequeñas antes de aceptarlo. Test con 600 mesas aleatorias; las filas que invierten el sentido dibujan la ficha con `flip`. `fitBoard` reduce el tamaño hasta que cabe.
- `domino-tile.tsx` (SVG: marfil con degradado, sombra, pivote dorado; estados normal/playable/dim/selected), `game-table.tsx` (ResizeObserver + `fitBoard`), `game-screen.tsx` (Board: barra superior con marcador/meta/pozo, rivales, mesa, acciones en 2 toques, `TurnBar`, `GameMenu` con silencio y abandonar, `MyHand`, `StartIntro` con cuenta atrás), `game-seats.tsx` (`TopSeat`, `SideSeat` para 2 vs 2, cuenta atrás de desconexión), `hand-result-sheet.tsx` (`HandSummaryBlock`: qué pasó, **¿Por qué?** con números, bonos, fichas reveladas; `HandResultSheet` entre manos con `nextHandAt`), `finish-screen.tsx` (confeti, contador de premio, marcador final y resumen de la última mano), `connection-overlay.tsx` ("Reconectando…" tras 1,5 s sin socket).
- `lib/hand-result.ts` (`describeHandResult`, `explainHandResult`, `teamPips`, etiquetas de bonos) con tests. Layout de rivales con `opponentPosition` (`lib/domino-ui.ts`).
- Animaciones CSS puras en `globals.css` (`anim-*`), todas con `prefers-reduced-motion`.
- **Sonido** (`lib/sound.ts`, `components/use-game-sounds.ts`): Web Audio sin archivos; `playSound(name, delayMs)` programa en el reloj del audio (no con `setTimeout`) para sincronizar con las animaciones (`DEAL_STEP_MS`, `DEAL_LAND_MS`). `initSound()` se llama desde `AppShell`: iOS solo activa el audio tras un toque previo. Silencio guardado en `localStorage` (`domino:muted`, `useMuted`). Vibración con `vibrate()` (solo Android). El título de la pestaña avisa del turno si está en segundo plano.

### Despliegue y entorno
- **Vercel NO sirve** (Socket.io necesita un proceso persistente y los comprobantes usan disco). Opciones: VPS/Railway/Render/Fly con volumen para `STORAGE_DIR`, o un Cloudflare Tunnel desde la PC para demos.
- Detrás de proxy/túnel el `.env` necesita `APP_URL`, **`AUTH_URL`** (sin ella: `redirect_uri_mismatch`) y `AUTH_TRUST_HOST=true`; en `next.config.ts` está `allowedDevOrigins` con el dominio del túnel (solo para `npm run dev`). La URI `https://DOMINIO/api/auth/callback/google` debe estar registrada en Google Cloud (y los amigos como usuarios de prueba si está en modo Prueba).

### Pruebas
- `npm test`: unitarias (motor, bot, board-layout, hand-result, domino-ui, date-range…). `npm run test:int`: `game.int.test.ts`, `wallet.int.test.ts` y `error-report.int.test.ts` contra la BD REAL (crean/borran usuarios `@test.local`; `beforeAll` fija `welcomeBonus: 10` y timeout global de 30 s en `vitest.config.mts`). ~2,5 min.
- `scripts/dev-bots.ts CODIGO [n] [url]` mete bots (`bot1..3@dev.local`) en una sala para probar 2 vs 2 sin más gente; `scripts/dev-approve-deposit.ts`, `scripts/test-mail.ts`. Solo desarrollo.

### Convenciones de trabajo con el usuario (Richard)
- Responder en español, explicar el cómo y el porqué; es un aprendiz guiado por fases.
- Planificar antes de programar y esperar su visto bueno en cada etapa (correcciones y ajustes visuales se hacen directo). Richard ejecuta los comandos y tests él mismo: darle los comandos, no ejecutarlos por él salvo comprobaciones ligeras (tsc, eslint, tests unitarios).
- Entorno Windows 11 + PowerShell; el cwd no siempre es la raíz del proyecto.
