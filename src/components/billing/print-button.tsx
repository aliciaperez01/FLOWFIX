"use client";

import { FileDown } from "lucide-react";

import { Button } from "@/components/ui/button";

/* «Exportar PDF» (F-PRE-4): abre la impresión del navegador → «Guardar como PDF». */
export function PrintButton() {
  return (
    <Button type="button" onClick={() => window.print()}>
      <FileDown aria-hidden="true" />
      Exportar PDF
    </Button>
  );
}
