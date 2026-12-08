import type { ReactNode } from "react";
import { ArrowRight, Check, Play, ShieldCheck, Sparkles, Workflow } from "lucide-react";
import { Brand } from "./shared";

const stages = [
  { label: "Intent", detail: "Describe the goal", icon: Sparkles },
  { label: "AI Planning", detail: "Build a clear workflow", icon: Workflow },
  { label: "Approval", detail: "Review with confidence", icon: ShieldCheck },
  { label: "Execution", detail: "See the result", icon: Play },
] as const;

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="auth-page">
      <div className="auth-orbit auth-orbit-one" aria-hidden="true" />
      <div className="auth-orbit auth-orbit-two" aria-hidden="true" />
      <div className="auth-layout">
        <section className="auth-story" aria-labelledby="auth-story-title">
          <Brand />
          <div className="auth-story-body">
            <div className="auth-eyebrow">
              <span /> INTELLIGENT WORKFLOWS
            </div>
            <h1 id="auth-story-title">
              Turn Intent
              <br />
              Into <span>Action</span>
            </h1>
            <p className="auth-story-description">
              Tell WebIntentOS what you need. Review a permission-aware plan, approve sensitive
              actions, and see the result in your workspace.
            </p>
            <div className="auth-flow" aria-label="Workflow from intent to execution">
              <div className="auth-flow-heading">
                <span>HOW IT WORKS</span>
                <ArrowRight size={15} aria-hidden="true" />
              </div>
              <ol>
                {stages.map((stage, index) => (
                  <li key={stage.label}>
                    <span className="auth-flow-icon">
                      <stage.icon size={17} aria-hidden="true" />
                    </span>
                    <span className="auth-flow-copy">
                      <strong>{stage.label}</strong>
                      <small>{stage.detail}</small>
                    </span>
                    {index === stages.length - 1 ? (
                      <Check size={16} className="auth-flow-check" aria-hidden="true" />
                    ) : (
                      <span className="auth-flow-number">0{index + 1}</span>
                    )}
                  </li>
                ))}
              </ol>
            </div>
          </div>
          <p className="auth-story-footnote">AI planning · Human approval · Auditable execution</p>
        </section>
        <section className="auth-form-side" aria-label="Account access">
          {children}
        </section>
      </div>
    </main>
  );
}
