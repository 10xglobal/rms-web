import type { LucideIcon } from "lucide-react";
import { CheckCircle2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { Tone } from "@/components/ui/tones";
import { IconTile } from "./icon-tile";
import { PageHeader } from "./page-header";

export interface ModulePlaceholderProps {
  title: string;
  description: string;
  icon: LucideIcon;
  tone: Tone;
  /** What this screen will contain once built. */
  planned: string[];
}

/** Standard stand-in for a screen that is not built yet, so navigation works end to end. */
export function ModulePlaceholder({
  title,
  description,
  icon,
  tone,
  planned,
}: ModulePlaceholderProps) {
  return (
    <>
      <PageHeader
        title={title}
        description={description}
        badge={<Badge tone="amber">Coming soon</Badge>}
      />
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <IconTile icon={icon} tone={tone} />
            <CardTitle>Planned for this screen</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-3 sm:grid-cols-2">
            {planned.map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-sm text-muted-foreground">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
                {item}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </>
  );
}
