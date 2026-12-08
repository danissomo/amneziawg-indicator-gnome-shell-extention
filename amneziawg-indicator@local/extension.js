import Gio from 'gi://Gio';
import St from 'gi://St';

import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

const HELPER = '/usr/local/libexec/amneziawg-indicator-helper';
const SUDO = '/usr/bin/sudo';
const STRINGS = {
    ru: {
        busy: 'Предыдущая операция ещё выполняется',
        helperError: 'Ошибка helper или sudo',
        multipleConnectionsError: 'Не удалось оставить только одно подключение',
        noProfiles: 'Конфигурации *.conf не найдены',
        noSearchResults: 'Подключения не найдены',
        noConnections: 'Нет доступных подключений',
        active: profiles => `Активно: ${profiles}`,
        selected: profile => `Выбрано: ${profile}`,
        search: 'Поиск подключений',
        connection: 'Подключение',
        refresh: 'Обновить состояние',
        connected: profile => `Подключено: ${profile}`,
        disconnected: profile => `Отключено: ${profile}`,
        commandError: 'Команда awg-quick завершилась с ошибкой',
    },
    en: {
        busy: 'Another operation is still running',
        helperError: 'Helper or sudo error',
        multipleConnectionsError: 'Could not leave only one connection active',
        noProfiles: 'No *.conf configurations found',
        noSearchResults: 'No matching connections',
        noConnections: 'No connections available',
        active: profiles => `Active: ${profiles}`,
        selected: profile => `Selected: ${profile}`,
        search: 'Search connections',
        connection: 'Connection',
        refresh: 'Refresh status',
        connected: profile => `Connected: ${profile}`,
        disconnected: profile => `Disconnected: ${profile}`,
        commandError: 'awg-quick command failed',
    },
};

