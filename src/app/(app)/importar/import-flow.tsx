"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import {
  AlertTriangle, ArrowRight, Check, CheckCircle2, ExternalLink, FileSearch, Globe, Info, Lock, RotateCcw, ScanSearch, ShieldCheck, Sparkles, X,
} from "lucide-react";
import { Alert, Badge, Button, buttonClass, Card, CardHeader, Spinner } from "@/components/ui";
import { blockingPersonalContacts, CompanyFields, ContactsEditor } from "@/components/leads/lead-form";
import { DuplicateResolver } from "@/components/leads/duplicate-resolver";
import { checkDuplicates, createLead, type DuplicateMatch } from "@/lib/actions/leads";
import { STEP_LABELS, type ExtractionResult, type ProgressEvent, type ProgressStep } from "@/lib/scraper/types";
import type { LeadPayload } from "@/lib/leads/schema";
import type { Profile } from "@/lib/types";
import { cx } from "@/lib/format";
import { formFromResult, payloadFromForm, type ReviewForm } from "./review-state";

type StepState = { status: "pending" | "running" | "done"; detail?: string };
type Phase = "idle" | "running" | "error" | "review" | "duplicate" | "saved";

const STEPS = [1, 2, 3, 4, 5] as ProgressStep[];
const initialSteps = (): Record<ProgressStep, StepState> => ({ 1: { status: "pending" }, 2: { status: "pending" }, 3: { status: "pending" }, 4: { status: "pending" }, 5: { status: "pending" } });

