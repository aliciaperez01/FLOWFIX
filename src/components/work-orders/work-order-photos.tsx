"use client";

import { startTransition, useActionState, useRef } from "react";
import { AlertCircle, Camera, ImageOff, Trash2 } from "lucide-react";

import { useAnnounce } from "@/components/flow/action-announcer";
import { Button } from "@/components/ui/button";
import {
  deleteWorkOrderPhotoAction,
  uploadWorkOrderPhotoAction,
  type PhotoActionState,
} from "@/lib/photos/actions";
import { MAX_PHOTO_SIDE, MAX_PHOTOS_PER_ORDER } from "@/lib/photos/constants";
import type { WorkOrderPhoto } from "@/lib/photos/queries";

const initialState: PhotoActionState = { status: "idle", message: null };
const SECTION_CLASS = "flex flex-col gap-3 rounded-md border border-line bg-panel p-[min(1rem,5vw)]";

/*
 * Reduce la foto en el cliente a ≤ 2048 px (ARCHITECTURE §4 capa 1): menos datos
 * móviles. Solo es UX: el servidor valida y recodifica igualmente. Si el
 * navegador no la decodifica, se envía tal cual y el servidor la rechaza.
 */
async function reducePhoto(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    return blob ?? file;
  } catch {
    return file;
  }
}

function ErrorMessage({ message }: { message: string }) {
  return (
    <p
      role="alert"
      className="flex items-start gap-2 rounded-sm border border-err-fg bg-panel px-3 py-2.5 text-sm text-err-fg"
    >
      <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>{message}</span>
    </p>
  );
}

function RemovePhotoButton({ photoId, index }: { photoId: string; index: number }) {
  const announce = useAnnounce();
  const [state, formAction, pending] = useActionState(
    async (prev: PhotoActionState, formData: FormData) => {
      const result = await deleteWorkOrderPhotoAction(prev, formData);
      if (result.status === "success") announce(result.message ?? "");
      return result;
    },
    initialState,
  );

  return (
    <form action={formAction} className="flex flex-col gap-1">
      <input type="hidden" name="photo_id" value={photoId} />
      <Button
        type="submit"
        variant="destructive"
        size="sm"
        className="h-11 w-full sm:h-8"
        disabled={pending}
        aria-disabled={pending || undefined}
      >
        <Trash2 aria-hidden="true" />
        {pending ? "Quitando…" : <>Quitar<span className="sr-only"> foto {index + 1}</span></>}
      </Button>
      {state.status === "error" && state.message ? (
        <p role="alert" className="text-xs text-err-fg">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

function PhotoUploader({ orderId, remaining }: { orderId: string; remaining: number }) {
  const announce = useAnnounce();
  const inputRef = useRef<HTMLInputElement>(null);
  const [state, formAction, pending] = useActionState(
    async (prev: PhotoActionState, formData: FormData) => {
      const result = await uploadWorkOrderPhotoAction(prev, formData);
      if (result.status === "success") announce(result.message ?? "");
      return result;
    },
    initialState,
  );

  async function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    const photo = await reducePhoto(file);
    const formData = new FormData();
    formData.set("work_order_id", orderId);
    formData.set("photo", photo, photo === file ? file.name : "foto.jpg");
    input.value = "";
    startTransition(() => formAction(formData));
  }

  return (
    <div className="flex flex-col gap-2">
      {state.status === "error" && state.message ? <ErrorMessage message={state.message} /> : null}
      {/* `capture` abre la cámara trasera; no es una garantía de seguridad (RN-11). */}
      <input
        ref={inputRef}
        id={`photo-input-${orderId}`}
        type="file"
        accept="image/*"
        capture="environment"
        aria-label="Hacer foto"
        className="hidden"
        onChange={handleChange}
        disabled={pending}
      />
      <Button
        type="button"
        variant="neo"
        size="lg"
        className="h-12 w-full text-base sm:w-auto sm:self-start"
        onClick={() => inputRef.current?.click()}
        disabled={pending}
        aria-disabled={pending || undefined}
      >
        <Camera aria-hidden="true" />
        {pending ? "Subiendo foto…" : "Hacer foto"}
      </Button>
      <p className="text-xs text-muted-foreground">
        {remaining === 1 ? "Puedes añadir 1 foto más." : `Puedes añadir ${remaining} fotos más.`}
      </p>
    </div>
  );
}

/*
 * Fotos de la intervención (F-OT-8, RN-11). `editable` (técnico con la orden en
 * curso): hacer foto y quitar. Sin `editable`: galería de solo lectura (admin,
 * u orden completada/cancelada). Las URL están firmadas 5 min: <img> normal,
 * nunca el archivo como documento.
 */
export function WorkOrderPhotos({
  orderId,
  photos,
  editable = false,
  headingId,
}: {
  orderId: string;
  photos: WorkOrderPhoto[];
  editable?: boolean;
  headingId: string;
}) {
  return (
    <section aria-labelledby={headingId} className={SECTION_CLASS}>
      <h2 id={headingId} className="flex items-baseline justify-between gap-2 text-base font-semibold text-text-strong">
        Fotos
        <span className="text-xs font-normal text-muted-foreground tabular-nums">
          {photos.length} de {MAX_PHOTOS_PER_ORDER}
        </span>
      </h2>
      {photos.length ? (
        <ul className="grid grid-cols-3 gap-2" aria-label="Fotos de la intervención">
          {photos.map((photo, index) => (
            <li key={photo.id} className="flex min-w-0 flex-col gap-2">
              {photo.url ? (
                <a
                  href={photo.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block overflow-hidden rounded-sm border border-line"
                >
                  {/* URL firmada y caducable: next/image no aporta aquí (sin optimizar ni cachear). */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.url}
                    alt={`Foto ${index + 1} de la intervención`}
                    width={photo.width}
                    height={photo.height}
                    loading="lazy"
                    decoding="async"
                    className="aspect-square h-auto w-full object-cover"
                  />
                </a>
              ) : (
                <div className="flex aspect-square items-center justify-center rounded-sm border border-line text-muted-foreground">
                  <ImageOff aria-hidden="true" className="size-5" />
                  <span className="sr-only">Foto {index + 1} no disponible</span>
                </div>
              )}
              {editable ? <RemovePhotoButton photoId={photo.id} index={index} /> : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          {editable ? "Aún no hay fotos. Puedes añadir hasta 3 mientras la orden esté en curso." : "Sin fotos."}
        </p>
      )}
      {editable && photos.length < MAX_PHOTOS_PER_ORDER ? (
        <PhotoUploader orderId={orderId} remaining={MAX_PHOTOS_PER_ORDER - photos.length} />
      ) : null}
    </section>
  );
}
