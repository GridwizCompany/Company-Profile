#!/usr/bin/env bash
set -Eeuo pipefail

# Run after git pull: bash scripts/deploy-survey.sh
# Keeps the existing service/host port; builds before replacing its container.
repo_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd -- "$repo_root"
service='company-profile-git'
export SURVEY_API_BASE_URL="${SURVEY_API_BASE_URL:-https://reflowapi.ptms3.com}"
export NEXT_PUBLIC_SITE_URL="${NEXT_PUBLIC_SITE_URL:-https://gridwizenm.com}"
temporary_env=''
phase='persiapan'
cleanup() { if [[ -n "$temporary_env" && -f "$temporary_env" ]]; then rm -f -- "$temporary_env"; fi; }
trap cleanup EXIT
trap 'printf "\nGAGAL pada tahap %s. Lihat pesan error di atas.\n" "$phase" >&2' ERR

printf '\n=== DEPLOY COMPANY PROFILE + SURVEY ===\n'
git log -1 --format='Source: %h %s'
[[ -f src/app/survey/page.tsx && -f src/app/api/survey/route.ts ]] || {
  printf 'Source survei belum lengkap. Pull kode terbaru terlebih dahulu.\n' >&2; exit 1;
}
[[ -f Dockerfile.survey && -f compose.survey-runtime.yaml ]] || {
  printf 'File deployment survei belum lengkap. Pull kode terbaru terlebih dahulu.\n' >&2; exit 1;
}
[[ "$SURVEY_API_BASE_URL" =~ ^https?://[^[:space:]]+$ ]] || {
  printf 'SURVEY_API_BASE_URL harus berupa URL HTTP/HTTPS tanpa spasi.\n' >&2; exit 1;
}
[[ "$NEXT_PUBLIC_SITE_URL" =~ ^https?://[^[:space:]]+$ ]] || {
  printf 'NEXT_PUBLIC_SITE_URL harus berupa URL HTTP/HTTPS tanpa spasi.\n' >&2; exit 1;
}
command -v docker >/dev/null || { printf 'Docker tidak ditemukan.\n' >&2; exit 1; }
docker_cmd=(docker)
if ! docker info >/dev/null 2>&1; then docker_cmd=(sudo docker); fi
"${docker_cmd[@]}" info >/dev/null

compose_file=''
for candidate in compose.yaml compose.yml docker-compose.yaml docker-compose.yml; do
  if [[ -f "$candidate" ]]; then compose_file="$candidate"; break; fi
done
[[ -n "$compose_file" ]] || { printf 'File Compose server tidak ditemukan.\n' >&2; exit 1; }
compose=("${docker_cmd[@]}" compose -f "$compose_file")
for override in compose.override.yaml compose.override.yml docker-compose.override.yaml docker-compose.override.yml; do
  if [[ -f "$override" ]]; then compose+=(-f "$override"); fi
done
if [[ -f compose.survey-env.yaml ]]; then compose+=(-f compose.survey-env.yaml); fi
compose+=(-f compose.survey-runtime.yaml)

phase='menyimpan URL backend'
# Replace these two URLs. Preserve all other existing .env.local configuration.
temporary_env="$(mktemp "$repo_root/.env.local.survey.XXXXXX")"
chmod 600 "$temporary_env"
if [[ -f .env.local ]]; then
  awk '!/^[[:space:]]*(export[[:space:]]+)?(SURVEY_API_BASE_URL|NEXT_PUBLIC_SITE_URL)[[:space:]]*=/' .env.local > "$temporary_env"
fi
printf '\nSURVEY_API_BASE_URL=%s\n' "$SURVEY_API_BASE_URL" >> "$temporary_env"
printf 'NEXT_PUBLIC_SITE_URL=%s\n' "$NEXT_PUBLIC_SITE_URL" >> "$temporary_env"
mv -- "$temporary_env" .env.local
temporary_env=''

phase='validasi konfigurasi Compose'
"${compose[@]}" config --quiet
phase='build image Next.js terbaru'
printf '\nMembangun source terbaru. Container lama diganti setelah build berhasil.\n'
"${compose[@]}" build --build-arg "GIT_COMMIT=$(git rev-parse --short HEAD)" "$service"

phase='menjalankan container terbaru'
"${compose[@]}" up -d --no-deps --force-recreate --wait --wait-timeout 180 "$service"
"${compose[@]}" ps "$service"
container_id="$("${compose[@]}" ps -q "$service")"
[[ -n "$container_id" ]] || { printf 'Container baru tidak ditemukan.\n' >&2; exit 1; }

phase='verifikasi source dalam container'
"${docker_cmd[@]}" inspect "$container_id" --format 'Container: {{.Name}} | dibuat: {{.Created}} | commit: {{index .Config.Labels "org.opencontainers.image.revision"}}'
"${docker_cmd[@]}" exec "$container_id" node -e '
const fs=require("fs");
const found=["/app/.next/server/app/survey.html","/app/.next/server/app/survey/page.js"].some(p=>fs.existsSync(p));
console.log("Artefak survey:",found?"ADA":"TIDAK ADA");
if(!found)process.exit(1);
'

phase='verifikasi halaman dan API survei'
if ! "${docker_cmd[@]}" exec "$container_id" node -e '
(async()=>{
  for(const path of ["/survey","/api/survey"]){
    const r=await fetch("http://127.0.0.1:80"+path,{signal:AbortSignal.timeout(25000)});
    console.log(path+" -> HTTP "+r.status);
    if(!r.ok)process.exit(1);
    if(path==="/api/survey"){
      const data=await r.json();
      if(!Array.isArray(data.sections))throw new Error("Definisi survei tidak valid");
      const phone=data.sections.flatMap(s=>s.questions).find(q=>q.id==="q4");
      if(data.version!==3 || data.phoneVerification!=="SMS_OTP_V1" || phone?.required!==true){
        throw new Error("Backend survei belum v3 dengan nomor HP wajib dan OTP. Deploy backend terbaru sebelum memakai formulir ini.");
      }
      console.log("API backend v3 terhubung; nomor HP wajib dan verifikasi OTP aktif.");
    }
  }
  // Intentionally invalid input: verify routes without sending a real SMS.
  for(const action of ["send","verify"]){
    const r=await fetch("http://127.0.0.1:80/api/survey/otp/"+action,{
      method:"POST",headers:{"Content-Type":"application/json"},body:"{}",signal:AbortSignal.timeout(30000)
    });
    const body=await r.json().catch(()=>null);
    if(r.status!==400 || !body?.message)throw new Error("Rute OTP "+action+" belum siap (HTTP "+r.status+"). Periksa build website, proxy, dan backend.");
    console.log("Rute OTP "+action+" -> JSON valid; tidak mengirim SMS uji.");
  }
})().catch(e=>{console.error(e.message);process.exit(1)});
'; then
  printf '\nContainer website sudah diperbarui, tetapi pemeriksaan survei/API gagal.\nPeriksa koneksi DNS container serta backend reflowapi.ptms3.com.\n' >&2
  exit 1
fi

printf '\nBERHASIL: website terbaru dan API survei berjalan.\n'
printf 'Buka https://gridwizenm.com/survey\n'
printf 'Jika domain masih menampilkan versi lama sementara pemeriksaan lokal sukses, periksa upstream domain ke port service yang sama (sebelumnya 127.0.0.1:8082).\n'
