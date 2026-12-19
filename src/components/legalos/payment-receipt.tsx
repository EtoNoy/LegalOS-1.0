import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { loadPaymentReceipt } from "@/lib/legalos/payment-receipt.functions";

type Props = { firmId: string; invoiceId: string; paymentId: string };
export function ReceiptButton({ firmId, invoiceId, paymentId }: Props) {
  const load = useServerFn(loadPaymentReceipt);
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => {
    setBusy(false);
    return () => pending.current?.abort();
  }, [firmId, invoiceId, paymentId]);
  async function download() {
    const request = new AbortController();
    pending.current = request;
    setBusy(true);
    try {
      const receipt = await load({
        data: { firmId, invoiceId, paymentId },
        signal: request.signal,
      });
      request.signal.throwIfAborted();
      const { buildPaymentReceipt } = await import("@/lib/legalos/payment-receipt");
      const bytes = await buildPaymentReceipt(receipt);
      request.signal.throwIfAborted();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(
        new Blob([new Uint8Array(bytes)], { type: "application/pdf" }),
      );
      try {
        link.download = "payment-receipt-" + receipt.reference + ".pdf";
        document.body.appendChild(link);
        link.click();
      } finally {
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      }
    } catch {
      if (!request.signal.aborted)
        toast.error("Receipt unavailable. Refresh and check the payment and your access.");
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  }
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={busy}
      aria-label={"Download receipt for payment " + paymentId.slice(0, 8)}
      onClick={(event) => {
        event.stopPropagation();
        void download();
      }}
    >
      <Download size={13} />
      {busy ? "Preparing…" : "Receipt"}
    </Button>
  );
}
