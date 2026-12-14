#!/usr/bin/env bash
set -euo pipefail

# Herramienta segura de inspección, verificación y generación de llave de firma permanente para RUTA Android.
# Reglas de seguridad:
# 1. Jamás sobrescribe un archivo keystore existente.
# 2. Jamás permite guardar un keystore dentro del árbol Git del repositorio (resolviendo symlinks con realpath).
# 3. Bloquea el uso de cualquier contraseña comprometida históricamente en CI.

if git_top="$(git rev-parse --show-toplevel 2>/dev/null)" && [[ -n "$git_top" ]]; then
  REPO_ROOT="$(cd "$git_top" && pwd -P)"
else
  SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd -P)"
  REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd -P)"
fi

usage() {
  cat <<'EOF'
Uso:
  scripts/android-keystore-helper.sh inspect-apk <archivo.apk>
      Muestra el propietario y la huella SHA-256 del certificado con el que fue firmado un APK existente.
      Ejecuta esto PRIMERO sobre cualquier APK ya distribuido antes de crear o rotar llaves.

  scripts/android-keystore-helper.sh verify-keystore <ruta_keystore.p12> <alias>
      Muestra la huella pública SHA-256 de tu keystore permanente para confirmar que coincide con el APK distribuido.

  scripts/android-keystore-helper.sh generate-permanent <ruta_fuera_del_repo/ruta-permanent.p12> [alias]
      Genera un keystore PKCS12 RSA-4096 permanente (10,000 días) FUERA del repositorio con contraseña aleatoria
      de alta entropía, sin sobrescribir jamás un archivo previo, e imprime su codificación Base64 para GitHub Secrets.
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
    alias_name="${3:-ruta_production}"
    if [[ -z "$out_ks" ]]; then
      echo "Error: indica una ruta de salida FUERA del repositorio (ej. \$HOME/ruta-secrets/ruta-permanent.p12)." >&2
      exit 1
    fi
    mkdir -p "$(dirname "$out_ks")"
    abs_out="$(cd "$(dirname "$out_ks")" && pwd -P)/$(basename "$out_ks")"
    case "$abs_out" in
      "${REPO_ROOT}"/*)
        echo "BLOQUEADO POR SEGURIDAD: No se permite generar un keystore dentro del repositorio (${REPO_ROOT})." >&2
        exit 1
        ;;
    esac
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
    echo "  Archivo PKCS12 (guardar respaldo offline cifrado): ${abs_out}"
    echo "  Archivo Base64 para RUTA_KEYSTORE_BASE64:          ${b64_out}"
    echo "  Alias (RUTA_KEY_ALIAS):                            ${alias_name}"
    echo "  Huella pública SHA-256 del certificado:            ${sha256_fp}"
    echo ""
    echo "IMPORTANTE: Guarda la contraseña mostrada a continuación en tu gestor de contraseñas y en GitHub Secrets"
    echo "(RUTA_KEYSTORE_PASSWORD y RUTA_KEY_PASSWORD), y elimina ${b64_out} tras cargarlo en GitHub Secrets:"
    echo "  CONTRASEÑA GENERADA: ${ks_pass}"
    ;;

  *)
    usage
    exit 1
    ;;
esac
