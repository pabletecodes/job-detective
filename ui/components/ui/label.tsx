import type { ComponentProps } from "react";
import { mergeClassNames } from "@/lib/utils/merge-class-names";

function Label({ className, ...props }: ComponentProps<"label">) {
  return <label data-slot="label" className={mergeClassNames("text-sm leading-none font-medium select-none", className)} {...props} />;
}

export { Label };
