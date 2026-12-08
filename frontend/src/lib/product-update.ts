import type { QueryClient } from "@tanstack/react-query";
import type { Run } from "@/types";

export function refreshProductsAfterRun(queryClient: QueryClient, run: Run): void {
  if (
    !run.steps.some((step) => step.action_name === "products.update" && step.status === "completed")
  )
    return;
  void queryClient.invalidateQueries({ queryKey: ["products"] });
  void queryClient.invalidateQueries({ queryKey: ["product"] });
  void queryClient.invalidateQueries({ queryKey: ["product-categories"] });
}
