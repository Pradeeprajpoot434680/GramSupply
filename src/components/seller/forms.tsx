"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { MutationForm, type Field } from "@/components/forms/mutation-form";
import {
  manageTradeImageAction,
  tradeAction,
  uploadTradeImageAction,
} from "@/modules/trade/actions";
import { TradeImage } from "./common";

type Operation = Parameters<typeof tradeAction>[0];
type FormValues = Record<string, string | boolean>;
export function TradeForm({
  operation,
  ids = [],
  fields,
  submit,
  confirm,
  href,
  compose,
  children,
  variant,
}: {
  operation: Operation;
  ids?: string[];
  fields?: Field[];
  submit: string;
  confirm?: string;
  href?: string;
  compose?: (data: FormValues) => unknown;
  children?: React.ReactNode;
  variant?: "outline" | "primary" | "quiet";
}) {
  const router = useRouter();
  return (
    <MutationForm
      fields={fields}
      submit={submit}
      confirm={confirm}
      variant={variant}
      run={async (data) => {
        const result = await tradeAction(
          operation,
          ids,
          compose ? compose(data) : data,
        );
        if (!result.error) {
          if (href) router.push(href.replace("{id}", result.id ?? ""));
          else router.refresh();
        }
        return result;
      }}
    >
      {children}
    </MutationForm>
  );
}
export function FixedAction({
  operation,
  ids,
  input,
  submit,
  confirm,
}: {
  operation: Operation;
  ids?: string[];
  input?: unknown;
  submit: string;
  confirm?: string;
}) {
  return (
    <TradeForm
      operation={operation}
      ids={ids}
      compose={() => input}
      confirm={confirm}
      submit={submit}
      variant="outline"
    />
  );
}
export async function sendImage(
  kind: string,
  id: string,
  image: File,
  alt?: string,
) {
  const data = new FormData();
  data.append("image", image);
  if (alt) data.append("alt", alt);
  return uploadTradeImageAction(kind, id, data);
}
export function LocalImage({ file, alt }: { file: File; alt: string }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (file.size > 2_097_152) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setUrl(reader.result);
    };
    reader.readAsDataURL(file);
    return () => {
      if (reader.readyState === FileReader.LOADING) reader.abort();
    };
  }, [file]);
  return <TradeImage url={url} alt={alt} />;
}
export function ImageControl({
  kind,
  id,
  title,
  enabled,
  images = [],
}: {
  kind: string;
  id: string;
  title: string;
  enabled: boolean;
  images?: { url: string; alt?: string | null; primary?: boolean }[];
}) {
  const router = useRouter();
  const [file, setFile] = useState<File>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <section className="panel page-stack">
      <h2>{title}</h2>
      {images.length > 0 && (
        <ul className="trade-media">
          {images.map((image) => (
            <li key={image.url}>
              <TradeImage url={image.url} alt={image.alt ?? title} />
              {image.primary && <span>Primary</span>}
              {enabled && (
                <div className="actions">
                  {kind === "product" && !image.primary && (
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => void change(image.url, "primary")}
                    >
                      Make primary
                    </Button>
                  )}
                  <Button
                    variant="quiet"
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm("Remove this image?"))
                        void change(image.url, "remove");
                    }}
                  >
                    Remove
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {enabled ? (
        <form
          className="form-stack"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const data = new FormData(form);
            if (!file) return;
            setBusy(true);
            try {
              const result = await sendImage(
                kind,
                id,
                file,
                String(data.get("alt") ?? ""),
              );
              setMessage(result.error?.message ?? result.message ?? "");
              if (!result.error) {
                setFile(undefined);
                form.reset();
                router.refresh();
              }
            } catch {
              setMessage("Upload could not be completed.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="field">
            Choose JPEG, PNG or WebP
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => setFile(event.target.files?.[0])}
              required
            />
          </label>
          {file && <LocalImage file={file} alt="Image preview" />}
          {kind === "product" && (
            <label className="field">
              Alt text (optional)
              <input name="alt" maxLength={200} />
            </label>
          )}
          <div>
            <Button type="submit" disabled={busy}>
              {busy ? "Working…" : "Upload image"}
            </Button>
          </div>
        </form>
      ) : (
        <p className="muted">
          Uploads are disabled until object storage is configured.
        </p>
      )}
      {message && (
        <p role="status" className="notice">
          {message}
        </p>
      )}
    </section>
  );
  async function change(url: string, operation: "primary" | "remove") {
    setBusy(true);
    try {
      const result = await manageTradeImageAction(
        kind,
        url.split("/").at(-1) ?? "",
        operation,
      );
      setMessage(result.error?.message ?? result.message ?? "");
      if (!result.error) router.refresh();
    } catch {
      setMessage("Image change could not be completed.");
    } finally {
      setBusy(false);
    }
  }
}
