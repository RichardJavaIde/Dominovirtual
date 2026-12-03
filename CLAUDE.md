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
4. UI móvil + panel admin

## Comandos
- `npm run dev` · `npx prisma migrate dev` · `npx prisma db seed` · `npx prisma studio` · `npm test`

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
- Edición de config desde el panel: `updateSystemConfig` (valida rangos y coherencia min ≤ max). `setAdminAccess` asigna rol/permisos. UI en la Fase 4 (server actions sobre estas funciones).
