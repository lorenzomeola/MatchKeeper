import { CheckIcon } from "@/components/platform/icons";
import { shortWhen } from "@/lib/format";
import type { SeenStatus } from "@/lib/support-seen";

/** Un check gris = entregado, dos naranjas = el usuario ya abrió el chat. En móvil solo el icono. */
export function SeenMark({ status }: { status: SeenStatus }) {
  const label = status.seen && status.at ? `Seen, last opened ${shortWhen(status.at)}` : "Delivered, not opened yet";
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`inline-flex shrink-0 items-center gap-1.5 text-xs font-medium ${status.seen ? "text-accent-strong" : "text-muted"}`}
    >
      <span aria-hidden className="inline-flex items-center">
        <CheckIcon className="h-3.5 w-3.5" />
        {status.seen && <CheckIcon className="-ml-2 h-3.5 w-3.5" />}
      </span>
      <span aria-hidden className="hidden sm:inline">
        {status.seen ? "Seen" : "Delivered"}
      </span>
    </span>
  );
}
