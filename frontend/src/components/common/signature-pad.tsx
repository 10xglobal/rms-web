"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Eraser } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NAVY } from "@/lib/theme";
import { cn } from "@/lib/utils";

export interface SignaturePadProps {
  /** Called with a PNG data URL after each stroke, or null when cleared. */
  onChange?: (dataUrl: string | null) => void;
  label?: string;
  className?: string;
}

/**
 * Signature capture. Draws with pointer events, so a finger, a stylus and a mouse all work, and
 * exports a PNG data URL. The canvas is sized from its layout box (not the transformed box), and
 * pointer positions are scaled back to it, so the pad stays accurate while a dialog animates in.
 * A tap without any movement does not count as a signature.
 */
export function SignaturePad({ onChange, label = "Sign here", className }: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const moved = useRef(false);
  const [empty, setEmpty] = useState(true);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = canvas.clientWidth * ratio;
    canvas.height = canvas.clientHeight * ratio;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = NAVY;
  }, []);

  const point = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = event.currentTarget;
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width > 0 ? canvas.clientWidth / rect.width : 1;
    const scaleY = rect.height > 0 ? canvas.clientHeight / rect.height : 1;
    return { x: (event.clientX - rect.left) * scaleX, y: (event.clientY - rect.top) * scaleY };
  };

  const start = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = event.currentTarget.getContext("2d");
    if (!ctx) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drawing.current = true;
    moved.current = false;
    const { x, y } = point(event);
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const move = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const ctx = event.currentTarget.getContext("2d");
    if (!ctx) return;
    const { x, y } = point(event);
    ctx.lineTo(x, y);
    ctx.stroke();
    moved.current = true;
  };

  const end = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    drawing.current = false;
    if (!moved.current) return;
    setEmpty(false);
    onChange?.(event.currentTarget.toDataURL("image/png"));
  };

  const clear = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    setEmpty(true);
    onChange?.(null);
  }, [onChange]);

  return (
    <div className={cn("space-y-2", className)}>
      <div className="relative h-40 overflow-hidden rounded-xl border-2 border-dashed border-input bg-card">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={label}
          className="size-full touch-none"
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
        />
        {empty && (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
            {label}
          </span>
        )}
      </div>
      <Button type="button" variant="outline" size="sm" onClick={clear} disabled={empty}>
        <Eraser /> Clear
      </Button>
    </div>
  );
}
