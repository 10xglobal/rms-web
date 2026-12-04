import * as React from "react";
import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-navy-700",
        accent: "bg-amber-500 text-navy-900 hover:bg-amber-600 hover:text-navy-900",
        secondary: "bg-secondary text-secondary-foreground hover:bg-navy-100",
        outline: "border border-input bg-card text-foreground hover:bg-muted",
        ghost: "text-foreground hover:bg-muted",
        destructive: "bg-danger-strong text-white hover:bg-danger-strong/90",
        link: "h-auto p-0 text-info underline-offset-4 hover:underline",
      },
      size: {
        // Touch targets are at least 44px on phones and tablets, and tighten from lg: up.
        default: "h-11 px-4 lg:h-10",
        sm: "h-11 rounded-lg px-3 text-xs lg:h-8",
        lg: "h-12 px-6 text-base lg:h-11",
        icon: "size-11 lg:size-10",
        "icon-sm": "size-11 rounded-lg lg:size-8",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ButtonProps
  extends React.ComponentProps<"button">, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
