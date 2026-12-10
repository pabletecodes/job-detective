import type { ComponentProps } from "react";
import { tailwindClasses } from "@/lib/utils/tailwind-classes";

function Label({ className, ...props }: ComponentProps<"label">) {
  return <label data-slot="label" className={tailwindClasses("text-sm leading-none font-medium select-none", className)} {...props} />;
}

export { Label };
