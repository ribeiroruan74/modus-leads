"use client";
import { useActionState } from "react";
import { ArrowRight } from "lucide-react";
import { signIn } from "@/lib/actions/auth";
import { Alert, Button, Field, Input, Spinner } from "@/components/ui";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(signIn, undefined);
  return (
    <form action={action} className="mt-8 space-y-4">
      <input type="hidden" name="next" value={next} />
      <Field label="E-mail" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="email" required autoFocus placeholder="voce@modussolutions.com.br" />
      </Field>
      <Field label="Senha" htmlFor="password">
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      <Button type="submit" variant="primary" size="lg" className="w-full" disabled={pending}>
        {pending ? <Spinner /> : <>Entrar <ArrowRight className="size-4" /></>}
      </Button>
    </form>
  );
}
