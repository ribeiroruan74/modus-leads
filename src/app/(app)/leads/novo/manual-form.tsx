"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { Check } from "lucide-react";
import { Alert, Button, buttonClass, Card, CardHeader, Spinner } from "@/components/ui";
import { blockingPersonalContacts, CompanyFields, ContactsEditor } from "@/components/leads/lead-form";
import { DuplicateResolver } from "@/components/leads/duplicate-resolver";
import { checkDuplicates, createLead, type DuplicateMatch } from "@/lib/actions/leads";
import { normalizeDomainInput } from "@/lib/leads/normalize";
import type { LeadPayload } from "@/lib/leads/schema";
import type { Profile } from "@/lib/types";
import { emptyForm, payloadFromForm, type ReviewForm } from "../../importar/review-state";

export function ManualLeadForm({ members, currentUserId, site }: { members: Pick<Profile, "id" | "full_name" | "email">[]; currentUserId: string; site?: string }) {
  const router = useRouter();
  const [form, setFormState] = useState<ReviewForm>(() => {
    const f = emptyForm(currentUserId);
    if (site) {
      f.website_url = site;
      f.domain = normalizeDomainInput(site) ?? "";
    }
    return f;
  });
  const setForm = useCallback((u: (f: ReviewForm) => ReviewForm) => setFormState((f) => u(f)), []);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<{ message: string; fieldErrors?: Record<string, string> } | null>(null);
  const [dups, setDups] = useState<DuplicateMatch[] | null>(null);
  const [payload, setPayload] = useState<LeadPayload | null>(null);
  const memberName = useCallback((id: string | null) => {
    const m = members.find((x) => x.id === id);
    return m ? m.full_name || m.email : "";
  }, [members]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (!form.name.trim()) return setErr({ message: "Informe o nome da empresa.", fieldErrors: { "company.name": "Obrigatório" } });
    if (blockingPersonalContacts(form.contacts).length) return setErr({ message: "Confirme que os contatos marcados são canais da empresa." });
    setSaving(true);
    const p = payloadFromForm({ ...form, domain: normalizeDomainInput(form.website_url) ?? "" }, null, "manual");
    p.sources = form.website_url ? [{ url: form.website_url, kind: "manual", http_status: null, fetched_at: null }] : [];
    const dup = await checkDuplicates({
      domain: p.company.domain ?? null,
      phones: (p.contacts ?? []).filter((c) => c.kind === "phone" || c.kind === "whatsapp").map((c) => c.value),
      emails: (p.contacts ?? []).filter((c) => c.kind === "email").map((c) => c.value),
    });
    if (dup.ok && dup.data.length) {
      setSaving(false);
      setPayload(p);
      setDups(dup.data);
      return;
    }
    const res = await createLead(p);
    setSaving(false);
    if (res.ok) router.push(`/leads/${res.data.id}`);
    else if (res.duplicates?.length) {
      setPayload(p);
      setDups(res.duplicates);
    } else setErr({ message: res.error, fieldErrors: res.fieldErrors });
  }

  if (dups && payload) {
    return <DuplicateResolver duplicates={dups} payload={payload} memberName={memberName} onCancel={() => (setDups(null), setPayload(null))} onMerged={(id) => router.push(`/leads/${id}`)} />;
  }

  return (
    <form onSubmit={save} className="grid gap-5 xl:grid-cols-[1fr_420px]">
      <Card>
        <CardHeader title="Dados da empresa" />
        <div className="px-5 pb-5">
          <CompanyFields form={form} setForm={setForm} members={members} errors={err?.fieldErrors} />
        </div>
      </Card>
      <div className="space-y-5">
        <Card>
          <CardHeader title="Contatos empresariais" description="Registre apenas canais da empresa." />
          <div className="px-5 pb-5">
            <ContactsEditor contacts={form.contacts} setForm={setForm} />
          </div>
        </Card>
        {err && <Alert tone="danger">{err.message}</Alert>}
        <div className="flex gap-2 justify-end">
          <Link href="/leads" className={buttonClass("ghost")}>Cancelar</Link>
          <Button type="submit" variant="primary" disabled={saving}>{saving ? <Spinner /> : <><Check className="size-4" /> Cadastrar lead</>}</Button>
        </div>
      </div>
    </form>
  );
}
