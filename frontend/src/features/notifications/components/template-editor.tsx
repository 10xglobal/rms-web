"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, RotateCcw } from "lucide-react";
import { FormField } from "@/components/common/form-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { errorMessage, type NotificationChannel, type NotificationTemplate } from "@/lib/api";
import { toast } from "@/lib/toast";
import {
  usePreviewNotificationTemplate,
  useUpdateNotificationTemplate,
} from "../hooks/use-notifications";
import { CHANNEL_LABELS, EVENT_LABELS, VARIABLE_HELP, insertAt } from "../lib/notifications";
import { EmailPreview, SmsPreview, WhatsappPreview } from "./message-previews";

const PREVIEW_DELAY_MS = 250;
type PreviewTab = "email" | "sms" | "whatsapp";

const TAB_FOR_CHANNEL: Record<NotificationChannel, PreviewTab> = {
  EMAIL: "email",
  SMS: "sms",
  WHATSAPP: "whatsapp",
  IN_APP: "email",
};

export interface TemplateEditorProps {
  template: NotificationTemplate | null;
  /** Managers and admins edit, accountants only look. */
  canEdit: boolean;
  onClose: () => void;
}

/**
 * Edit one template. The preview on the right is rendered by the API with sample data every time
 * the text changes, and is shown the way it would arrive as an email, an SMS and a WhatsApp chat.
 */
export function TemplateEditor({ template, canEdit, onClose }: TemplateEditorProps) {
  return (
    <Dialog open={template !== null} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="md:max-w-5xl">
        {template && (
          <EditorBody key={template.id} template={template} canEdit={canEdit} onClose={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function EditorBody({
  template,
  canEdit,
  onClose,
}: {
  template: NotificationTemplate;
  canEdit: boolean;
  onClose: () => void;
}) {
  const [subject, setSubject] = useState(template.subject);
  const [body, setBody] = useState(template.body);
  const [active, setActive] = useState(template.active);
  const [tab, setTab] = useState<PreviewTab>(TAB_FOR_CHANNEL[template.channel]);
  const [rendered, setRendered] = useState<{ subject: string; body: string } | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const update = useUpdateNotificationTemplate();
  const preview = usePreviewNotificationTemplate();
  const previewRef = useRef(preview.mutateAsync);
  previewRef.current = preview.mutateAsync;

  const dirty =
    subject !== template.subject || body !== template.body || active !== template.active;
  const showsSubject = template.channel === "EMAIL" || template.channel === "IN_APP";

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const result = await previewRef.current({ id: template.id, body: { subject, body } });
        if (!cancelled) {
          setRendered(result);
          setPreviewError(null);
        }
      } catch (error) {
        if (!cancelled) setPreviewError(errorMessage(error));
      }
    }, PREVIEW_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [subject, body, template.id]);

  function addVariable(name: string) {
    const el = bodyRef.current;
    const token = `{{${name}}}`;
    const start = el?.selectionStart ?? body.length;
    const end = el?.selectionEnd ?? body.length;
    const next = insertAt(body, start, end, token);
    setBody(next.value);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(next.caret, next.caret);
    });
  }

  async function onSave() {
    try {
      await update.mutateAsync({ id: template.id, body: { subject, body, active } });
      toast.success("Template saved", `${template.name} will use the new wording.`);
      onClose();
    } catch (error) {
      toast.error("Template not saved", errorMessage(error));
    }
  }

  const variables = template.variables.length > 0 ? template.variables : Object.keys(VARIABLE_HELP);

  return (
    <>
      <DialogHeader>
        <DialogTitle>{template.name}</DialogTitle>
        <DialogDescription>
          {EVENT_LABELS[template.event]} by {CHANNEL_LABELS[template.channel]}.
          {canEdit
            ? " Changes show in the preview as you type."
            : " You can view this template but not change it."}
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-5 md:grid-cols-2">
        <div className="space-y-4">
          {showsSubject && (
            <FormField label="Subject" htmlFor="tpl-subject">
              <Input
                id="tpl-subject"
                value={subject}
                disabled={!canEdit}
                onChange={(e) => setSubject(e.target.value)}
              />
            </FormField>
          )}
          <FormField
            label="Message"
            htmlFor="tpl-body"
            hint="Tap a field below to add it where the cursor is."
          >
            <Textarea
              id="tpl-body"
              ref={bodyRef}
              rows={8}
              value={body}
              disabled={!canEdit}
              onChange={(e) => setBody(e.target.value)}
              className="text-base"
            />
          </FormField>
          {canEdit && (
            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground">Insert a field</p>
              <div className="flex flex-wrap gap-2">
                {variables.map((name) => (
                  <button
                    key={name}
                    type="button"
                    title={VARIABLE_HELP[name]}
                    onClick={() => addVariable(name)}
                    className="min-h-11 rounded-full border bg-card px-3 font-mono text-xs font-medium text-info-strong outline-none hover:bg-info-soft focus-visible:ring-[3px] focus-visible:ring-ring/40"
                  >
                    {`{{${name}}}`}
                  </button>
                ))}
              </div>
            </div>
          )}
          <label className="flex min-h-11 items-center justify-between gap-3 rounded-xl border px-4">
            <span>
              <span className="block text-sm font-medium">Send this message</span>
              <span className="block text-xs text-muted-foreground">
                Turn off to stop sending it on this channel.
              </span>
            </span>
            <Switch
              checked={active}
              disabled={!canEdit}
              onCheckedChange={setActive}
              aria-label="Send this message"
            />
          </label>
        </div>

        <div className="min-w-0">
          <p className="mb-2 text-sm font-semibold">Preview with sample data</p>
          <Tabs value={tab} onValueChange={(v) => setTab(v as PreviewTab)}>
            <TabsList>
              <TabsTrigger value="email">Email</TabsTrigger>
              <TabsTrigger value="sms">SMS</TabsTrigger>
              <TabsTrigger value="whatsapp">WhatsApp</TabsTrigger>
            </TabsList>
            <div className="pt-4" aria-live="polite">
              {previewError && (
                <p className="mb-3 rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger-strong">
                  Preview unavailable: {previewError}
                </p>
              )}
              <TabsContent value="email">
                <EmailPreview subject={rendered?.subject ?? ""} body={rendered?.body ?? ""} />
              </TabsContent>
              <TabsContent value="sms">
                <SmsPreview body={rendered?.body ?? ""} />
              </TabsContent>
              <TabsContent value="whatsapp">
                <WhatsappPreview body={rendered?.body ?? ""} />
              </TabsContent>
            </div>
          </Tabs>
        </div>
      </div>
      {canEdit && (
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outline"
            disabled={!dirty || update.isPending}
            onClick={() => {
              setSubject(template.subject);
              setBody(template.body);
              setActive(template.active);
            }}
          >
            <RotateCcw /> Undo changes
          </Button>
          <Button
            type="button"
            disabled={!dirty || update.isPending || body.trim() === ""}
            onClick={onSave}
          >
            {update.isPending && <Loader2 className="animate-spin" />}
            Save template
          </Button>
        </div>
      )}
    </>
  );
}
