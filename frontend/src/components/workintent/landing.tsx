import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BadgeCheck,
  ClipboardCheck,
  FileClock,
  GitBranch,
  LockKeyhole,
  MousePointer2,
  Play,
  ShieldCheck,
  Sparkles,
  Workflow,
} from "lucide-react";
import { Brand } from "./shared";

const stages = [
  { title: "Intent", description: "Describe what you want to accomplish.", icon: MousePointer2 },
  {
    title: "AI Planning",
    description: "See a structured plan built from supported actions.",
    icon: Sparkles,
  },
  {
    title: "Permission Validation",
    description: "Your access is checked before anything runs.",
    icon: LockKeyhole,
  },
  { title: "Approval", description: "Review and approve sensitive changes.", icon: ClipboardCheck },
  { title: "Execution", description: "Run the plan against your application data.", icon: Play },
  {
    title: "Verification",
    description: "Review results and the recorded action trail.",
    icon: BadgeCheck,
  },
] as const;

const features = [
  {
    title: "Work from a goal",
    description:
      "Find products, investigate payments, and create reports without navigating through every screen.",
    icon: Sparkles,
  },
  {
    title: "Review every action",
    description:
      "Inspect the proposed workflow, required permissions, and approvals before execution.",
    icon: GitBranch,
  },
  {
    title: "See real outcomes",
    description:
      "View application results, verification status, and an auditable history of what ran.",
    icon: FileClock,
  },
] as const;

export function LandingPage() {
  return (
    <main className="landing-page">
      <div className="landing-glow landing-glow-one" aria-hidden="true" />
      <div className="landing-glow landing-glow-two" aria-hidden="true" />
      <div className="landing-container">
        <header className="landing-nav">
          <Brand />
          <nav aria-label="Landing navigation">
            <a href="#about">About</a>
            <a href="#features">Features</a>
            <a href="#how-it-works">How it works</a>
          </nav>
          <Link to="/login" className="landing-login">
            Login <ArrowRight size={17} aria-hidden="true" />
          </Link>
        </header>

        <section className="landing-hero" aria-labelledby="landing-title">
          <div className="landing-hero-copy">
            <span className="landing-eyebrow">
              <span /> INTENT-BASED WEB NAVIGATION
            </span>
            <p className="landing-project-name">WebIntentOS – Intent-Based Web Navigation</p>
            <h1 id="landing-title">
              Turn Intent <span>Into Action</span>
            </h1>
            <p className="landing-lead">
              Tell your workspace what you need. WebIntentOS turns a natural-language goal into a
              workflow you can inspect, approve, and run against real application data.
            </p>
            <div className="landing-actions">
              <Link to="/login" className="landing-primary">
                Get started <ArrowRight size={19} aria-hidden="true" />
              </Link>
              <a href="#how-it-works" className="landing-secondary">
                Explore how it works
              </a>
            </div>
            <p className="landing-assurance">
              <ShieldCheck size={17} aria-hidden="true" /> Permission-aware planning · Human
              approval · Auditable execution
            </p>
          </div>

          <div
            className="landing-visual"
            aria-label="Illustration of a goal becoming a verified workflow"
          >
            <div className="landing-visual-orbit landing-visual-orbit-one" aria-hidden="true" />
            <div className="landing-visual-orbit landing-visual-orbit-two" aria-hidden="true" />
            <div className="landing-visual-card">
              <div className="landing-visual-topline">
                <span>
                  <Workflow size={17} aria-hidden="true" /> WORKFLOW PREVIEW
                </span>
                <span className="landing-visual-pill">Ready to review</span>
              </div>
              <div className="landing-visual-intent">
                <span className="landing-visual-intent-icon">
                  <Sparkles size={19} aria-hidden="true" />
                </span>
                <div>
                  <small>YOUR GOAL</small>
                  <strong>Find what matters. Act with confidence.</strong>
                </div>
              </div>
              <div className="landing-visual-steps">
                <div>
                  <span>01</span>
                  <p>Understand the intent</p>
                  <BadgeCheck size={17} aria-hidden="true" />
                </div>
                <div>
                  <span>02</span>
                  <p>Plan supported actions</p>
                  <BadgeCheck size={17} aria-hidden="true" />
                </div>
                <div>
                  <span>03</span>
                  <p>Validate permissions</p>
                  <BadgeCheck size={17} aria-hidden="true" />
                </div>
                <div>
                  <span>04</span>
                  <p>Review before execution</p>
                  <span className="landing-visual-current" />
                </div>
              </div>
              <div className="landing-visual-footer">
                <ShieldCheck size={16} aria-hidden="true" /> You stay in control of what runs
              </div>
            </div>
          </div>
        </section>

        <section id="about" className="landing-about" aria-labelledby="landing-about-title">
          <div>
            <span className="landing-section-label">THE IDEA</span>
            <h2 id="landing-about-title">Your goal is the starting point.</h2>
          </div>
          <p>
            WebIntentOS helps you navigate application work through intent. It connects your
            instruction to predefined actions for products, payments, and reports, then gives you a
            clear plan to review. The backend checks access and executes only the approved workflow.
          </p>
        </section>

        <section id="features" className="landing-section" aria-labelledby="landing-features-title">
          <span className="landing-section-label">BUILT FOR CLEARER WORK</span>
          <h2 id="landing-features-title">Intelligence you can inspect.</h2>
          <div className="landing-features">
            {features.map((feature) => (
              <article className="landing-feature" key={feature.title}>
                <span className="landing-feature-icon">
                  <feature.icon size={22} aria-hidden="true" />
                </span>
                <h3>{feature.title}</h3>
                <p>{feature.description}</p>
              </article>
            ))}
          </div>
        </section>

        <section
          id="how-it-works"
          className="landing-section landing-process"
          aria-labelledby="landing-process-title"
        >
          <span className="landing-section-label">HOW IT WORKS</span>
          <h2 id="landing-process-title">From instruction to verified result.</h2>
          <ol className="landing-process-grid">
            {stages.map((stage, index) => (
              <li key={stage.title}>
                <span className="landing-process-number">0{index + 1}</span>
                <stage.icon size={24} aria-hidden="true" />
                <h3>{stage.title}</h3>
                <p>{stage.description}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="landing-cta">
          <div>
            <span className="landing-section-label">READY TO BEGIN?</span>
            <h2>Make your next action intentional.</h2>
            <p>Sign in to plan your first workflow.</p>
          </div>
          <Link to="/login" className="landing-primary">
            Login to WebIntentOS <ArrowRight size={19} aria-hidden="true" />
          </Link>
        </section>
        <footer className="landing-footer">
          <Brand />
          <span>Intent-based navigation for your workspace.</span>
        </footer>
      </div>
    </main>
  );
}
