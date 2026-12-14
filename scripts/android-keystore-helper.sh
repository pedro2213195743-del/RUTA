#!/usr/bin/env bash
set -euo pipefail

# Herramienta segura de inspección, generación y respaldo cifrado AES-256 PBKDF2 de la llave permanente RUTA Android.
# Reglas de seguridad:
# 1. Jamás sobrescribe un archivo keystore existente.
# 2. Jamás permite guardar un keystore sin cifrar dentro del árbol Git del repositorio (resolviendo symlinks).
# 3. Permite cifrar y restaurar respaldos con AES-256-CBC + PBKDF2-HMAC-SHA256 (600,000 iteraciones) + verificación SHA-256.

if git_top="$(git rev-parse --show-toplevel 2>/dev/null)" && [[ -n "$git_top" ]]; then
  REPO_ROOT="$(cd "$git_top" && pwd -P)"
else
  SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd -P)"
  REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd -P)"
fi

assert_outside_repo() {
  local target_path="$1"
  mkdir -p "$(dirname "$target_path")"
  local abs_target
  abs_target="$(cd "$(dirname "$target_path")" && pwd -P)/$(basename "$target_path")"
  case "$abs_target" in
    "${REPO_ROOT}"/*)
      echo "BLOQUEADO POR SEGURIDAD: No se permite guardar llaves fuera de cifrado dentro del repositorio (${REPO_ROOT})." >&2
      exit 1
      ;;
  esac
  printf '%s' "$abs_target"
}

sha256_file() {
  local f="$1"
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$f" | awk '{print $1}'
  else
    openssl dgst -sha256 "$f" | awk '{print $NF}'
  fi
}

usage() {
  cat <<'EOF'
Uso:
  scripts/android-keystore-helper.sh inspect-apk <archivo.apk>
      Muestra propietario y huella SHA-256 del certificado de un APK ya distribuido.

  scripts/android-keystore-helper.sh verify-keystore <ruta_keystore.p12> <alias>
      Muestra la huella pública SHA-256 de tu keystore permanente.

  scripts/android-keystore-helper.sh generate-permanent <ruta_fuera_del_repo/ruta-permanent.p12> [alias]
      Genera un keystore PKCS12 RSA-4096 permanente (10,000 días) FUERA del repositorio e imprime Base64 para GitHub Secrets.

  scripts/android-keystore-helper.sh encrypt-backup <ruta_keystore.p12> <salida.p12.enc>
      Cifra tu keystore permanente con AES-256-CBC + PBKDF2-SHA256 (600,000 iteraciones) y guarda su huella .sha256
      para respaldarlo de forma segura en Google Drive, correo o memoria USB (estrategia 3-2-1).
      (Usa RUTA_BACKUP_PASSPHRASE en entorno para automatización o solicita frase interactiva).

  scripts/android-keystore-helper.sh decrypt-backup <entrada.p12.enc> <destino_fuera_del_repo.p12>
      Descifra un respaldo .p12.enc fuera del repositorio sin sobrescribir archivos existentes y comprueba su integridad SHA-256.
EOF
}

cmd="${1:-}"
case "$cmd" in
  inspect-apk)
    apk_path="${2:-}"
    if [[ -z "$apk_path" || ! -f "$apk_path" ]]; then
      echo "Error: especifica la ruta a un archivo .apk existente." >&2
      exit 1
    fi
    echo "=== Certificado actual del APK: ${apk_path} ==="
    keytool -printcert -jarfile "$apk_path" | grep -E "(Propietario|Owner|Emisor|Issuer|Válido|Valid|SHA256:)"
    ;;

  verify-keystore)
    ks_path="${2:-}"
    alias_name="${3:-}"
    if [[ -z "$ks_path" || ! -f "$ks_path" || -z "$alias_name" ]]; then
      echo "Error: especifica <ruta_keystore.p12> y <alias>." >&2
      exit 1
    fi
    keytool -list -v -keystore "$ks_path" -alias "$alias_name" | grep -E "(Alias|Propietario|Owner|Válido|Valid|SHA256:)"
    ;;

  generate-permanent)
    out_ks="${2:-}"
    alias_name="${3:-ruta_release}"
    if [[ -z "$out_ks" ]]; then
      echo "Error: indica una ruta de salida FUERA del repositorio (ej. \$HOME/ruta-secrets/ruta-permanent.p12)." >&2
      exit 1
    fi
    abs_out="$(assert_outside_repo "$out_ks")"
    if [[ -e "$abs_out" ]]; then
      echo "BLOQUEADO POR SEGURIDAD: El archivo ${abs_out} ya existe. No se sobrescribirá una llave existente." >&2
      exit 1
    fi

    umask 077
    ks_pass="$(openssl rand -base64 36 | tr -dc 'A-Za-z0-9' | head -c 32)"
    keytool -genkeypair \
      -keystore "$abs_out" \
      -storetype PKCS12 \
      -storepass "$ks_pass" \
      -keypass "$ks_pass" \
      -alias "$alias_name" \
      -keyalg RSA \
      -keysize 4096 \
      -validity 10000 \
      -dname "CN=RUTA Movilidad Produccion, OU=Ingenieria Movil, O=RUTA, L=Ocoyucan, ST=Puebla, C=MX" >/dev/null 2>&1
    chmod 600 "$abs_out"

    b64_out="${abs_out}.base64.txt"
    base64 "$abs_out" | tr -d '\n\r ' > "$b64_out"
    chmod 600 "$b64_out"

    sha256_fp="$(keytool -list -v -keystore "$abs_out" -storepass "$ks_pass" -alias "$alias_name" | grep -i "SHA256:" | head -n 1 | awk '{print $2}')"

    echo "Keystore permanente generado exitosamente fuera del repositorio:"
    echo "  Archivo PKCS12:                           ${abs_out}"
    echo "  Archivo Base64 para RUTA_KEYSTORE_BASE64: ${b64_out}"
    echo "  Alias (RUTA_KEY_ALIAS):                   ${alias_name}"
    echo "  Huella pública SHA-256 del certificado:   ${sha256_fp}"
    echo "  CONTRASEÑA GENERADA:                      ${ks_pass}"
    ;;

  encrypt-backup)
    src_ks="${2:-}"
    enc_out="${3:-}"
    if [[ -z "$src_ks" || ! -f "$src_ks" || -z "$enc_out" ]]; then
      echo "Error: especifica <ruta_keystore.p12> existente y <salida.p12.enc>." >&2
      exit 1
    fi
    if [[ -e "$enc_out" ]]; then
      echo "BLOQUEADO POR SEGURIDAD: ${enc_out} ya existe." >&2
      exit 1
    fi
    umask 077
    mkdir -p "$(dirname "$enc_out")"
    orig_hash="$(sha256_file "$src_ks")"

    if [[ -n "${RUTA_BACKUP_PASSPHRASE:-}" ]]; then
      openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -md sha256 -salt \
        -in "$src_ks" -out "$enc_out" -pass env:RUTA_BACKUP_PASSPHRASE
    else
      openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -md sha256 -salt \
        -in "$src_ks" -out "$enc_out"
    fi
    printf '%s\n' "$orig_hash" > "${enc_out}.sha256"
    chmod 600 "$enc_out" "${enc_out}.sha256"
    echo "Respaldo cifrado AES-256 PBKDF2 generado:"
    echo "  Archivo cifrado (seguro para Drive/USB): ${enc_out}"
    echo "  Huella de verificación SHA-256:          ${orig_hash}"
    ;;

  decrypt-backup)
    enc_in="${2:-}"
    restored_out="${3:-}"
    if [[ -z "$enc_in" || ! -f "$enc_in" || -z "$restored_out" ]]; then
      echo "Error: especifica <entrada.p12.enc> y <destino_fuera_del_repo.p12>." >&2
      exit 1
    fi
    abs_restored="$(assert_outside_repo "$restored_out")"
    if [[ -e "$abs_restored" ]]; then
      echo "BLOQUEADO POR SEGURIDAD: ${abs_restored} ya existe. No se sobrescribirá." >&2
      exit 1
    fi
    umask 077
    if [[ -n "${RUTA_BACKUP_PASSPHRASE:-}" ]]; then
      openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -md sha256 \
        -in "$enc_in" -out "$abs_restored" -pass env:RUTA_BACKUP_PASSPHRASE
    else
      openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -md sha256 \
        -in "$enc_in" -out "$abs_restored"
    fi
    chmod 600 "$abs_restored"
    restored_hash="$(sha256_file "$abs_restored")"
    if [[ -f "${enc_in}.sha256" ]]; then
      expected_hash="$(tr -d ' \n\r' < "${enc_in}.sha256")"
      if [[ "$restored_hash" != "$expected_hash" ]]; then
        rm -f "$abs_restored"
        echo "ERROR CRÍTICO: La huella SHA-256 restaurada no coincide con el respaldo original." >&2
        exit 1
      fi
    fi
    echo "Keystore restaurado y verificado íntegramente (SHA-256: ${restored_hash}) en: ${abs_restored}"
    ;;

  *)
    usage
    exit 1
    ;;
esac
