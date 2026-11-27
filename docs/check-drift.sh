#!/usr/bin/env bash
# check-drift.sh — Detecta código que cambió sin que cambiara la documentación que lo describe.
#
# Vive en docs/ de cada repo (kit común raysac). Lee docs/docs-map.tsv:
#   <patrón de código>\t<doc1>,<doc2>,...      (# comentarios; patrones con * que cruzan '/')
# Un mapeo está "desfasado" si en el rango algún archivo cambió y coincide con el patrón, pero ninguno
# de sus docs (rutas relativas a la raíz del repo; prefijo, p. ej. docs/informes/informe-tecnico/)
# cambió en el mismo rango.
#
# Uso:  check-drift.sh [BASE [HEAD]]      por defecto BASE = SHA de docs/.docs-sync, HEAD = HEAD
#       check-drift.sh --mark             registra HEAD en docs/.docs-sync (docs al día hasta aquí)
# Salida: lista de desfases; código 0 = al día, 1 = hay desfase, 2 = uso/configuración.
set -euo pipefail
DOCS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
ROOT="$(git -C "$DOCS_DIR" rev-parse --show-toplevel)"
MAP="$DOCS_DIR/docs-map.tsv"; SYNC="$DOCS_DIR/.docs-sync"
cd "$ROOT"
if [ "${1:-}" = "--mark" ]; then git rev-parse HEAD > "$SYNC"; echo "docs/.docs-sync = $(cat "$SYNC")"; exit 0; fi
[ -f "$MAP" ] || { echo "ERROR: falta docs/docs-map.tsv" >&2; exit 2; }
BASE="${1:-}"; HEAD="${2:-HEAD}"
if [ -z "$BASE" ]; then
  [ -f "$SYNC" ] || { echo "ERROR: falta docs/.docs-sync (ejecute check-drift.sh --mark cuando los docs estén al día)" >&2; exit 2; }
  BASE="$(tr -d '[:space:]' < "$SYNC")"
fi
git cat-file -e "$BASE^{commit}" 2>/dev/null || { echo "ERROR: BASE $BASE no existe" >&2; exit 2; }
CHANGED="$(git diff --name-only "$BASE" "$HEAD")"
[ -n "$CHANGED" ] || { echo "OK: sin cambios desde $BASE"; exit 0; }
DRIFT=0
while IFS=$'\t' read -r pat docs || [ -n "$pat" ]; do
  case "$pat" in ''|\#*) continue ;; esac
  hits=(); while IFS= read -r f; do [[ "$f" == $pat ]] && hits+=("$f"); done <<< "$CHANGED"
  [ ${#hits[@]} -gt 0 ] || continue
  touched=0; IFS=',' read -ra ds <<< "$docs"
  for d in "${ds[@]}"; do d="${d# }"; grep -q "^$d" <<< "$CHANGED" && touched=1; done
  if [ $touched -eq 0 ]; then
    DRIFT=1; echo "DESFASE: $pat (${#hits[@]} archivo(s), p. ej. ${hits[0]}) -> revisar: $docs"
  fi
done < "$MAP"
if [ $DRIFT -eq 0 ]; then echo "OK: documentación al día respecto de ${BASE:0:12}..$HEAD"; fi
exit $DRIFT
