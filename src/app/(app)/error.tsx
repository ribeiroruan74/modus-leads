"use client";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button, Card } from "@/components/ui";

export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <Card className="p-10 text-center">
      <div className="mx-auto grid size-11 place-items-center rounded-xl bg-danger/10 text-danger"><AlertTriangle className="size-5" /></div>
      <h1 className="mt-4 text-lg font-semibold">Algo deu errado ao carregar esta página</h1>
      <p className="mt-1.5 text-sm text-muted">Nenhum dado foi alterado. Tente novamente.</p>
      <Button className="mt-6" onClick={reset}><RotateCcw className="size-4" /> Tentar de novo</Button>
    </Card>
  );
}