export default class AmneziaWGIndicator extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._language = this._settings.get_string('language');
        this._languageChangedId = this._settings.connect('changed::language', () => {
            this._language = this._settings.get_string('language');
            this._rebuildMenu();
        });
        this._profiles = [];
        this._active = new Set();
        this._selectedProfile = null;
        this._searchText = '';
        this._busy = false;
        this._normalizationAttempted = false;
        this._profileItems = [];

        this._indicator = new PanelMenu.Button(0.0, 'AmneziaWG Indicator', false);
        this._icon = new St.Icon({
            icon_name: 'network-vpn-disabled-symbolic',
            style_class: 'system-status-icon',
        });
        this._indicator.add_child(this._icon);

        Main.panel.addToStatusArea(this.uuid, this._indicator);
        this._refresh(true);
    }

    disable() {
        if (this._languageChangedId) {
            this._settings.disconnect(this._languageChangedId);
            this._languageChangedId = 0;
        }
        this._indicator?.destroy();
        this._indicator = null;
    }

    _text(key, ...args) {
        const value = STRINGS[this._language]?.[key] ?? STRINGS.ru[key];
        return typeof value === 'function' ? value(...args) : value;
    }

    _statusText() {
        if (this._active.size > 0)
            return this._text('active', [...this._active].join(', '));
        if (this._selectedProfile)
            return this._text('selected', this._selectedProfile);
        return this._text('noConnections');
    }

    _runHelper(args, callback) {
        if (this._busy) {
            callback(false, '', this._text('busy'));
            return;
        }

        this._busy = true;
        this._setControlsSensitive(false);
        let proc;
        try {
            proc = Gio.Subprocess.new(
                [SUDO, '-n', HELPER, ...args],
                Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE
            );
        } catch (error) {
            this._busy = false;
            this._setControlsSensitive(true);
            callback(false, '', error.message);
            return;
        }

        proc.communicate_utf8_async(null, null, (process, result) => {
            let ok = false;
            let stdout = '';
            let stderr = '';
            try {
                [, stdout, stderr] = process.communicate_utf8_finish(result);
                ok = process.get_successful();
            } catch (error) {
                stderr = error.message;
            }

            this._busy = false;
            this._setControlsSensitive(true);
            callback(ok, stdout ?? '', stderr ?? '');
        });
    }

    _setControlsSensitive(sensitive) {
        this._connectionSwitch?.setSensitive(sensitive && this._selectedProfile !== null);
        for (const item of this._profileItems)
            item.setSensitive(sensitive);
    }

    _refresh(rebuildMenu) {
        if (this._busy)
            return;

        this._runHelper(['snapshot'], (ok, stdout, stderr) => {
            if (!this._indicator)
                return;

            if (!ok) {
                this._icon.icon_name = 'network-vpn-disabled-symbolic';
                if (stderr.trim())
                    console.error(`[AmneziaWG] ${stderr.trim()}`);
                if (rebuildMenu)
                    this._rebuildMenu(this._text('helperError'));
                return;
            }

            const profiles = [];
            const active = new Set();
            for (const line of stdout.split('\n')) {
                if (!line)
                    continue;
                const [kind, value] = line.split('\t', 2);
                if (kind === 'PROFILE')
                    profiles.push(value);
                else if (kind === 'ACTIVE')
                    active.add(value);
            }

            const previousSelection = this._selectedProfile;
            this._profiles = profiles;
            this._active = active;
            if (!this._profiles.includes(this._selectedProfile))
                this._selectedProfile = this._profiles[0] ?? null;

            if (active.size > 0) {
                if (!active.has(this._selectedProfile)) {
                    this._selectedProfile = profiles.find(profile => active.has(profile)) ??
                        this._selectedProfile;
                }
            }
            if (active.size <= 1) {
                this._normalizationAttempted = false;
            }

            this._icon.icon_name = active.size > 0
                ? 'network-vpn-symbolic'
                : 'network-vpn-disabled-symbolic';

            if (active.size > 1 && !this._normalizationAttempted) {
                const profile = this._selectedProfile;
                if (profile) {
                    this._normalizationAttempted = true;
                    this._runHelper(['up', profile], (normalizeOk, _out, normalizeError) => {
                        if (!normalizeOk) {
                            const message = normalizeError.trim() ||
                                this._text('multipleConnectionsError');
                            Main.notify('AmneziaWG', message);
                            console.error(`[AmneziaWG] ${message}`);
                        }
                        this._refresh(true);
                    });
                    return;
                }
            }

            if (rebuildMenu)
                this._rebuildMenu();
            else {
                if (previousSelection !== this._selectedProfile)
                    this._renderProfileItems();
                this._updateConnectionSwitch();
                this._updateStatus();
            }
        });
    }

    _rebuildMenu(errorText = null) {
        if (!this._indicator)
            return;

        this._indicator.menu.removeAll();
        this._connectionSwitch = null;
        this._searchEntry = null;
        this._profileSection = null;
        this._profileItems = [];

        const statusText = errorText ?? this._statusText();
        const status = new PopupMenu.PopupMenuItem(statusText, {
            reactive: false,
            can_focus: false,
        });
        this._statusItem = status;
        this._indicator.menu.addMenuItem(status);

        this._profileSection = new PopupMenu.PopupMenuSection();
        this._indicator.menu.addMenuItem(this._profileSection);
        this._renderProfileItems();

        this._indicator.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        const searchItem = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
        });
        this._searchEntry = new St.Entry({
            hint_text: this._text('search'),
            track_hover: true,
            can_focus: true,
            x_expand: true,
        });
        this._searchEntry.set_text(this._searchText);
        this._searchEntry.clutter_text.connect('text-changed', entry => {
            this._searchText = entry.get_text();
            this._renderProfileItems();
        });
        searchItem.add_child(this._searchEntry);
        this._indicator.menu.addMenuItem(searchItem);

        this._connectionSwitch = new PopupMenu.PopupSwitchMenuItem(
            this._text('connection'),
            this._selectedProfile !== null && this._active.has(this._selectedProfile)
        );
        this._connectionSwitch.setSensitive(!this._busy && this._selectedProfile !== null);
        this._connectionSwitch.connect('toggled', (_item, state) => {
            this._toggleConnection(state);
        });
        this._indicator.menu.addMenuItem(this._connectionSwitch);

        this._indicator.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._indicator.menu.addAction(this._text('refresh'), () => this._refresh(true));
    }

    _renderProfileItems() {
        if (!this._profileSection)
            return;

        this._profileSection.removeAll();
        this._profileItems = [];
        const query = this._searchText.trim().toLocaleLowerCase();
        const matchingProfiles = this._profiles.filter(profile =>
            profile.toLocaleLowerCase().includes(query)
        );

        if (matchingProfiles.length === 0) {
            const emptyText = this._profiles.length === 0
                ? this._text('noProfiles')
                : this._text('noSearchResults');
            this._profileSection.addMenuItem(new PopupMenu.PopupMenuItem(emptyText, {
                reactive: false,
                can_focus: false,
            }));
            return;
        }

        for (const profile of matchingProfiles) {
            const item = new PopupMenu.PopupMenuItem(profile);
            item.setOrnament(profile === this._selectedProfile
                ? PopupMenu.Ornament.DOT
                : PopupMenu.Ornament.NONE);
            item.setSensitive(!this._busy);
            item.connect('activate', () => this._selectProfile(profile));
            this._profileSection.addMenuItem(item);
            this._profileItems.push(item);
        }
    }

    _updateConnectionSwitch() {
        if (!this._connectionSwitch)
            return;

        const isConnected = this._selectedProfile !== null &&
            this._active.has(this._selectedProfile);
        this._connectionSwitch.setToggleState(isConnected);
        this._connectionSwitch.setSensitive(!this._busy && this._selectedProfile !== null);
    }

    _updateStatus() {
        if (!this._statusItem)
            return;

        this._statusItem.label.text = this._statusText();
    }

    _selectProfile(profile) {
        if (profile === this._selectedProfile || this._busy)
            return;

        const wasConnected = this._active.size > 0;
        this._selectedProfile = profile;
        this._renderProfileItems();
        this._updateConnectionSwitch();

        if (wasConnected)
            this._toggleConnection(true);
    }

    _toggleConnection(shouldConnect) {
        const profile = this._selectedProfile;
        if (!profile || this._busy)
            return;

        if (!shouldConnect && !this._active.has(profile))
            return;

        this._runHelper([shouldConnect ? 'up' : 'down', profile], (ok, _stdout, stderr) => {
            if (!ok) {
                const message = stderr.trim() || this._text('commandError');
                Main.notify('AmneziaWG', message);
                console.error(`[AmneziaWG] ${message}`);
            } else {
                Main.notify(
                    'AmneziaWG',
                    shouldConnect
                        ? this._text('connected', profile)
                        : this._text('disconnected', profile)
                );
            }
            this._refresh(true);
        });
    }
}
