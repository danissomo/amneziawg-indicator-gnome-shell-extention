import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';

import { ExtensionPreferences } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

const LANGUAGES = ['Русский', 'English'];

export default class AmneziaWGPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const page = new Adw.PreferencesPage();
        const group = new Adw.PreferencesGroup();
        const row = new Adw.ComboRow({
            model: Gtk.StringList.new(LANGUAGES),
            title: this._title(settings.get_string('language')),
            subtitle: this._subtitle(settings.get_string('language')),
        });

        row.selected = settings.get_string('language') === 'en' ? 1 : 0;
        row.connect('notify::selected', () => {
            const language = row.selected === 1 ? 'en' : 'ru';
            settings.set_string('language', language);
            row.title = this._title(language);
            row.subtitle = this._subtitle(language);
        });

        group.add(row);
        page.add(group);
        window.add(page);
    }

    _title(language) {
        return language === 'en' ? 'Language' : 'Язык интерфейса';
    }

    _subtitle(language) {
        return language === 'en'
            ? 'Choose the extension display language'
            : 'Выберите язык интерфейса расширения';
    }
}
