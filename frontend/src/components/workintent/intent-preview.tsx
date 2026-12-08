import { BrainCircuit, MapPin } from "lucide-react";
import type { IntentContext } from "@/types";
import { interpretationFields } from "@/lib/intent-presentation";

export function IntentPreview({
  intent,
  instruction,
  context,
}: {
  intent: Record<string, unknown>;
  instruction: string;
  context: IntentContext;
}) {
  const fields = interpretationFields(intent);
  const selectedProducts =
    intent["entity_type"] === "product" ? context.selected_product_ids?.length || 0 : 0;
  const selectedPayment =
    intent["entity_type"] === "payment" ? context.selected_payment_reference : undefined;
  return (
    <section className="intent-preview" aria-label="Intent interpretation">
      <div className="intent-preview-heading">
        <span className="icon-tile tone-primary">
          <BrainCircuit size={17} />
        </span>
        <div>
          <p className="eyebrow">INTERPRETATION</p>
          <h2>What WebIntentOS understood</h2>
        </div>
      </div>
      <blockquote>{instruction}</blockquote>
      <div className="intent-preview-fields">
        {fields.map((field, index) => (
          <div key={`${field.label}-${index}`}>
            <span>{field.label}</span>
            <strong>{field.value}</strong>
          </div>
        ))}
      </div>
      {(selectedProducts || selectedPayment) && (
        <p className="intent-preview-note">
          <MapPin size={14} /> Context used:{" "}
          {selectedProducts ? `${selectedProducts} selected products` : ""}
          {selectedPayment ? `payment ${selectedPayment}` : ""}
        </p>
      )}
    </section>
  );
}
