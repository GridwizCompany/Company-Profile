#!/usr/bin/env bash
set -Eeuo pipefail

# Read-only deployment diagnosis. Run after pulling this script on the server.
# Does not print .env values, change DNS, pull code, or restart containers.
repo_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd -- "$repo_root"
service="${SURVEY_COMPOSE_SERVICE:-company-profile-git}"
public_url="${SURVEY_SITE_URL:-https://gridwizenm.com}"
public_url="${public_url%/}"

section() { printf '\n=== %s ===\n' "$1"; }

section "SOURCE GIT"
printf 'Folder: %s\n' "$repo_root"
git log -1 --format='Commit: %h %s'
if [[ -f src/app/survey/page.tsx ]]; then
  printf 'Halaman src/app/survey/page.tsx: ADA\n'
else
  printf 'Halaman src/app/survey/page.tsx: TIDAK ADA\n'
fi
if [[ -f src/component/Navbar.tsx ]] && grep -q '/survey' src/component/Navbar.tsx; then
  printf 'Link menu /survey di Navbar: ADA\n'
else
  printf 'Link menu /survey di Navbar: TIDAK ADA\n'
fi

command -v docker >/dev/null || { printf 'Docker tidak tersedia.\n' >&2; exit 1; }
docker_cmd=(docker)
if ! docker info >/dev/null 2>&1; then
  docker_cmd=(sudo docker)
fi
"${docker_cmd[@]}" info >/dev/null

compose_file=''
for candidate in compose.yaml compose.yml docker-compose.yaml docker-compose.yml; do
  if [[ -f "$candidate" ]]; then compose_file="$candidate"; break; fi
done
[[ -n "$compose_file" ]] || { printf 'File Compose tidak ditemukan di folder repo ini.\n' >&2; exit 1; }
compose=("${docker_cmd[@]}" compose -f "$compose_file")
for override in compose.override.yaml compose.override.yml docker-compose.override.yaml docker-compose.override.yml; do
  if [[ -f "$override" ]]; then compose+=(-f "$override"); fi
done
if [[ -f compose.survey-env.yaml ]]; then compose+=(-f compose.survey-env.yaml); fi

section "KONFIGURASI BUILD"
printf 'Service: %s\n' "$service"
if command -v python3 >/dev/null; then
  if ! "${compose[@]}" config --format json | python3 -c '
import json, os, sys
config = json.load(sys.stdin)
name = sys.argv[1]
service = config.get("services", {}).get(name)
if service is None:
    print("Service tidak ditemukan. Service tersedia:", ", ".join(config.get("services", {})))
    sys.exit(1)
build = service.get("build") or {}
if isinstance(build, str):
    build = {"context": build}
context = build.get("context", "")
print("Build context:", context or "(image siap pakai, tanpa build context)")
print("Dockerfile:", build.get("dockerfile", "Dockerfile"))
print("Image:", service.get("image", "(dibuat Compose)"))
print("Ports:", json.dumps(service.get("ports", [])))
print("Volumes:", json.dumps(service.get("volumes", [])))
if context and "://" not in context:
    exists = os.path.isfile(os.path.join(context, "src", "app", "survey", "page.tsx"))
    print("Halaman survey di BUILD CONTEXT:", "ADA" if exists else "TIDAK ADA")
    if not exists:
        print("TEMUAN: build context tidak memuat halaman survei. Periksa folder source yang di-build.")
' "$service"; then
    printf 'Pembacaan konfigurasi build gagal. Lihat pesan di atas.\n'
  fi
else
  printf 'Python3 tidak tersedia; detail build context dilewati.\n'
  "${compose[@]}" config --services
fi

section "CONTAINER COMPANY PROFILE"
"${docker_cmd[@]}" ps --filter name=company-profile --format 'table {{.Names}}\t{{.Image}}\t{{.Ports}}'
container_ids="$("${compose[@]}" ps -q "$service" 2>/dev/null || true)"
if [[ -z "$container_ids" ]]; then
  printf 'Tidak ada container aktif untuk service Compose yang dipilih.\n'
else
  while IFS= read -r container_id; do
    [[ -n "$container_id" ]] || continue
    "${docker_cmd[@]}" inspect "$container_id" --format 'Container: {{.Name}}
Image ID: {{.Image}}
Created: {{.Created}}
Compose folder: {{index .Config.Labels "com.docker.compose.project.working_dir"}}
Compose files: {{index .Config.Labels "com.docker.compose.project.config_files"}}'
    printf 'Artefak halaman survei di container (jika ditemukan):\n'
    "${docker_cmd[@]}" exec "$container_id" sh -c '
      found=0
      for file in /app/.next/server/app/survey.html /app/.next/server/app/survey/page.js /usr/share/nginx/html/survey/index.html; do
        if [ -f "$file" ]; then printf "%s\n" "$file"; found=1; fi
      done
      if [ "$found" = 0 ]; then printf "Tidak ditemukan di lokasi Next.js/Nginx standar.\n"; fi
    ' || printf 'Container tidak mendukung pemeriksaan shell ini.\n'
  done <<< "$container_ids"
fi

section "HALAMAN PUBLIK"
if command -v curl >/dev/null; then
  for path in / /survey /api/survey; do
    code="$(curl -sS -L --connect-timeout 5 --max-time 15 -o /dev/null -w '%{http_code}' "${public_url}${path}" || true)"
    printf '%s%s -> HTTP %s\n' "$public_url" "$path" "$code"
  done
else
  printf 'curl tidak tersedia; pemeriksaan HTTP dilewati.\n'
fi

printf '\nSelesai. Kirim output ini untuk menentukan perbaikan deployment yang tepat.\n'
