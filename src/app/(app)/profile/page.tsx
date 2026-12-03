import { ProfileCard } from "@/components/profile-card";
import { Button, Card } from "@/components/ui";
import { TestNotificationButton } from "@/components/test-notification-button";
import { signOut } from "@/lib/auth";

export default function ProfilePage() {
  return (
    <div className="space-y-4">
      <ProfileCard />
      {process.env.NODE_ENV !== "production" && (
        <Card>
          <h2 className="mb-3 font-semibold">Herramientas de desarrollo</h2>
          <TestNotificationButton />
        </Card>
      )}
      <form
        action={async () => {
          "use server";
          await signOut({ redirectTo: "/" });
        }}
      >
        <Button variant="ghost" full type="submit">
          Cerrar sesión
        </Button>
      </form>
    </div>
  );
}
