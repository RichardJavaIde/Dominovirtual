"use client";

import { useState } from "react";
import { Button } from "./ui";

/** Solo desarrollo: se envía un aviso a sí mismo para comprobar la campana y el evento en vivo. */
export function TestNotificationButton() {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="secondary"
      full
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await fetch("/api/dev/test-notification", { method: "POST" }).catch(() => {});
        setBusy(false);
      }}
    >
      Enviarme una notificación de prueba
    </Button>
  );
}
