#!/usr/bin/bash
set -euo pipefail

UUID="amneziawg-indicator@local"
VERSION="1.0.0"
SCRIPT_DIR="$(cd -- "$(dirname -- "$0")" && pwd)"
SOURCE_DIR="${SCRIPT_DIR}/${UUID}"
IS_RUSSIAN=false
if [[ "${LC_ALL:-${LC_MESSAGES:-${LANG:-en}}}" == ru* ]]; then
    IS_RUSSIAN=true
fi

msg() {
    printf 'AmneziaWG Indicator %s: %s\n' "$VERSION" "$1"
}

err() {
    if [[ "$IS_RUSSIAN" == true ]]; then
        printf 'Ошибка: %s\n' "$1" >&2
    else
        printf 'Error: %s\n' "$2" >&2
    fi
}

if [[ -z "${HOME:-}" ]]; then
    err "Не задан домашний каталог HOME." "HOME is not set."
    exit 1
fi

EXTENSIONS_DIR="${XDG_DATA_HOME:-${HOME}/.local/share}/gnome-shell/extensions"
DEST_DIR="${EXTENSIONS_DIR}/${UUID}"

if ! command -v gnome-extensions >/dev/null 2>&1; then
    err "Не найдена команда gnome-extensions. Требуется GNOME Shell 51." \
        "gnome-extensions command not found. GNOME Shell 51 is required."
    exit 1
fi

if [[ ! -f "${SOURCE_DIR}/metadata.json" || ! -f "${SOURCE_DIR}/extension.js" ||
      ! -f "${SOURCE_DIR}/prefs.js" ||
      ! -f "${SOURCE_DIR}/schemas/org.gnome.shell.extensions.amneziawg-indicator.gschema.xml" ]]; then
    err "Файлы расширения не найдены в ${SOURCE_DIR}." \
        "Extension files are missing in ${SOURCE_DIR}."
    exit 1
fi

if ! command -v glib-compile-schemas >/dev/null 2>&1; then
    err "Не найдена команда glib-compile-schemas." \
        "glib-compile-schemas command not found."
    exit 1
fi

mkdir -p "$EXTENSIONS_DIR"
rm -rf "$DEST_DIR"
cp -a "$SOURCE_DIR" "$DEST_DIR"
glib-compile-schemas "${DEST_DIR}/schemas"
gnome-extensions enable "$UUID"

if [[ "${LC_ALL:-${LC_MESSAGES:-${LANG:-en}}}" == ru* ]]; then
    msg "Расширение установлено и включено: ${DEST_DIR}"
else
    msg "Extension installed and enabled: ${DEST_DIR}"
fi
