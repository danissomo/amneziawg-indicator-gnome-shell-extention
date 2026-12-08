#!/usr/bin/bash
set -euo pipefail

VERSION="1.0.0"
IS_RUSSIAN=false
if [[ "${LC_ALL:-${LC_MESSAGES:-${LANG:-en}}}" == ru* ]]; then
    IS_RUSSIAN=true
fi

error() {
    if [[ "$IS_RUSSIAN" == true ]]; then
        printf 'Ошибка: %s\n' "$1" >&2
    else
        printf 'Error: %s\n' "$2" >&2
    fi
}

if [[ $EUID -ne 0 ]]; then
    if [[ "$IS_RUSSIAN" == true ]]; then
        echo "Запустите от root: sudo $0" >&2
    else
        echo "Run as root: sudo $0" >&2
    fi
    exit 1
fi

CALLING_USER="${SUDO_USER:-}"
if [[ -z "$CALLING_USER" || "$CALLING_USER" == "root" ]]; then
    if [[ "$IS_RUSSIAN" == true ]]; then
        echo "Запустите скрипт через sudo из учётной записи пользователя рабочего стола." >&2
    else
        echo "Run this script with sudo from the desktop user account." >&2
    fi
    exit 1
fi

HELPER_SRC="$(cd -- "$(dirname -- "$0")" && pwd)/helper/awg-helper"
HELPER_DST="/usr/local/libexec/amneziawg-indicator-helper"
SUDOERS_DST="/etc/sudoers.d/amneziawg-indicator"

[[ -x /usr/bin/awg-quick ]] || {
    error "Не найдена команда /usr/bin/awg-quick" \
        "Required command not found: /usr/bin/awg-quick"
    exit 1
}
[[ -x /usr/bin/awg ]] || {
    error "Не найдена команда /usr/bin/awg" \
        "Required command not found: /usr/bin/awg"
    exit 1
}
[[ -d /etc/amnezia/amneziawg ]] || {
    error "Не найден каталог конфигураций /etc/amnezia/amneziawg" \
        "Configuration directory not found: /etc/amnezia/amneziawg"
    exit 1
}

install -D -o root -g root -m 0755 "$HELPER_SRC" "$HELPER_DST"
printf '%s ALL=(root) NOPASSWD: %s\n' "$CALLING_USER" "$HELPER_DST" > "$SUDOERS_DST"
chmod 0440 "$SUDOERS_DST"

if ! visudo -cf "$SUDOERS_DST"; then
    rm -f "$SUDOERS_DST"
    if [[ "$IS_RUSSIAN" == true ]]; then
        echo "Ошибка в sudoers; правило удалено." >&2
    else
        echo "Invalid sudoers rule; the file was removed." >&2
    fi
    exit 1
fi

if [[ "$IS_RUSSIAN" == true ]]; then
    echo "AmneziaWG Indicator ${VERSION}: helper установлен: $HELPER_DST"
    echo "sudoers настроен для пользователя: $CALLING_USER"
    echo "Проверьте: sudo -n $HELPER_DST snapshot"
else
    echo "AmneziaWG Indicator ${VERSION}: helper installed: $HELPER_DST"
    echo "sudoers configured for user: $CALLING_USER"
    echo "Test with: sudo -n $HELPER_DST snapshot"
fi
