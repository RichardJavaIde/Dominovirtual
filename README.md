# 🎲 Dominó multijugador con créditos

Aplicación web **mobile-first** para jugar dominó en tiempo real, solo o contra otros jugadores, apostando **créditos** (1 crédito = RD$ 1). Incluye billetera con recargas y retiros, un panel de administración con permisos configurables y un servidor autoritativo: el reparto, las jugadas, los turnos y el bot se ejecutan siempre en el servidor, y el cliente nunca recibe las fichas del rival.

> **Estado:** en desarrollo activo. Las Fases 1–4 están completas y probadas; faltan el cifrado de datos sensibles, el aspecto legal y el despliegue en producción (ver [Hoja de ruta](#-hoja-de-ruta)).
> **Aviso:** los créditos usados en pruebas y demos **no son dinero real**. Antes de operar con dinero real hay que resolver la parte legal (licencias de apuestas) y de protección de datos de tu jurisdicción.

---

## 📑 Índice

1. [Características](#-características)
2. [Tecnologías](#-tecnologías)
3. [Requisitos previos](#-requisitos-previos)
4. [Instalación y puesta en marcha](#-instalación-y-puesta-en-marcha)
5. [Variables de entorno](#-variables-de-entorno)
6. [Scripts disponibles](#-scripts-disponibles)
7. [Cómo se juega](#-cómo-se-juega)
8. [Billetera: recargas y retiros](#-billetera-recargas-y-retiros)
9. [Panel de administración](#-panel-de-administración)
10. [Arquitectura](#-arquitectura)
11. [Estructura del proyecto](#-estructura-del-proyecto)
12. [Modelo de datos](#-modelo-de-datos)
13. [Pruebas](#-pruebas)
14. [Seguridad](#-seguridad)
15. [Compartir una demo con amigos (túnel de Cloudflare)](#-compartir-una-demo-con-amigos-túnel-de-cloudflare)
16. [Despliegue](#-despliegue)
17. [Solución de problemas](#-solución-de-problemas)
18. [Hoja de ruta](#-hoja-de-ruta)
19. [Contribuir](#-contribuir)
20. [Licencia](#-licencia)

---

## ✨ Características

### Juego
- **Modos:** contra otros jugadores (PvP) o contra **La Casa** (bot), en **1 vs 1** y **2 vs 2** (equipos por asiento).
- **Reglas:** *sin pozo* (si no tienes ficha, pasas; estilo dominicano) o *con pozo* (robas hasta poder jugar).
- **Metas:** una mano, mejor de 3, 100 puntos o 200 puntos, también contra La Casa.
- **Bonos de puntos configurables por sala (PvP):** salir con el doble seis, paso corrido y capicúa.
- **Salas:** públicas (aparecen en el lobby en vivo) o privadas (por código), con sala de espera, elección de equipos en 2 vs 2 y caducidad automática.
- **Tablero profesional:** la mesa se dibuja en *serpiente*, con fichas de giro en las esquinas, dobles de pie y todo a la vista sin desplazarse.
- **Ambiente de casino:** presentación de inicio con cuenta atrás (nadie puede jugar hasta que termina, validado en el servidor), reparto animado, sonidos sintetizados con Web Audio, vibración, confeti y contador de premio al ganar.
- **Fin de mano explicado:** ventana con las fichas reveladas, los puntos y el *porqué* de la victoria o la derrota.
- **Robustez:** reconexión automática conservando la partida, cuenta atrás de desconexión, temporizador de turno (pierde la mano al agotarse) y reembolso automático si el servidor se reinicia a mitad de partida.

### Billetera
- Saldo en vivo, historial con filtros y paginación.
- **Recargas** con foto del comprobante; el admin decide cuántos créditos acredita.
- **Retiros** con cuenta bancaria propia (Banreservas, Popular, BHD, Scotiabank, Santa Cruz) y límites configurables.
- **Bono de bienvenida** jugable pero **no retirable**.

### Administración
- Colas de recargas y retiros con búsqueda y filtros.
- Cuentas bancarias de la plataforma.
- Usuarios, ajuste manual de créditos y **permisos configurables** por administrador.
- Configuración del sistema (comisión, RTP de La Casa, tiempos, límites…) editable sin tocar código.
- Métricas, **auditoría** de toda acción administrativa y **registro de errores del sistema** con código de referencia.

### Avisos
- Campana de notificaciones en vivo (bandeja interna) + correo de respaldo. Telegram y WhatsApp están previstos.

---

## 🧰 Tecnologías

| Capa | Tecnología |
|---|---|
| Framework | [Next.js 16](https://nextjs.org) (App Router, `cacheComponents`) + React 19 + TypeScript |
| Estilos | Tailwind CSS 4 |
| Tiempo real | [Socket.io](https://socket.io) en el mismo proceso que Next (`server.ts`) |
| Base de datos | PostgreSQL ([Neon](https://neon.tech)) + [Prisma 6](https://www.prisma.io) |
| Autenticación | [Auth.js v5](https://authjs.dev) con Google |
| Validación | [Zod](https://zod.dev) |
| Correo | Nodemailer (SMTP) |
| Pruebas | [Vitest](https://vitest.dev) (unitarias e integración con BD real) |

---

## ✅ Requisitos previos

- **Node.js 22** o superior y **npm**.
- Una base de datos **PostgreSQL** (se recomienda un proyecto de [Neon](https://neon.tech)).
- Credenciales **OAuth de Google** (Google Cloud Console → APIs y servicios → Credenciales).
- *(Opcional)* una cuenta SMTP (por ejemplo Gmail con contraseña de aplicación) para los correos.

---

## 🚀 Instalación y puesta en marcha

```bash
# 1. Clona e instala
git clone <URL-DE-TU-REPOSITORIO>
cd domino
npm install

# 2. Configura el entorno
cp .env.example .env        # en PowerShell: Copy-Item .env.example .env
# edita .env con tus valores (ver sección siguiente)

# 3. Crea las tablas y la configuración inicial
npx prisma migrate deploy   # (en desarrollo también sirve: npx prisma migrate dev)
npm run seed

# 4. Arranca
npm run dev                 # http://localhost:3000
```

### Tu primer administrador
1. Entra a la app con Google una vez, para que se cree tu usuario.
2. Dale rol de administrador con todos los permisos:
   ```bash
   npx tsx prisma/promote-admin.ts tu-correo@gmail.com
   ```
3. Recarga la página: aparecerá la pestaña **Admin**.

### Configurar Google OAuth
En Google Cloud Console, en tu cliente OAuth:
- **Orígenes autorizados de JavaScript:** `http://localhost:3000`
- **URI de redirección autorizados:** `http://localhost:3000/api/auth/callback/google`

Si la pantalla de consentimiento está en modo *Prueba*, añade los correos de quienes vayan a entrar como **usuarios de prueba**.

> ⚠️ Arranca siempre con `npm run dev` / `npm start` (que ejecutan `server.ts`). **No uses `next dev` directamente**: no habría Socket.io y no funcionarían las partidas.

---

## 🔐 Variables de entorno

Copia `.env.example` a `.env`. **Nunca subas `.env` a git** (ya está en `.gitignore`).

| Variable | Obligatoria | Descripción |
|---|---|---|
| `DATABASE_URL` | Sí | Cadena de conexión de PostgreSQL (`?sslmode=require` en Neon). |
| `AUTH_SECRET` | Sí | Secreto de Auth.js y de los tokens del socket. Genera uno con `npx auth secret`. |
| `AUTH_GOOGLE_ID` | Sí | ID de cliente OAuth de Google. |
| `AUTH_GOOGLE_SECRET` | Sí | Secreto del cliente OAuth de Google. |
| `APP_URL` | Sí | URL pública de la app (se usa en los enlaces de los correos). |
| `AUTH_URL` | En producción / túnel | URL pública que usa Auth.js para construir la dirección de retorno de Google. **Sin ella, detrás de un proxy o túnel da `redirect_uri_mismatch`.** |
| `AUTH_TRUST_HOST` | En producción / túnel | `true` cuando la app está detrás de un proxy (Cloudflare, Nginx…). |
| `STORAGE_DIR` | Sí | Carpeta **privada** donde se guardan los comprobantes de recarga (`./storage` por defecto). En Docker, debe ser un volumen persistente. |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` | No | Servidor de correo. Sin `SMTP_HOST`, los correos solo se imprimen en consola. |
| `MAIL_FROM` | No | Remitente de los correos. |
| `PORT` | No | Puerto del servidor (3000 por defecto). |

Ejemplo para exponer la app con un dominio propio:

```env
APP_URL=https://domino.tudominio.com
AUTH_URL=https://domino.tudominio.com
AUTH_TRUST_HOST=true
```

---

## 📜 Scripts disponibles

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo (Next + Socket.io). |
| `npm run build` | Compila la app para producción. |
| `npm start` | Arranca en modo producción (requiere `npm run build` antes). |
| `npm run seed` | Crea la fila de configuración inicial (`SystemConfig`) sin pisar cambios existentes. |
| `npm test` | Pruebas unitarias (rápidas, sin BD). |
| `npm run test:int` | Pruebas de integración contra la **BD real** (sockets, créditos, panel admin). |
| `npm run lint` | ESLint. |
| `npx prisma migrate dev` | Crea/aplica migraciones en desarrollo. |
| `npx prisma migrate deploy` | Aplica migraciones pendientes (producción). |
| `npx prisma studio` | Explorador visual de la base de datos. |
| `npx tsx prisma/promote-admin.ts <correo>` | Convierte a un usuario en administrador con todos los permisos. |

### Scripts de desarrollo (`scripts/`)
> Solo para desarrollo; se niegan a correr en producción (los de bots y recargas).

| Script | Uso |
|---|---|
| `npx tsx scripts/dev-bots.ts CODIGO [cantidad] [url]` | Mete bots en tu sala (por ejemplo para probar 2 vs 2 sin más personas). |
| `npx tsx scripts/dev-approve-deposit.ts correo [créditos]` | Aprueba la última recarga pendiente de un usuario saltándose el panel. |
| `npx tsx scripts/test-mail.ts correo` | Envía un correo de prueba para validar el SMTP. |

---

## 🎮 Cómo se juega

1. **Entra con Google.** Recibes un bono de bienvenida (por defecto 10 créditos, jugable pero no retirable).
2. **Lobby (`/play`):** ve las salas públicas en espera, únete con un código o crea la tuya.
3. **Crear sala (`/play/new`):** elige modo (jugadores o La Casa), formato, meta, regla, apuesta y los bonos de puntos (doble seis, paso corrido y capicúa; se activan uno a uno y valen lo que elijas).
4. **Sala de espera:** comparte el código (hay botón para WhatsApp). En 2 vs 2 el creador reparte los equipos.
5. **Partida:** al completarse la sala empieza la presentación con cuenta atrás; después se reparten las fichas. Toca una ficha y confirma el extremo para jugarla; si no tienes jugada, robas o pasas.
6. **Fin:** se liquida el pozo y se actualiza tu saldo.

### Reglas de pago
- **PvP:** el pozo se reparte entre el equipo ganador menos una **comisión de la casa** (2 % por defecto, editable).
- **Contra La Casa:** La Casa pone una apuesta igual. Si ganas, cobras el pozo completo **sin comisión**. La Casa ajusta su dificultad según el **RTP** (retorno al jugador) configurado.
- **Empate:** se devuelve la apuesta íntegra, sin comisión.
- **Abandono o desconexión:** si no vuelves antes de que termine la cuenta atrás, pierdes la partida y el rival cobra.
- **Tiempo de turno:** si no juegas a tiempo, pierdes la **mano**; dos turnos agotados seguidos, pierdes la **partida**.

### Puntuación
- **Dominó:** el ganador suma los puntos de las fichas que quedaron a los demás.
- **Mesa trancada:** gana el equipo con menos puntos en fichas.
- **Bonos** (puntos extra definidos por el creador de la sala): doble seis de salida, paso corrido y capicúa.

---

## 💰 Billetera: recargas y retiros

**1 crédito = 1 peso dominicano (RD$).**

### Recargas
1. El usuario elige una cuenta bancaria de la plataforma, transfiere y sube la **foto del comprobante** (`/wallet/deposit`).
2. Queda como *pendiente*. Un administrador con el permiso `REVIEW_DEPOSITS` la revisa y **define cuántos créditos acredita** (puede diferir de lo declarado) o la rechaza con motivo.
3. El usuario recibe un aviso en la campana y por correo.

Los comprobantes se guardan en `STORAGE_DIR` (privado) y solo los ven su dueño y quienes pueden revisar recargas.

### Retiros
1. El usuario registra su cuenta bancaria (una sola) y solicita el retiro (`/wallet/withdraw`).
2. Al solicitar, el monto se **retiene** de inmediato.
3. Un administrador con `REVIEW_WITHDRAWALS` lo marca **pagado** (con referencia) o lo **rechaza** (el monto vuelve al saldo). El usuario puede cancelarlo mientras esté pendiente.

Solo se puede retirar el **saldo retirable** (`balance − bonusBalance`). Límites editables: mínimo, máximo por solicitud, máximo por día, y si se exige haber hecho al menos una recarga aprobada.

---

## 🛡️ Panel de administración

Disponible en `/admin` para usuarios con rol `ADMIN`. Cada pantalla exige un **permiso** que se comprueba siempre en la base de datos:

| Permiso | Qué permite |
|---|---|
| `REVIEW_DEPOSITS` | Atender la cola de recargas. |
| `REVIEW_WITHDRAWALS` | Atender la cola de retiros. |
| `MANAGE_BANK_ACCOUNTS` | Crear y editar las cuentas bancarias de la plataforma. |
| `MANAGE_CREDITS` | Ajustar créditos de un usuario a mano (con motivo). |
| `MANAGE_CONFIG` | Editar la configuración del sistema. |
| `VIEW_METRICS` | Ver métricas. |
| `MANAGE_ADMINS` | Asignar roles y permisos, y ver la auditoría y los errores del sistema. |

Reglas de seguridad: nadie atiende sus propias solicitudes ni se ajusta su saldo o permisos, y siempre debe quedar **al menos un administrador con `MANAGE_ADMINS`**.

### Configuración editable (`/admin/config`)
RTP de La Casa, comisión PvP, tiempo por turno, espera por desconexión, apuestas mínimas y máximas, bono de bienvenida, límites de recargas y retiros, y exigencia de recarga previa para retirar. Los cambios se aplican de inmediato y quedan en la auditoría.

### Auditoría y errores del sistema (`/admin/audit`)
Toda acción administrativa queda registrada (quién, cuándo, qué y el antes/después). Los **errores internos** inesperados también se guardan, con un código `E-XXXXXX` que se le muestra al usuario afectado. El administrador lo busca con el filtro **«Errores del sistema»** y ve la ruta, el mensaje técnico y el inicio del *stack*, sin datos del usuario.

---

## 🏗️ Arquitectura

```
Navegador (React, Socket.io-client)
        │  HTTP (páginas, API)   │  WebSocket (partidas en vivo)
        ▼                        ▼
   ┌──────────────── server.ts (un solo proceso) ────────────────┐
   │  Next.js (App Router)        Socket.io (src/server/socket)  │
   │        │                              │                     │
   │        └──────────┬───────────────────┘                     │
   │                   ▼                                         │
   │   RoomManager (rooms.ts) ── motor puro (src/domino)         │
   │                   ▼                                         │
   │   ledger.ts (ÚNICO que mueve saldo de partidas)             │
   └───────────────────┬─────────────────────────────────────────┘
                       ▼
               PostgreSQL (Prisma)
```

Principios de diseño:

- **Servidor autoritativo.** Reparto, jugadas, turnos, temporizadores y bot viven en el servidor. El cliente solo recibe una *vista pública* por asiento (`src/domino/view.ts`): nunca las fichas del rival ni del pozo.
- **Motor puro.** `src/domino/` no depende de Prisma ni de Socket.io: son funciones inmutables con pruebas. El bot tampoco lee manos ajenas (hay una prueba que lo verifica).
- **Dinero con `Decimal`**, nunca `float`. Todo movimiento va en una transacción y crea una fila `Transaction` con `balanceAfter` e **idempotencia** (`idempotencyKey`).
- **`ledger.ts` es el único módulo que mueve saldo de partidas** (`lockStakes`, `settleMatch`, `cancelMatch`). Las operaciones son idempotentes y se protegen contra la doble ejecución con actualizaciones condicionales y bloqueos de Postgres.
- **Configuración en BD.** Comisiones, RTP, tiempos y límites se leen de `SystemConfig` (fila `id = 1`); nada hardcodeado.
- **Recuperación.** Al arrancar, `recoverInterruptedMatches()` reembolsa las partidas que quedaron a medias por un reinicio.
- **Autenticación del socket.** El cliente pide un token firmado con HMAC (`GET /api/socket-token`, caduca en 60 s) y lo envía al conectar.
- **Capa de notificaciones** (`notify.ts`): bandeja interna en vivo + correo; preparada para nuevos canales.

---

## 📂 Estructura del proyecto

```
domino/
├─ server.ts              # Arranque: Next + Socket.io en el mismo puerto
├─ prisma/                # schema.prisma, migraciones, seed y promote-admin
├─ scripts/               # utilidades de desarrollo (bots, correo, recargas)
├─ storage/               # comprobantes (privado, ignorado por git)
└─ src/
   ├─ app/                # rutas: (app)/play, wallet, profile, admin · api/*
   ├─ components/         # UI: tablero, lobby, billetera, paneles admin…
   ├─ domino/             # motor puro: tiles, game, match, bot, quota, view
   ├─ lib/                # utilidades compartidas (auth, formato, sonido, layout del tablero…)
   └─ server/             # RoomManager, socket, ledger, billetera, admin, notificaciones
```

Rutas principales:

| Ruta | Descripción |
|---|---|
| `/play`, `/play/new`, `/play/room` | Lobby, crear sala y sala/partida actual. |
| `/wallet`, `/wallet/deposit`, `/wallet/withdraw` | Billetera, recargas y retiros. |
| `/profile` | Perfil y cuenta bancaria. |
| `/admin/*` | Recargas, retiros, cuentas, usuarios, configuración, métricas, auditoría. |
| `/api/*` | Autenticación, token del socket, recargas, notificaciones, historial y colas admin. |

---

## 🗄️ Modelo de datos

Entidades principales (`prisma/schema.prisma`):

`User` · `Account` · `Transaction` · `SystemConfig` · `Match` · `MatchPlayer` · `BankAccount` · `PlatformBankAccount` · `DepositRequest` · `WithdrawalRequest` · `AuditLog` · `Notification`

Detalles importantes:
- Columnas de dinero `Decimal(14,2)`; el saldo nunca es negativo (restricción en BD) y `bonusBalance ≤ balance`.
- Cada partida guarda un *snapshot* de la comisión aplicada y de los montos finales.
- Las solicitudes de retiro guardan una copia de los datos bancarios del momento.

---

## 🧪 Pruebas

```bash
npm test            # unitarias: motor, bot, tablero, textos, utilidades (segundos)
npm run test:int    # integración con BD real y sockets reales (~2,5 min)
```

- Las pruebas de **integración** crean y borran usuarios `@test.local` en la base de datos configurada en `.env`. **Úsalas con una BD de desarrollo**, no con la de producción.
- Cubren: partidas completas PvE/PvP 1v1 y 2v2, liquidación y reembolsos, desconexión y reconexión, temporizador de turno, filtrado de información, recargas y retiros, permisos, auditoría y errores del sistema.

---

## 🔒 Seguridad

- **Autoridad del servidor:** el cliente no puede ver fichas ajenas ni jugar fuera de turno o durante la presentación de inicio.
- **Permisos de admin** comprobados siempre en la BD (no solo en la sesión), con salvaguardas contra la auto-asignación.
- **Dinero:** transacciones atómicas, idempotencia y bloqueos para evitar dobles cobros o retiros simultáneos.
- **Comprobantes privados:** fuera de `public/`, con el tipo de archivo validado por su firma y servidos solo a su dueño o a un revisor.
- **Correos:** todo texto de usuario se escapa para evitar inyección de HTML.
- **Errores:** el usuario ve un mensaje amable con un código; el detalle técnico solo lo ve un administrador autorizado.

> 🚧 **Pendiente antes de producción:** cifrado de cédulas y datos bancarios en reposo, revisión legal y política de privacidad.

---

## 🌐 Compartir una demo con amigos (túnel de Cloudflare)

Para probar desde fuera de tu red sin desplegar en un servidor, puedes exponer tu PC con un **Cloudflare Tunnel** (requiere un dominio gestionado por Cloudflare).

```powershell
# 1. Instalar e iniciar sesión
winget install --id Cloudflare.cloudflared
cloudflared tunnel login

# 2. Crear el túnel y apuntar un subdominio
cloudflared tunnel create domino
cloudflared tunnel route dns domino domino.tudominio.com
```

Crea `C:\Users\<tu-usuario>\.cloudflared\config.yml`:

```yaml
tunnel: <ID-DEL-TUNEL>
credentials-file: C:\Users\<tu-usuario>\.cloudflared\<ID-DEL-TUNEL>.json

ingress:
  - hostname: domino.tudominio.com
    service: http://localhost:3000
  - service: http_status:404
```

Configura el `.env` (`APP_URL`, `AUTH_URL`, `AUTH_TRUST_HOST`, ver [Variables de entorno](#-variables-de-entorno)), añade la URI de retorno en Google (`https://domino.tudominio.com/api/auth/callback/google`) y arranca en dos terminales:

```powershell
# Terminal 1
npm run build; npm start

# Terminal 2
cloudflared tunnel run domino
```

> Tu PC debe permanecer encendida mientras dure la demo. Usa una base de datos aparte para la demo y créditos de prueba.

---

## 🚢 Despliegue

> ⚠️ **Vercel no es adecuado para esta app.** El servidor mantiene conexiones WebSocket persistentes (Socket.io) en un proceso siempre encendido y guarda los comprobantes en disco; Vercel ejecuta funciones efímeras sin disco persistente.

Opciones recomendadas: un **VPS** o un servicio con procesos Node siempre activos (Railway, Render, Fly.io) con un **volumen persistente** para `STORAGE_DIR`. El soporte con **Docker** está planificado (ver hoja de ruta). En cualquier caso:

1. Configura todas las variables de entorno (incluyendo `AUTH_URL` y `AUTH_TRUST_HOST=true`).
2. Ejecuta `npx prisma migrate deploy` y `npm run seed`.
3. `npm run build` y `npm start`, detrás de HTTPS (proxy inverso o túnel).
4. Promueve a tu usuario administrador con `promote-admin.ts`.

---

## 🩺 Solución de problemas

| Síntoma | Causa y solución |
|---|---|
| `redirect_uri_mismatch` al iniciar sesión con Google | Falta `AUTH_URL` (o no coincide con la URI registrada en Google). Define `AUTH_URL` con la URL pública, registra `https://TU-URL/api/auth/callback/google` en Google Cloud y reinicia. |
| El login funciona en local pero no detrás de un proxy/túnel | Añade `AUTH_TRUST_HOST=true` y `AUTH_URL`. |
| Aviso `Blocked cross-origin request to /_next/hmr` en desarrollo | Añade tu dominio a `allowedDevOrigins` en `next.config.ts`, o usa `npm run build && npm start`. |
| Las partidas no avanzan / "Reconectando…" | Estás usando `next dev` en lugar de `npm run dev`; o el túnel/proxy no deja pasar WebSockets. |
| Un amigo no puede entrar con Google | Si la app de Google está en modo *Prueba*, añade su correo como usuario de prueba. |
| Error con código `E-XXXXXX` | Búscalo en **Admin → Auditoría → Errores del sistema** y en los logs del servidor. |
| El audio no suena en iPhone | Safari exige un toque previo del usuario; toca cualquier botón y vuelve a intentarlo. Revisa también el botón de sonido del menú de la partida. |
| Los tests de integración fallan por saldo o configuración | Usan tu BD real: comprueba que no haya cambios manuales raros en `SystemConfig` y que la BD sea de desarrollo. |

---

## 🗺️ Hoja de ruta

- [x] **Fase 1** — Base y datos (esquema, seed, Auth con Google, bono de bienvenida).
- [x] **Fase 2** — Motor del dominó, bot y pruebas.
- [x] **Fase 3** — Tiempo real, bloqueo de créditos, desconexión y liquidación; billetera y permisos.
- [x] **Fase 4** — UI móvil, panel de administración, lobby, tablero, sonidos, reconexión y errores visibles.
- [ ] **4.7 C** — Revisión final de la app en móviles con comentarios de usuarios de prueba.
- [ ] **Cifrado** de cédulas y datos bancarios en reposo.
- [ ] **Aspecto legal:** licencias de apuestas, términos de uso, política de privacidad y protección de datos.
- [ ] **Docker y despliegue** en VPS.
- [ ] **Avisos por Telegram** para administradores (y por errores del sistema) y, después, WhatsApp.
- [ ] Opcional: SMTP con cuenta real para los correos de respaldo.

---

## 🤝 Contribuir

1. Crea una rama para tu cambio.
2. Mantén las convenciones del proyecto: dinero con `Decimal`, lógica de juego en `src/domino/` sin dependencias de Prisma ni Socket.io, y todo movimiento de créditos a través de `ledger.ts` o las funciones de billetera.
3. Ejecuta `npm run lint`, `npm test` y, si tocaste el servidor o la billetera, `npm run test:int`.
4. Abre un *pull request* describiendo el cambio y cómo probarlo.

---

## 📄 Licencia

Por definir. Hasta que se indique lo contrario, todos los derechos están reservados por el autor del proyecto.
