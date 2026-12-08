import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import {
  Sparkles,
  ArrowUpRight,
  ArrowRight,
  CreditCard,
  Package,
  FileSpreadsheet,
  Search,
  ShieldCheck,
  Globe2,
  Layers,
  LoaderCircle,
  CornerDownRight,
  Check,
  Workflow,
  Plus,
  Info,
  X,
  CircleHelp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSession } from "@/hooks/use-session";
import { queries, useApiMutation } from "@/hooks/use-api";
import { intentApi } from "@/api/intent";
import { DEMO_MODE } from "@/api/client";
import { planInput, dateLabel } from "@/lib/workflow-rules";
import { clarifiedInstruction } from "@/lib/intent-presentation";
import type { Plan, PlanInput, HistoryEntry, Draft, IntentContext } from "@/types";
import { Heading, SelectField, DataBoundary, Status, Empty } from "./shared";
import { friendlyLabel } from "@/lib/readable-data";
import { DraftDetail } from "./workflow-detail";
import { IntentPreview } from "./intent-preview";
const prompts = [
  {
    icon: Search,
    tone: "info",
    category: "Find payments",
    text: "Find the five highest-value failed payments from yesterday.",
  },
  {
    icon: CreditCard,
    tone: "warning",
    category: "Investigate a failure",
    text: "Investigate why payment PAY-1024 failed.",
  },
  {
    icon: Package,
    tone: "success",
    category: "Compare products",
    text: "Compare these selected products.",
  },
  {
    icon: Package,
    tone: "success",
    category: "Update a product",
    text: "Change the price of this selected product to 150.",
  },
  {
    icon: FileSpreadsheet,
    tone: "primary",
    category: "Generate a report",
    text: "Generate a sales Excel report for last month.",
  },
];
export function Workspace({ prompt }: { prompt?: string }) {
  const { context, setContext, can } = useSession();
  const [message, setMessage] = useState(prompt || "");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [submittedMessage, setSubmittedMessage] = useState("");
  const [originalInstruction, setOriginalInstruction] = useState("");
  const [submittedContext, setSubmittedContext] = useState<IntentContext | null>(null);
  const [clarificationDetail, setClarificationDetail] = useState("");
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [capabilities, setCapabilities] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const planning = useApiMutation((input: PlanInput) => intentApi.plan(input), ["drafts"]);
  useEffect(() => {
    if (prompt) {
      setMessage(prompt);
      setPlan(null);
    }
  }, [prompt]);
  const submit = (clarification?: string) => {
    try {
      const instruction = clarification
        ? clarifiedInstruction(originalInstruction, clarification)
        : message;
      const input = planInput(instruction, { ...context, conversation_history: history });
      if (!clarification) setOriginalInstruction(input.message);
      setSubmittedMessage(input.message);
      setSubmittedContext(input.context);
      if (!clarification) setPlan(null);
      setValidation("");
      planning.mutate(input, {
        onSuccess: (result) => {
          setPlan(result);
          if (result.status === "ready") setClarificationDetail("");
          setHistory((previous) =>
            [
              ...previous,
              { role: "user", content: input.message.slice(0, 2000) } as HistoryEntry,
              {
                role: "assistant",
                content: result.status === "needs_clarification" ? result.question : result.message,
              } as HistoryEntry,
            ].slice(-6),
          );
        },
      });
    } catch (error) {
      planning.reset();
      setValidation(error instanceof Error ? error.message : "Invalid instruction");
    }
  };
  const [validation, setValidation] = useState("");
  const selectPrompt = (text: string) => {
    setMessage(text);
    setValidation("");
    setPlan(null);
    setOriginalInstruction("");
    setClarificationDetail("");
    planning.reset();
    inputRef.current?.focus();
  };
  const plannedProductIds =
    plan?.status === "ready"
      ? (submittedContext || context).selected_product_ids?.filter((id) =>
          plan.workflow.steps.some(
            (step) =>
              step.inputs["product_id"] === id ||
              (Array.isArray(step.inputs["product_ids"]) &&
                step.inputs["product_ids"].includes(id)),
          ),
        ) || []
      : [];
  const plannedPaymentReference =
    plan?.status === "ready" &&
    plan.workflow.steps.some(
      (step) =>
        step.inputs["payment_reference"] ===
        (submittedContext || context).selected_payment_reference,
    )
      ? (submittedContext || context).selected_payment_reference
      : undefined;
  const plannedContext: IntentContext = {
    ...(submittedContext || context),
    selected_product_ids: plannedProductIds,
  };
  if (!plannedPaymentReference) delete plannedContext.selected_payment_reference;
  return (
    <>
      <Heading
        title="From intent to action."
        eyebrow="AI WORKSPACE"
        description="Describe what you need. Review the plan. Make it happen."
      >
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setMessage("");
            setPlan(null);
            setHistory([]);
            setOriginalInstruction("");
            setClarificationDetail("");
            planning.reset();
            inputRef.current?.focus();
          }}
        >
          <Plus />
          New instruction
        </Button>
      </Heading>
      <div className={`workspace-grid ${plan?.status === "ready" ? "workspace-grid-planned" : ""}`}>
        <div>
          {plan?.status !== "ready" && (
            <div className="composer">
              <div className="composer-top">
                <Sparkles size={15} className="text-primary" />
                What would you like to do?
                <span className="composer-context-label">
                  {context.current_route.replace("/", "")} · {context.timezone}
                </span>
              </div>
              <textarea
                ref={inputRef}
                className="composer-textarea"
                aria-label="Your instruction"
                maxLength={4000}
                placeholder="Ask me to update a product, investigate a payment, compare products, or create a report…"
                value={message}
                disabled={planning.isPending}
                onChange={(e) => {
                  setMessage(e.target.value);
                  setValidation("");
                  setPlan(null);
                  setOriginalInstruction("");
                  setClarificationDetail("");
                }}
              />
              {context.selected_product_ids?.length || context.selected_payment_reference ? (
                <div className="flex flex-wrap gap-2 px-5 pb-4">
                  {context.selected_product_ids?.map((id) => (
                    <DataBoundary key={id}>
                      <SelectedProductLabel id={id} />
                    </DataBoundary>
                  ))}
                  {context.selected_payment_reference && (
                    <span className="chip">
                      <CreditCard size={11} />
                      {context.selected_payment_reference}
                    </span>
                  )}
                </div>
              ) : null}
              <div className="composer-bottom">
                <span className="composer-note">
                  <ShieldCheck size={13} />
                  <span>Nothing runs without your say-so</span>
                </span>
                <div className="flex items-center gap-3">
                  <span className="text-[10px] text-muted-foreground">{message.length}/4,000</span>
                  <Button disabled={!message.trim() || planning.isPending} onClick={() => submit()}>
                    {planning.isPending ? <LoaderCircle className="animate-spin" /> : <Sparkles />}
                    {planning.isPending ? "Planning…" : "Plan workflow"}
                    {!planning.isPending && <ArrowRight />}
                  </Button>
                </div>
              </div>
            </div>
          )}
          {validation && (
            <p className="form-error" role="alert">
              {validation}
            </p>
          )}
          {planning.error && (
            <div className="notice error mt-4" role="alert">
              <Info size={17} />
              <div>
                {planning.error.message}
                <p className="mt-2 text-[10px]">
                  No fallback data was used. You can retry planning manually.
                </p>
              </div>
            </div>
          )}
          {planning.isPending && (
            <div role="status" className="notice mt-4">
              <LoaderCircle size={18} className="animate-spin" />
              {DEMO_MODE ? "Simulating a workflow plan…" : "Preparing a workflow draft…"} No actions
              have executed.
            </div>
          )}
          {plan?.status === "needs_clarification" && (
            <div
              className="intent-clarification mt-5"
              role="region"
              aria-label="Clarification needed"
            >
              <CornerDownRight size={20} />
              <div>
                <p className="eyebrow">MORE INFORMATION NEEDED</p>
                <h3>{plan.question}</h3>
                <p className="mt-3 text-xs text-muted-foreground">
                  Original instruction: “{originalInstruction}”
                </p>
                <label className="mt-4 block text-xs font-medium" htmlFor="clarification-detail">
                  Your answer
                </label>
                <textarea
                  id="clarification-detail"
                  className="field mt-2 min-h-24 w-full"
                  maxLength={2000}
                  value={clarificationDetail}
                  disabled={planning.isPending}
                  onChange={(event) => setClarificationDetail(event.target.value)}
                  placeholder="Add the missing product, value, date or other detail…"
                />
                <Button
                  className="mt-3"
                  disabled={!clarificationDetail.trim() || planning.isPending}
                  onClick={() => submit(clarificationDetail)}
                >
                  Continue planning <ArrowRight size={15} />
                </Button>
              </div>
            </div>
          )}
          {plan?.status === "ready" ? (
            <>
              <IntentPreview
                intent={plan.intent}
                instruction={originalInstruction || submittedMessage}
                context={plannedContext}
              />
              {plan.intent["entity_type"] === "product" && plannedProductIds.length > 0 && (
                <div
                  className="workflow-selected-resources"
                  aria-label="Selected products used in this plan"
                >
                  <span>Selected products</span>
                  {plannedProductIds.map((id) => (
                    <DataBoundary key={id}>
                      <SelectedProductLabel id={id} />
                    </DataBoundary>
                  ))}
                </div>
              )}
              <DraftDetail
                key={plan.workflow.draft_id}
                draft={plan.workflow}
                dateSemantics={plan.date_semantics}
                onRevise={() => {
                  setPlan(null);
                  requestAnimationFrame(() => inputRef.current?.focus());
                }}
              />
            </>
          ) : (
            <section className="mt-7">
              <div className="section-heading">
                <h2 className="section-title">A few ideas to get started</h2>
                <span className="text-[10px] text-muted-foreground">Suggested instructions</span>
              </div>
              <div className="prompt-grid">
                {prompts
                  .filter((p) => !p.text.includes("report") || can("reports.generate"))
                  .filter((p) => p.category !== "Update a product" || can("products.update"))
                  .map((p) => (
                    <Button
                      variant="outline"
                      key={p.text}
                      className="prompt-card"
                      onClick={() => selectPrompt(p.text)}
                      disabled={planning.isPending}
                    >
                      <span className={`icon-tile tone-${p.tone}`}>
                        <p.icon />
                      </span>
                      <span className="prompt-card-title">{p.category}</span>
                      <span className="prompt-card-text">{p.text}</span>
                      <ArrowUpRight className="prompt-arrow" />
                    </Button>
                  ))}
              </div>
            </section>
          )}
        </div>
        {plan?.status !== "ready" && (
          <aside className="context-column">
            <section className="context-panel">
              <div className="panel-heading">
                <h2 className="section-title flex items-center gap-2">
                  <Layers size={15} />
                  Application context
                </h2>
                <span className="status-dot" title="Context ready" />
              </div>
              <div className="context-body">
                <div className="context-row">
                  <span className="context-label">Current page</span>
                  <span className="context-value capitalize">
                    {context.current_route.replace("/", "")}
                  </span>
                </div>
                <div className="context-row">
                  <span className="context-label">Selected products</span>
                  <span className="context-value">
                    {context.selected_product_ids?.length || "None"}
                  </span>
                </div>
                {context.selected_product_ids?.map((id) => (
                  <DataBoundary key={id}>
                    <SelectedProductLabel id={id} />
                  </DataBoundary>
                ))}
                <div className="context-row">
                  <span className="context-label">Selected payment</span>
                  <span className="context-value">
                    {context.selected_payment_reference || "None"}
                  </span>
                </div>
                <div className="context-row">
                  <span className="context-label">Active filters</span>
                  <span className="context-value">
                    {Object.entries(context.active_filters || {})
                      .filter(([, value]) => value !== undefined)
                      .map(([key, value]) => `${key}: ${value}`)
                      .join(", ") || "None"}
                  </span>
                </div>
                <label className="mb-2 flex items-center gap-2 text-[11px] text-muted-foreground">
                  <Globe2 size={13} />
                  Timezone
                </label>
                <SelectField
                  label="Timezone"
                  value={context.timezone}
                  onChange={(timezone) => setContext({ ...context, timezone })}
                  className="w-full"
                  options={[
                    "Asia/Kolkata",
                    "UTC",
                    "America/New_York",
                    "Europe/London",
                    "Asia/Singapore",
                    "Australia/Sydney",
                  ].map((t) => ({ value: t, label: t }))}
                />
                {(context.selected_product_ids?.length || context.selected_payment_id) && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="mt-3 w-full text-muted-foreground"
                    onClick={() =>
                      setContext({
                        current_route: context.current_route,
                        timezone: context.timezone,
                      })
                    }
                  >
                    <X />
                    Clear selection
                  </Button>
                )}
              </div>
              <div className="context-foot">
                <ShieldCheck size={15} className="mt-1 shrink-0" />
                <span>
                  Only relevant page context is shared.
                  <br />
                  Credentials and personal data stay private.
                </span>
              </div>
            </section>
            <section className="capabilities mt-6">
              <div className="section-heading">
                <h2 className="section-title">Your available capabilities</h2>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Show available actions"
                  title="Show available actions"
                  onClick={() => setCapabilities(!capabilities)}
                >
                  <CircleHelp className="size-4 text-muted-foreground" />
                </Button>
              </div>
              <div className="capability-list">
                {can("products.view") && (
                  <div className="capability-item">
                    <span className="icon-tile tone-success">
                      <Package size={15} />
                    </span>
                    <div>
                      <strong>Product intelligence</strong>
                      <p>
                        {can("products.update")
                          ? "Search, compare & update products"
                          : "Search, compare & check availability"}
                      </p>
                    </div>
                  </div>
                )}
                {can("payments.view") && (
                  <div className="capability-item">
                    <span className="icon-tile tone-warning">
                      <CreditCard size={15} />
                    </span>
                    <div>
                      <strong>Payment investigation</strong>
                      <p>Find transactions & trace failures</p>
                    </div>
                  </div>
                )}
                {can("reports.view") && (
                  <div className="capability-item">
                    <span className="icon-tile tone-primary">
                      <FileSpreadsheet size={15} />
                    </span>
                    <div>
                      <strong>Sales reporting</strong>
                      <p>Summarize revenue & export Excel</p>
                    </div>
                  </div>
                )}
              </div>
              {capabilities && (
                <div className="mt-4">
                  <DataBoundary>
                    <ActionMetadata />
                  </DataBoundary>
                </div>
              )}
              {DEMO_MODE && (
                <details className="mt-6 text-[10px] text-muted-foreground">
                  <summary className="cursor-pointer">Demo test scenarios</summary>
                  <div className="mt-2 grid gap-2">
                    {[
                      "Compare products.",
                      "Simulate a failed workflow for a sales report.",
                      "Test provider unavailable.",
                      "Test permission denied.",
                    ].map((text) => (
                      <Button
                        key={text}
                        size="sm"
                        variant="outline"
                        className="h-auto whitespace-normal py-2 text-[10px]"
                        onClick={() => selectPrompt(text)}
                      >
                        {text}
                      </Button>
                    ))}
                  </div>
                </details>
              )}
            </section>
          </aside>
        )}
      </div>
      {plan?.status !== "ready" && can("workflows.view") && (
        <section className="activity-section">
          <div className="section-heading">
            <div className="flex items-center gap-2">
              <Workflow size={16} className="text-muted-foreground" />
              <h2 className="section-title">Recent workflows</h2>
            </div>
            <Button asChild variant="link" size="sm">
              <Link to="/workflows" search={{}}>
                View all
                <ArrowUpRight />
              </Link>
            </Button>
          </div>
          <DataBoundary>
            <RecentActivity />
          </DataBoundary>
        </section>
      )}
      <div className="footer-note">
        <ShieldCheck size={11} />
        Permission-aware. Human-approved. Always traceable.
      </div>
    </>
  );
}
function SelectedProductLabel({ id }: { id: string }) {
  const { data } = useSuspenseQuery(queries.product(id));
  return (
    <span className="chip">
      <Package size={11} />
      {data.name}
    </span>
  );
}
function ActionMetadata() {
  const { data } = useSuspenseQuery(queries.actions());
  return (
    <div className="grid gap-3">
      {data.map((a) => (
        <details key={a.name} className="text-[10px]">
          <summary className="cursor-pointer font-medium">{friendlyLabel(a.name)}</summary>
          <p className="my-2 text-muted-foreground">{a.description}</p>
          <p>{a.requires_confirmation ? "Approval required before execution" : "Ready to use"}</p>
        </details>
      ))}
    </div>
  );
}
export function RecentActivity() {
  const { data } = useSuspenseQuery(queries.drafts({ page: 1, page_size: 3 }));
  const [detail, setDetail] = useState<Draft | null>(null);
  if (!data.items.length)
    return (
      <Empty
        title="No workflows yet"
        description="Your first workflow will appear here after planning."
      />
    );
  return (
    <>
      <div className="table-frame">
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Workflow</th>
                <th>Actions</th>
                <th>Draft state</th>
                <th>Created</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.items.map((d) => (
                <tr key={d.draft_id}>
                  <td>
                    <div className="flex items-center gap-3">
                      <span
                        className={`icon-tile ${d.requires_confirmation ? "tone-primary" : "tone-info"}`}
                      >
                        <Workflow size={14} />
                      </span>
                      <span className="font-medium">{d.workflow_name}</span>
                    </div>
                  </td>
                  <td>{d.steps.length} steps</td>
                  <td>
                    <Status
                      value={
                        d.requires_confirmation
                          ? d.approved
                            ? "approved"
                            : "awaiting_approval"
                          : "ready"
                      }
                    />
                  </td>
                  <td className="text-muted-foreground">{dateLabel(d.created_at)}</td>
                  <td>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Review ${d.workflow_name}`}
                      onClick={() => setDetail(detail?.draft_id === d.draft_id ? null : d)}
                    >
                      <ArrowUpRight />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {detail && <DraftDetail key={detail.draft_id} draft={detail} />}
    </>
  );
}
