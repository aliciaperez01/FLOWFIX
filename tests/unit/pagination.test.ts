import { describe, expect, it } from "vitest";

import { LIST_PAGE_SIZE, listHref, paginate, parsePage } from "@/lib/pagination";

/* Issue #48 · criterio 5: página fuera de rango se acota y los enlaces conservan los filtros. */
describe("#48 CA-5 paginación de listas compactas", () => {
  it("acota la página, conserva filtros en la URL y descarta ?page= no válido", () => {
    expect(LIST_PAGE_SIZE).toBe(10);
    const items = Array.from({ length: 23 }, (_, i) => i);

    const last = paginate(items, 999);
    expect(last).toMatchObject({ page: 3, pageCount: 3, total: 23 });
    expect(last.items).toEqual([20, 21, 22]);
    expect(paginate(items, -4).page).toBe(1);
    expect(paginate([], 7)).toMatchObject({ items: [], page: 1, pageCount: 1 });

    for (const bad of ["abc", "0", "1.5", undefined]) expect(parsePage(bad)).toBe(1);
    expect(parsePage(["4", "9"])).toBe(4);

    expect(listHref("/clients", { q: "Triana", status: "all" }, 3)).toBe("/clients?q=Triana&status=all&page=3");
    expect(listHref("/clients", { q: "", status: "" }, 1)).toBe("/clients");
  });
});
