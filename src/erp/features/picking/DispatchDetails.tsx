import { type FormEvent, useState } from "react";
import { z } from "zod";
import { erpDownload } from "../../api/client";
import { useCommand, useInvalidateErp } from "../../api/hooks";
import { CommandError } from "../../components/ui";
import { formatInstant } from "../../format";
import { type Attendance, attendanceSchema } from "./pickingApi";

const tokenSchema = z.object({ token: z.string() });

export function AttendanceControls({ data, editor, canShare }: {
  data: Attendance;
  editor: boolean;
  canShare: boolean;
}) {
  const path = `/attendances/${encodeURIComponent(data.protocol)}`;
  const command = useCommand<Record<string, unknown>, Attendance>(attendanceSchema);
  const tracking = useCommand<undefined, z.infer<typeof tokenSchema>>(tokenSchema);
  const invalidate = useInvalidateErp();
  const [share, setShare] = useState<{ url: string; qr: string } | null>(null);
  const [shareError, setShareError] = useState("");
  const [creatingShare, setCreatingShare] = useState(false);
  const canAddOrder = editor && data.marks.delivered !== "ok" && ["open", "picking"].includes(data.status);

  async function refresh() {
    await Promise.all([invalidate("attendance"), invalidate("attendances")]);
  }

  async function addOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const orderNumber = String(new FormData(form).get("orderNumber") || "").trim();
    if (!orderNumber) return;
    try {
      await command.mutateAsync({ path: `${path}/orders`, body: { orderNumber } });
      form.reset();
      await refresh();
    } catch {
      // O erro da requisição permanece no formulário.
    }
  }

  async function saveEstimates(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const boxes = fields.get("boxes");
    const minutes = fields.get("minutes");
    try {
      await command.mutateAsync({
        method: "PUT",
        path: `${path}/estimates`,
        body: { boxes: boxes ? Number(boxes) : null, minutes: minutes ? Number(minutes) : null },
      });
      await refresh();
    } catch {
      // O erro da requisição permanece no formulário.
    }
  }

  async function showTracking() {
    setShareError("");
    setCreatingShare(true);
    try {
      const { token } = await tracking.mutateAsync({ path: `${path}/tracking` });
      const url = new URL(`/erp/acompanhar#${token}`, window.location.origin).href;
      const { toDataURL } = await import("qrcode");
      setShare({ url, qr: await toDataURL(url, { width: 220 }) });
    } catch {
      setShareError("Não foi possível gerar o QR code.");
    } finally {
      setCreatingShare(false);
    }
  }

  return (
    <section className="erp-card" aria-label="Planejamento e acompanhamento">
      <h3>Planejamento e acompanhamento</h3>
      {editor ? (
        <form className="erp-form" onSubmit={saveEstimates} key={`${data.estimatedBoxes}:${data.estimatedMinutes}`}>
          <label className="erp-field">Caixas estimadas
            <input name="boxes" type="number" min={1} max={100000} defaultValue={data.estimatedBoxes ?? ""} />
          </label>
          <label className="erp-field">Tempo estimado (min)
            <input name="minutes" type="number" min={1} max={100000} defaultValue={data.estimatedMinutes ?? ""} />
          </label>
          <div className="erp-form-actions">
            <button className="erp-btn" disabled={command.isPending}>Salvar estimativas</button>
          </div>
        </form>
      ) : (
        <p>Caixas estimadas {data.estimatedBoxes ?? "—"} · Tempo estimado {data.estimatedMinutes == null ? "—" : `${data.estimatedMinutes} min`}</p>
      )}
      {canAddOrder && (
        <form className="erp-form" onSubmit={addOrder}>
          <label className="erp-field">Número do pedido
            <input name="orderNumber" required maxLength={120} />
          </label>
          <div className="erp-form-actions">
            <button className="erp-btn" disabled={command.isPending}>Adicionar pedido</button>
          </div>
        </form>
      )}
      {canShare && (
        <button type="button" className="erp-btn" disabled={creatingShare} onClick={() => void showTracking()}>
          Gerar link e QR code do cliente
        </button>
      )}
      {share && (
        <div>
          <img src={share.qr} width={220} height={220} alt="QR code para acompanhar o pedido" />
          <label className="erp-field">Link para compartilhar
            <input readOnly value={share.url} onFocus={(event) => event.currentTarget.select()} />
          </label>
        </div>
      )}
      <CommandError error={command.error ?? tracking.error} local={shareError} />
    </section>
  );
}

function captureLocation() {
  return new Promise<GeolocationPosition>((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Localização indisponível neste dispositivo."));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, () => {
      reject(new Error("Não foi possível obter a localização. Verifique a permissão no dispositivo."));
    }, { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 });
  });
}

function readFile(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Não foi possível ler o comprovante."));
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.readAsDataURL(file);
  });
}

export function DeliveryDetails({ data, canDeliver }: { data: Attendance; canDeliver: boolean }) {
  const path = `/attendances/${encodeURIComponent(data.protocol)}/delivery`;
  const command = useCommand<Record<string, unknown>, Attendance>(attendanceSchema);
  const invalidate = useInvalidateErp();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function record(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const file = new FormData(event.currentTarget).get("proof");
    if (!(file instanceof File) || !file.size || file.size > 5 * 1024 * 1024) {
      setError("Selecione um comprovante de até 5 MB.");
      return;
    }
    setSubmitting(true);
    try {
      const location = await captureLocation();
      await command.mutateAsync({
        path,
        body: {
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
          capturedAt: new Date(location.timestamp).toISOString(),
          fileBase64: await readFile(file),
        },
      });
      await Promise.all([invalidate("attendance"), invalidate("attendances")]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível registrar a entrega.");
    } finally {
      setSubmitting(false);
    }
  }

  async function download() {
    setError("");
    try {
      const { blob } = await erpDownload(`${path}/file`);
      const extension = blob.type === "application/pdf" ? "pdf" : blob.type === "image/png" ? "png" : "jpg";
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `comprovante.${extension}`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível baixar o comprovante.");
    }
  }

  return (
    <section className="erp-card" aria-label="Entrega">
      <h3>Entrega</h3>
      {data.delivery ? (
        <>
          <p>Localização capturada em {formatInstant(data.delivery.capturedAt)}</p>
          <p>Latitude {data.delivery.latitude} · Longitude {data.delivery.longitude}</p>
          <p>Entrega registrada em {formatInstant(data.delivery.recordedAt)}</p>
          <button type="button" className="erp-btn" onClick={() => void download()}>Baixar comprovante</button>
        </>
      ) : canDeliver ? (
        <form className="erp-form" onSubmit={record}>
          <label className="erp-field">Comprovante (JPG, PNG ou PDF)
            <input name="proof" type="file" accept="image/jpeg,image/png,application/pdf" required />
          </label>
          <div className="erp-form-actions">
            <button className="erp-btn erp-btn-primary" disabled={submitting}>
              {submitting ? "Registrando…" : "Registrar entrega com localização"}
            </button>
          </div>
        </form>
      ) : <p>Comprovante de entrega pendente.</p>}
      <CommandError error={null} local={error} />
    </section>
  );
}
