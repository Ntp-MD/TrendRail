import { T } from "@/components/i18n/language-provider";
import { type DeviceSession, revokeDeviceForSession } from "@/lib/agent/devices";

type DeviceRow = { id: string; label: string; ownerUserId: string; workspaceId: string };

/** Server-rendered device list with a revoke action for each row. */
export function AgentDevices({
  devices,
  session,
  lookup,
  revoke,
}: {
  devices: DeviceRow[];
  session: DeviceSession;
  lookup: (deviceId: string) => Promise<DeviceRow | null>;
  revoke: (deviceId: string) => Promise<void>;
}) {
  async function revokeDevice(formData: FormData) {
    "use server";
    await revokeDeviceForSession({
      session,
      lookup,
      revoke,
      deviceId: String(formData.get("id") ?? ""),
    });
  }

  return (
    <section className="card agent-devices" aria-label="Agent devices">
      <h2>
        <T th="อุปกรณ์ที่จับคู่แล้ว" />
      </h2>
      {devices.length === 0 ? <p>-</p> : null}
      {devices.map((device) => (
        <div className="set-row" key={device.id}>
          <span>{device.label}</span>
          <form action={revokeDevice}>
            <input type="hidden" name="id" value={device.id} />
            <button className="btn btn-ghost" type="submit">
              <T th="เพิกถอน" />
            </button>
          </form>
        </div>
      ))}
    </section>
  );
}
