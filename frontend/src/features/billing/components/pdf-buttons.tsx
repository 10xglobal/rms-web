"use client";

import { useState } from "react";
import { Download, Eye, Loader2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { errorMessage, saveFile, type DownloadedFile } from "@/lib/api";

/**
 * Preview (opens the PDF in a new tab) and Download buttons for a server generated PDF.
 * The tab is opened before the request so mobile browsers do not block it as a popup.
 */
export function PdfButtons({
  load,
  className,
}: {
  load: () => Promise<DownloadedFile>;
  className?: string;
}) {
  const [busy, setBusy] = useState<"preview" | "download" | null>(null);

  async function run(mode: "preview" | "download") {
    setBusy(mode);
    const tab = mode === "preview" ? window.open("", "_blank") : null;
    try {
      const file = await load();
      if (mode === "download" || !tab) {
        saveFile(file);
      } else {
        const url = URL.createObjectURL(file.blob);
        tab.location.href = url;
        window.setTimeout(() => URL.revokeObjectURL(url), 5 * 60_000);
      }
    } catch (error) {
      tab?.close();
      toast.error("Could not open the PDF", errorMessage(error));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className={className}
        onClick={() => void run("preview")}
        disabled={busy !== null}
      >
        {busy === "preview" ? <Loader2 className="animate-spin" /> : <Eye />}
        Preview PDF
      </Button>
      <Button
        type="button"
        variant="outline"
        className={className}
        onClick={() => void run("download")}
        disabled={busy !== null}
      >
        {busy === "download" ? <Loader2 className="animate-spin" /> : <Download />}
        Download PDF
      </Button>
    </>
  );
}