export function ImportFlow({ members, currentUserId, aiConfigured }: { members: Pick<Profile, "id" | "full_name" | "email">[]; currentUserId: string; aiConfigured: boolean }) {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [steps, setSteps] = useState(initialSteps);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [result, setResult] = useState<ExtractionResult | null>(null);
  const [form, setFormState] = useState<ReviewForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<{ message: string; fieldErrors?: Record<string, string> } | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateMatch[]>([]);
  const [pendingPayload, setPendingPayload] = useState<LeadPayload | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [savedMode, setSavedMode] = useState<"created" | "merged">("created");
  const abortRef = useRef<AbortController | null>(null);

  const setForm = useCallback((u: (f: ReviewForm) => ReviewForm) => setFormState((f) => (f ? u(f) : f)), []);
  const memberName = useCallback((id: string | null) => {
    const m = members.find((x) => x.id === id);
    return m ? m.full_name || m.email : "";
  }, [members]);

  async function analyze(e?: React.FormEvent) {
    e?.preventDefault();
    if (!url.trim() || phase === "running") return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setPhase("running");
    setSteps(initialSteps());
    setError(null);
    setResult(null);
    setSaveError(null);

    try {
      const res = await fetch("/api/import/analyze", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        setError({ message: data.error || "Não foi possível iniciar a análise.", code: data.code });
        setPhase("error");
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let finished = false;
      while (!finished) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const ev = JSON.parse(line) as ProgressEvent;
          if (ev.type === "step") {
            setSteps((s) => ({ ...s, [ev.step]: { status: ev.status, detail: ev.detail } }));
          } else if (ev.type === "result") {
            setResult(ev.result);
            setFormState(formFromResult(ev.result, currentUserId));
            setPhase("review");
            finished = true;
          } else if (ev.type === "error") {
            setError({ message: ev.message, code: ev.code });
            setPhase("error");
            finished = true;
          }
        }
      }
      if (!finished) {
        setError({ message: "A conexão foi interrompida antes do fim da análise." });
        setPhase("error");
      }
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      setError({ message: "Falha de conexão com o servidor." });
      setPhase("error");
    }
  }

  async function save() {
    if (!form) return;
    setSaveError(null);
    if (!form.name.trim()) {
      setSaveError({ message: "Informe o nome da empresa.", fieldErrors: { "company.name": "Obrigatório" } });
      return;
    }
    const personal = blockingPersonalContacts(form.contacts);
    if (personal.length) {
      setSaveError({ message: `Há ${personal.length} contato(s) marcado(s) como possivelmente pessoal. Desmarque ou confirme que são canais da empresa.` });
      return;
    }
    setSaving(true);
    const payload = payloadFromForm(form, result, "url_import");
    const dup = await checkDuplicates({
      domain: payload.company.domain ?? null,
      phones: (payload.contacts ?? []).filter((c) => c.kind === "phone" || c.kind === "whatsapp").map((c) => c.value),
      emails: (payload.contacts ?? []).filter((c) => c.kind === "email").map((c) => c.value),
    });
    if (!dup.ok) {
      setSaving(false);
      setSaveError({ message: dup.error });
      return;
    }
    if (dup.data.length) {
      setSaving(false);
      setDuplicates(dup.data);
      setPendingPayload(payload);
      setPhase("duplicate");
      return;
    }
    const res = await createLead(payload);
    setSaving(false);
    if (res.ok) {
      setSavedId(res.data.id);
      setSavedMode("created");
      setPhase("saved");
      router.refresh();
    } else if (res.duplicates?.length) {
      setDuplicates(res.duplicates);
      setPendingPayload(payload);
      setPhase("duplicate");
    } else {
      setSaveError({ message: res.error, fieldErrors: res.fieldErrors });
    }
  }

  function reset() {
    abortRef.current?.abort();
    setPhase("idle");
    setUrl("");
    setResult(null);
    setFormState(null);
    setError(null);
    setSteps(initialSteps());
    setDuplicates([]);
    setPendingPayload(null);
    setSavedId(null);
  }

  const showHero = phase === "idle" || phase === "running" || phase === "error";

  return (
    <div>
      {showHero && (
        <section className="relative overflow-hidden rounded-[20px] border border-line bg-surface grid-bg">
          <div className="pointer-events-none absolute -right-24 -top-24 size-[420px] rounded-full bg-lime/[0.07] blur-3xl" aria-hidden />
          <div className="relative px-6 py-10 sm:px-12 sm:py-14">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-lime">Smart Scraper</p>
            <h1 className="mt-3 text-3xl sm:text-[40px] font-semibold tracking-[-0.03em] leading-[1.08] max-w-2xl">Importar empresa</h1>
            <p className="mt-3 max-w-xl text-[15px] text-muted">
              Cole o endereço do site. Analisamos até 5 páginas públicas, com evidência e nível de confiança para cada dado.
            </p>
            <form onSubmit={analyze} className="mt-8 flex flex-col sm:flex-row gap-3 max-w-3xl">
              <div className="relative flex-1">
                <Globe className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 size-5 text-graphite" />
                <input
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://empresa.com.br"
                  aria-label="URL da empresa"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  disabled={phase === "running"}
                  autoFocus
                  className="w-full h-14 rounded-[14px] border border-line-strong bg-bg/80 pl-12 pr-4 text-[16px] placeholder:text-subtle focus:outline-none focus:border-lime/60 focus:shadow-[0_0_0_4px_rgb(213_250_114/0.08)] disabled:opacity-60"
                />
              </div>
              <Button type="submit" variant="primary" size="lg" className="h-14 px-7 tracking-[0.04em] uppercase text-[13px]" disabled={!url.trim() || phase === "running"}>
                {phase === "running" ? <Spinner /> : <ScanSearch className="size-5" />}
                Analisar empresa
              </Button>
            </form>
            <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-[12px] text-subtle">
              <span className="inline-flex items-center gap-1.5"><ShieldCheck className="size-3.5" /> Respeita robots.txt</span>
              <span className="inline-flex items-center gap-1.5"><Lock className="size-3.5" /> Sem login, CAPTCHA ou paywall</span>
              <span className="inline-flex items-center gap-1.5"><FileSearch className="size-3.5" /> Só dados empresariais publicados</span>
            </div>
          </div>

          {(phase === "running" || phase === "error") && (
            <div className="relative border-t border-line bg-bg/40 px-6 py-6 sm:px-12">
              <ol className="grid gap-2 sm:grid-cols-5" aria-live="polite">
                {STEPS.map((n) => {
                  const st = steps[n];
                  const failed = phase === "error" && st.status === "running";
                  return (
                    <li key={n} className={cx("rounded-xl border px-3.5 py-3 transition-colors", st.status === "done" ? "border-lime/25 bg-lime/[0.04]" : st.status === "running" ? (failed ? "border-danger/30 bg-danger/[0.05]" : "border-line-strong bg-surface-2") : "border-line")}>
                      <div className="flex items-center gap-2">
                        <span className={cx("grid size-5 place-items-center rounded-full text-[10px] font-semibold", st.status === "done" ? "bg-lime text-carbon" : failed ? "bg-danger text-carbon" : st.status === "running" ? "border border-lime text-lime" : "border border-line-strong text-subtle")}>
                          {st.status === "done" ? <Check className="size-3" strokeWidth={3} /> : failed ? <X className="size-3" strokeWidth={3} /> : st.status === "running" ? <span className="size-1.5 rounded-full bg-lime animate-pulse-dot" /> : n}
                        </span>
                        <span className={cx("text-[12.5px] leading-tight", st.status === "pending" ? "text-subtle" : "text-fg")}>{STEP_LABELS[n]}</span>
                      </div>
                      {st.detail && <p className="mt-1.5 pl-7 text-[11px] text-subtle line-clamp-2">{st.detail}</p>}
                    </li>
                  );
                })}
              </ol>
              {phase === "error" && error && (
                <div className="mt-5 flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border border-danger/30 bg-danger/[0.06] px-4 py-3.5 animate-fade-in" role="alert">
                  <AlertTriangle className="size-5 text-danger shrink-0" />
                  <p className="flex-1 text-sm text-fg/90">{error.message}</p>
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => analyze()}><RotateCcw className="size-3.5" /> Tentar de novo</Button>
                    <Link href={`/leads/novo${url ? `?site=${encodeURIComponent(url)}` : ""}`} className={buttonClass("ghost", "sm")}>Cadastrar manualmente</Link>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {phase === "review" && form && result && (
        <div className="animate-rise">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-lime">Revisão</p>
              <h1 className="mt-1 text-[26px] font-semibold tracking-[-0.02em]">{form.name || result.domain}</h1>
              <p className="mt-1 text-sm text-muted">
                {result.mode === "social"
                  ? "URL de rede social registrada como fonte. Complete os dados manualmente."
                  : `${result.pages.length} página(s) analisada(s) em ${result.domain}. Confira tudo antes de cadastrar.`}
              </p>
            </div>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={reset}><X className="size-4" /> Descartar</Button>
              <Button variant="primary" onClick={save} disabled={saving}>{saving ? <Spinner /> : <><Check className="size-4" /> Confirmar cadastro</>}</Button>
            </div>
          </div>

          {result.warnings.length > 0 && (
            <div className="mb-5 space-y-2">
              {result.warnings.map((w, i) => (
                <Alert key={i} tone="warn">{w}</Alert>
              ))}
            </div>
          )}
          {saveError && <div className="mb-5"><Alert tone="danger">{saveError.message}</Alert></div>}

          <div className="grid gap-5 xl:grid-cols-[1fr_420px]">
            <div className="space-y-5 min-w-0">
              <Card>
                <CardHeader title="Dados da empresa" description="Clique em “ver evidências” para conferir de onde veio cada valor." />
                <div className="px-5 pb-5">
                  <CompanyFields form={form} setForm={setForm} fields={result.fields} members={members} errors={saveError?.fieldErrors} />
                </div>
              </Card>
            </div>
            <div className="space-y-5 min-w-0">
              <Card>
                <CardHeader title="Contatos e presença digital" description="Só os itens marcados serão salvos." />
                <div className="px-5 pb-5">
                  <ContactsEditor contacts={form.contacts} setForm={setForm} />
                </div>
              </Card>
              <Card>
                <CardHeader title="Análise de oportunidade" icon={<Sparkles className="size-3.5 text-lime" />} />
                <div className="px-5 pb-5">
                  <Button className="w-full" disabled>
                    <Sparkles className="size-4" /> Analisar oportunidade
                  </Button>
                  <p className="mt-2.5 text-[12px] text-subtle leading-relaxed">
                    {aiConfigured
                      ? "Disponível na Fase 2: a análise com Claude será feita na ficha do lead, depois do cadastro."
                      : "Indisponível: requer ANTHROPIC_API_KEY no servidor (Fase 2). Nenhuma análise simulada é exibida."}
                  </p>
                </div>
              </Card>
              {result.mode === "site" && (
                <Card>
                  <CardHeader title="Fontes analisadas" />
                  <ul className="px-5 pb-5 space-y-2">
                    {result.pages.map((p) => (
                      <li key={p.url} className="flex items-start gap-2 text-[13px]">
                        <CheckCircle2 className="mt-0.5 size-3.5 text-lime shrink-0" />
                        <div className="min-w-0">
                          <a href={p.url} target="_blank" rel="noopener noreferrer nofollow" className="hover:text-lime break-all inline-flex items-center gap-1">
                            {new URL(p.url).pathname || "/"} <ExternalLink className="size-3 text-graphite shrink-0" />
                          </a>
                          <p className="text-[11.5px] text-subtle truncate">{p.title}</p>
                        </div>
                        <Badge className="ml-auto">{{ home: "Inicial", contact: "Contato", about: "Sobre", services: "Serviços", other: "Outra" }[p.role]}</Badge>
                      </li>
                    ))}
                    {result.skipped.map((p) => (
                      <li key={p.url} className="flex items-start gap-2 text-[13px] text-subtle">
                        <Info className="mt-0.5 size-3.5 shrink-0" />
                        <span className="break-all">{new URL(p.url).pathname}: {p.reason}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="px-5 pb-4 text-[11px] text-graphite">Coletado em {new Date(result.fetchedAt).toLocaleString("pt-BR", { timeZone: "America/Recife" })}</p>
                </Card>
              )}
            </div>
          </div>

          <div className="sticky bottom-20 lg:bottom-4 mt-6 flex justify-end">
            <div className="rounded-2xl border border-line-strong bg-surface-2/95 backdrop-blur p-2 flex gap-2 shadow-2xl">
              <Button variant="ghost" onClick={reset}>Descartar</Button>
              <Button variant="primary" onClick={save} disabled={saving}>{saving ? <Spinner /> : <>Confirmar cadastro <ArrowRight className="size-4" /></>}</Button>
            </div>
          </div>
        </div>
      )}

      {phase === "duplicate" && pendingPayload && (
        <DuplicateResolver
          duplicates={duplicates}
          payload={pendingPayload}
          memberName={memberName}
          onCancel={reset}
          onMerged={(id) => {
            setSavedId(id);
            setSavedMode("merged");
            setPhase("saved");
            router.refresh();
          }}
        />
      )}

      {phase === "saved" && savedId && (
        <Card className="p-8 sm:p-12 text-center animate-rise">
          <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-lime text-carbon">
            <Check className="size-7" strokeWidth={2.5} />
          </div>
          <h2 className="mt-5 text-2xl font-semibold tracking-[-0.02em]">{savedMode === "created" ? "Lead cadastrado" : "Empresa atualizada"}</h2>
          <p className="mt-2 text-sm text-muted">Os dados, as fontes e as evidências de coleta foram salvos. O histórico registrou a operação.</p>
          <div className="mt-7 flex flex-wrap justify-center gap-2">
            <Link href={`/leads/${savedId}`} className={buttonClass("primary")}>Abrir ficha <ArrowRight className="size-4" /></Link>
            <Link href="/pipeline" className={buttonClass("secondary")}>Ver pipeline</Link>
            <Button variant="ghost" onClick={reset}><ScanSearch className="size-4" /> Importar outra</Button>
          </div>
        </Card>
      )}
    </div>
  );
}
